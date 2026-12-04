import OBR from "@owlbear-rodeo/sdk";

const TOOL_ID = "com.effect-tracker/movement-tool";
const MODE_ID = "com.effect-tracker/movement-mode";
const POINTER_TOOL_ID = "rodeo.owlbear.tools/pointer";

let active = false;
let startPosition = null;
let requestNumber = 0;
let previousTool = null;

const isCharacter = (item) => item?.layer === "CHARACTER" && item?.type === "IMAGE";

function updatePanel(isActive, message) {
  active = isActive;
  const button = document.getElementById("start-movement");
  const panel = document.getElementById("movement-panel");
  const status = document.getElementById("movement-status");

  if (button) {
    button.disabled = false;
    button.textContent = isActive ? "Stop Movement" : "Start Movement";
    button.setAttribute("aria-pressed", String(isActive));
  }
  panel?.classList.toggle("movement-active", isActive);
  if (status) status.textContent = message;
}

async function updateDistance(position) {
  if (!startPosition) return;
  const request = ++requestNumber;
  try {
    const distance = await OBR.scene.grid.getDistance(startPosition, position);
    if (request !== requestNumber) return;
    const value = Number(distance);
    const output = document.getElementById("movement-distance");
    if (output) output.textContent = Number.isFinite(value) ? String(Number(value.toFixed(2))) : "0";
  } catch (error) {
    console.error("Movement measurement failed:", error);
    updatePanel(active, "Could not measure this movement.");
  }
}

function updateUnit(gridType) {
  const unit = document.getElementById("movement-unit");
  if (!unit) return;
  if (gridType === "HEX_HORIZONTAL" || gridType === "HEX_VERTICAL") unit.textContent = "hexes crossed";
  else if (gridType === "SQUARE") unit.textContent = "squares crossed";
  else unit.textContent = "grid units";
}

export async function setupMovementTool() {
  const button = document.getElementById("start-movement");
  if (!button) return;

  await OBR.tool.create({
    id: TOOL_ID,
    icons: [{
      icon: "https://herbybow.github.io/Effect-Tracker/prototype/Effects.svg",
      label: "Effect Tracker Movement"
    }],
    defaultMode: MODE_ID
  });

  await OBR.tool.createMode({
    id: MODE_ID,
    icons: [{
      icon: "https://herbybow.github.io/Effect-Tracker/prototype/Effects.svg",
      label: "Move & Measure",
      filter: { activeTools: [TOOL_ID] }
    }],
    preventDrag: { dragging: true },
    onActivate() {
      updatePanel(true, "Movement mode active — drag a character token on the map.");
    },
    onDeactivate() {
      startPosition = null;
      requestNumber++;
      updatePanel(false, "Movement mode inactive.");
    },
    onToolDragStart(_, event) {
      if (!isCharacter(event.target)) {
        startPosition = null;
        updatePanel(true, "Drag a character token on the map to measure its movement.");
        return;
      }
      startPosition = { ...event.pointerPosition };
      requestNumber++;
      document.getElementById("movement-distance").textContent = "0";
      updatePanel(true, "Moving " + (event.target.name || "character") + "…");
    },
    onToolDragMove(_, event) {
      if (startPosition) void updateDistance(event.pointerPosition);
    },
    async onToolDragEnd(_, event) {
      if (!startPosition) return;
      await updateDistance(event.pointerPosition);
      startPosition = null;
      updatePanel(true, "Movement measured. Drag another character or stop the tool.");
    },
    onToolDragCancel() {
      startPosition = null;
      requestNumber++;
      document.getElementById("movement-distance").textContent = "0";
      updatePanel(true, "Movement cancelled.");
    }
  });

  updateUnit(await OBR.scene.grid.getType());
  OBR.scene.grid.onChange((grid) => updateUnit(grid.type));
  OBR.tool.onToolModeChange((modeId) => {
    if (modeId !== MODE_ID) {
      startPosition = null;
      requestNumber++;
      updatePanel(false, "Movement mode inactive.");
    } else {
      updatePanel(true, "Movement mode active — drag a character token on the map.");
    }
  });

  button.addEventListener("click", async () => {
    try {
      if (active) {
        const previous = previousTool;
        previousTool = null;
        if (previous?.toolId && previous?.modeId && previous.toolId !== TOOL_ID) {
          await OBR.tool.activateMode(previous.toolId, previous.modeId);
        } else {
          await OBR.tool.activateMode(POINTER_TOOL_ID, POINTER_TOOL_ID);
        }
        return;
      }
      previousTool = {
        toolId: await OBR.tool.getActiveTool(),
        modeId: await OBR.tool.getActiveToolMode()
      };
      await OBR.tool.activateMode(TOOL_ID, MODE_ID);
    } catch (error) {
      console.error("Could not toggle Movement mode:", error);
      const status = document.getElementById("movement-status");
      if (status) status.textContent = "Could not activate movement mode. See console for details.";
    }
  });
}
