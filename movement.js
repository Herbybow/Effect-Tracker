import OBR from "@owlbear-rodeo/sdk";

const TOOL_ID = "com.effect-tracker/movement-tool";
const MODE_ID = "com.effect-tracker/movement-mode";
const POINTER_TOOL_ID = "rodeo.owlbear.tools/pointer";

let registered = false;
let initializing = false;
let active = false;
let previousTool = null;
let dragStartPointer = null;
let distanceRequest = 0;

const isCharacter = (item) =>
  item?.layer === "CHARACTER" && item?.type === "IMAGE" && !item?.locked;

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

function updateUnit(gridType) {
  const unit = document.getElementById("movement-unit");
  if (!unit) return;
  if (gridType === "HEX_HORIZONTAL" || gridType === "HEX_VERTICAL") unit.textContent = "hexes crossed";
  else if (gridType === "SQUARE") unit.textContent = "squares crossed";
  else unit.textContent = "grid units";
}

async function scenePosition(viewportPosition) {
  return OBR.viewport.inverseTransformPoint(viewportPosition);
}

async function updateDistance(viewportPosition) {
  if (!dragStartPointer || !viewportPosition) return;
  const request = ++distanceRequest;
  try {
    const position = await scenePosition(viewportPosition);
    const distance = await OBR.scene.grid.getDistance(dragStartPointer, position);
    if (request !== distanceRequest) return;
    const value = Number(distance);
    const output = document.getElementById("movement-distance");
    if (output) output.textContent = Number.isFinite(value) ? String(Number(value.toFixed(2))) : "0";
  } catch (error) {
    console.error("Movement measurement failed:", error);
    setStatus("Could not measure movement: " + (error?.message || String(error)));
  }
}

async function beginCharacterDrag(event) {
  if (!isCharacter(event.target)) {
    dragStartPointer = null;
    setStatus("Drag an unlocked character token to measure its movement.");
    return;
  }

  dragStartPointer = await scenePosition(event.pointerPosition);
  distanceRequest++;
  const output = document.getElementById("movement-distance");
  if (output) output.textContent = "0";
  setStatus("Measuring " + (event.target.name || "character") + "…");
}

async function finishCharacterDrag(viewportPosition, cancelled = false) {
  if (!dragStartPointer) return;
  if (viewportPosition) await updateDistance(viewportPosition);
  dragStartPointer = null;
  distanceRequest++;
  setStatus(cancelled
    ? "Movement cancelled."
    : "Movement complete. Drag another character or click Stop Movement.");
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
      // Use Owlbear's native drag implementation for token movement and grid snapping.
      // The custom handlers below only measure the drag; they never move the token.
      preventDrag: { dragging: true },
      onActivate() {
        updatePanel(true, "Movement active — drag a character token on the map.");
      },
      onDeactivate() {
        dragStartPointer = null;
        distanceRequest++;
        updatePanel(false, "Movement mode inactive.");
      },
      onToolDragStart(_, event) {
        void beginCharacterDrag(event);
      },
      onToolDragMove(_, event) {
        if (dragStartPointer) void updateDistance(event.pointerPosition);
      },
      onToolDragEnd(_, event) {
        void finishCharacterDrag(event.pointerPosition);
      },
      onToolDragCancel(_, event) {
        void finishCharacterDrag(event?.pointerPosition, true);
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

    OBR.tool.onToolChange((toolId) => {
      if (toolId !== TOOL_ID && active) {
        dragStartPointer = null;
        distanceRequest++;
        updatePanel(false, "Movement mode inactive.");
      }
    });
    OBR.tool.onToolModeChange((modeId) => {
      if (modeId !== MODE_ID && active) {
        dragStartPointer = null;
        distanceRequest++;
        updatePanel(false, "Movement mode inactive.");
      } else if (modeId === MODE_ID) {
        updatePanel(true, "Movement active — drag a character token on the map.");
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
    try {
      if (active) {
        const previous = previousTool;
        previousTool = null;
        setStatus("Stopping Movement…");
        if (previous?.toolId && previous.toolId !== TOOL_ID && previous.modeId) {
          await OBR.tool.activateMode(previous.toolId, previous.modeId);
        } else {
          await OBR.tool.activateMode(POINTER_TOOL_ID, POINTER_TOOL_ID);
        }
        updatePanel(false, "Movement stopped.");
        return;
      }

      setStatus("Activating Movement…");
      previousTool = {
        toolId: await OBR.tool.getActiveTool(),
        modeId: await OBR.tool.getActiveToolMode()
      };
      await OBR.tool.activateMode(TOOL_ID, MODE_ID);
      const activeTool = await OBR.tool.getActiveTool();
      if (activeTool !== TOOL_ID) {
        throw new Error("Owlbear did not activate the Effect Tracker Movement tool.");
      }
      updatePanel(true, "Movement active — drag a character token on the map.");
    } catch (error) {
      console.error("Could not toggle Movement mode:", error);
      setStatus("Could not activate Movement: " + (error?.message || String(error)));
    }
  });

  const sceneReady = await OBR.scene.isReady();
  if (sceneReady) await initializeMovementTool();
  else OBR.scene.onReadyChange((ready) => {
    if (ready) void initializeMovementTool();
  });
}
