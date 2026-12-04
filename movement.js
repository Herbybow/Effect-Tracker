import OBR from "@owlbear-rodeo/sdk";

const TOOL_ID = "com.effect-tracker/movement-tool";
const MODE_ID = "com.effect-tracker/movement-mode";
const POINTER_TOOL_ID = "rodeo.owlbear.tools/pointer";

let registered = false;
let initializing = false;
let active = false;
let startPosition = null;
let requestNumber = 0;
let previousTool = null;

const isCharacter = (item) => item?.layer === "CHARACTER" && item?.type === "IMAGE";

function setStatus(message) {
  const status = document.getElementById("movement-status");
  if (status) status.textContent = message;
}

function updatePanel(isActive, message) {
  active = isActive;
  const button = document.getElementById("start-movement");
  const panel = document.getElementById("movement-panel");

  if (button) {
    button.disabled = !registered;
    button.textContent = isActive ? "Stop Movement" : "Start Movement";
    button.setAttribute("aria-pressed", String(isActive));
  }
  panel?.classList.toggle("movement-active", isActive);
  setStatus(message);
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
    setStatus("Could not measure this movement: " + (error?.message || String(error)));
  }
}

function updateUnit(gridType) {
  const unit = document.getElementById("movement-unit");
  if (!unit) return;
  if (gridType === "HEX_HORIZONTAL" || gridType === "HEX_VERTICAL") unit.textContent = "hexes crossed";
  else if (gridType === "SQUARE") unit.textContent = "squares crossed";
  else unit.textContent = "grid units";
}

async function initializeMovementTool() {
  if (registered || initializing) return;
  initializing = true;
  try {
    await OBR.tool.createMode({
      id: MODE_ID,
      icons: [{
        icon: "https://herbybow.github.io/Effect-Tracker/prototype/Effects.svg",
        label: "Move & Measure",
        filter: { activeTools: [TOOL_ID] }
      }],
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
          setStatus("Start the drag on a character token.");
          return;
        }
        startPosition = { ...event.pointerPosition };
        requestNumber++;
        const output = document.getElementById("movement-distance");
        if (output) output.textContent = "0";
        setStatus("Measuring " + (event.target.name || "character") + "…");
      },
      onToolDragMove(_, event) {
        if (startPosition) void updateDistance(event.pointerPosition);
      },
      onToolDragEnd(_, event) {
        if (!startPosition) return;
        void updateDistance(event.pointerPosition).then(() => {
          startPosition = null;
          setStatus("Movement measured. Drag another character or stop the tool.");
        });
      },
      onToolDragCancel() {
        startPosition = null;
        requestNumber++;
        const output = document.getElementById("movement-distance");
        if (output) output.textContent = "0";
        setStatus("Movement cancelled.");
      }
    });

    await OBR.tool.create({
      id: TOOL_ID,
      icons: [{
        icon: "https://herbybow.github.io/Effect-Tracker/prototype/Effects.svg",
        label: "Effect Tracker Movement"
      }],
      defaultMode: MODE_ID
    });

    registered = true;
    updatePanel(false, "Ready. Click Start Movement, then drag a character token on the map.");
    try {
      updateUnit(await OBR.scene.grid.getType());
      OBR.scene.grid.onChange((grid) => updateUnit(grid.type));
    } catch (error) {
      console.warn("Could not read the scene grid yet:", error);
    }

    OBR.tool.onToolModeChange((modeId) => {
      if (modeId !== MODE_ID) {
        startPosition = null;
        requestNumber++;
        updatePanel(false, "Movement mode inactive.");
      } else {
        updatePanel(true, "Movement mode active — drag a character token on the map.");
      }
    });
  } catch (error) {
    console.error("Could not initialize the Movement tool:", error);
    updatePanel(false, "Movement unavailable: " + (error?.message || String(error)));
  } finally {
    initializing = false;
  }
}

export async function setupMovementTool() {
  const button = document.getElementById("start-movement");
  if (!button) return;

  button.disabled = true;
  button.textContent = "Preparing Movement…";
  setStatus("Waiting for the Owlbear scene…");

  button.addEventListener("click", async (event) => {
    event.preventDefault();
    if (!registered) {
      setStatus("Movement tool is not ready yet. Check the Owlbear scene and try again.");
      return;
    }
    setStatus("Button clicked — contacting Owlbear tools…");
    try {
      if (active) {
        const previous = previousTool;
        previousTool = null;
        setStatus("Returning to the previous Owlbear tool…");
        if (previous?.toolId && previous?.modeId && previous.toolId !== TOOL_ID) {
          await OBR.tool.activateMode(previous.toolId, previous.modeId);
        } else {
          await OBR.tool.activateMode(POINTER_TOOL_ID, POINTER_TOOL_ID);
        }
        setStatus("Movement mode stopped.");
        return;
      }

      setStatus("Reading the currently active Owlbear tool…");
      const toolId = await OBR.tool.getActiveTool();
      setStatus("Reading the currently active Owlbear mode…");
      const modeId = await OBR.tool.getActiveToolMode();
      previousTool = { toolId, modeId };
      setStatus("Activating the Effect Tracker movement tool…");
      await OBR.tool.activateMode(TOOL_ID, MODE_ID);
      setStatus("Activation request sent. Waiting for Owlbear to switch tools…");
    } catch (error) {
      console.error("Could not toggle Movement mode:", error);
      setStatus("Could not activate Movement: " + (error?.message || String(error)));
    }
  });

  const sceneReady = await OBR.scene.isReady();
  if (sceneReady) {
    await initializeMovementTool();
  } else {
    OBR.scene.onReadyChange((ready) => {
      if (ready) void initializeMovementTool();
    });
  }
}
