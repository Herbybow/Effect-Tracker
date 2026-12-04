import OBR from "@owlbear-rodeo/sdk";

const MODE_ID = "com.effect-tracker/movement-mode";
const POINTER_TOOL_ID = "rodeo.owlbear.tools/pointer";

let registered = false;
let initializing = false;
let active = false;
let previousMode = null;
let dragCharacterId = null;
let dragStartPosition = null;
let dragSession = 0;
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

function beginCharacterDrag(event) {
  if (!isCharacter(event.target)) {
    dragCharacterId = null;
    dragStartPosition = null;
    setStatus("Drag an unlocked character token to measure its movement.");
    return;
  }

  dragCharacterId = event.target.id;
  dragStartPosition = { ...event.target.position };
  dragSession++;
  distanceRequest++;
  const output = document.getElementById("movement-distance");
  if (output) output.textContent = "0";
  setStatus("Measuring " + (event.target.name || "character") + "…");
}

async function updateDistanceFromPosition(position, session) {
  if (!dragStartPosition || !position || session !== dragSession) return;
  const request = ++distanceRequest;
  try {
    const distance = await OBR.scene.grid.getDistance(dragStartPosition, position);
    if (request !== distanceRequest || session !== dragSession) return;
    const value = Number(distance);
    const output = document.getElementById("movement-distance");
    if (output) output.textContent = Number.isFinite(value) ? String(Number(value.toFixed(2))) : "0";
  } catch (error) {
    console.error("Movement measurement failed:", error);
    setStatus("Could not measure movement: " + (error?.message || String(error)));
  }
}

function updateDistanceFromItems(items) {
  if (!dragCharacterId || !dragStartPosition) return;
  const item = items.find(candidate => candidate.id === dragCharacterId);
  if (item) void updateDistanceFromPosition(item.position, dragSession);
}

async function updateDistanceFromToken() {
  if (!dragCharacterId || !dragStartPosition) return;
  try {
    const [item] = await OBR.scene.items.getItems(candidate => candidate.id === dragCharacterId);
    if (item) await updateDistanceFromPosition(item.position, dragSession);
  } catch (error) {
    console.error("Could not read the moving character:", error);
  }
}

async function finishCharacterDrag(cancelled = false) {
  if (!dragCharacterId) return;
  await updateDistanceFromToken();
  dragCharacterId = null;
  dragStartPosition = null;
  dragSession++;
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
        label: "Movement",
        filter: { activeTools: [POINTER_TOOL_ID] }
      }],
      // Owlbear performs the actual token drag and grid snapping.
      // We read the token's changing scene position to calculate distance.
      preventDrag: { dragging: true },
      onActivate() {
        updatePanel(true, "Movement active — drag a character token on the map.");
      },
      onDeactivate() {
        dragCharacterId = null;
        dragStartPosition = null;
        distanceRequest++;
        updatePanel(false, "Movement mode inactive.");
      },
      onToolDragStart(_, event) {
        beginCharacterDrag(event);
      },
      onToolDragMove() {
        if (dragCharacterId) void updateDistanceFromToken();
      },
      onToolDragEnd() {
        void finishCharacterDrag();
      },
      onToolDragCancel() {
        void finishCharacterDrag(true);
      }
    });

    registered = true;
    updatePanel(false, "Ready. Click Start Movement, then drag a character token on the map.");
    try {
      updateUnit(await OBR.scene.grid.getType());
      OBR.scene.grid.onChange(grid => updateUnit(grid.type));
    } catch (error) {
      console.warn("Could not read the scene grid yet:", error);
    }

    OBR.scene.items.onChange(items => updateDistanceFromItems(items));

    OBR.tool.onToolModeChange(modeId => {
      if (modeId !== MODE_ID && active) {
        dragCharacterId = null;
        dragStartPosition = null;
        distanceRequest++;
        updatePanel(false, "Movement mode inactive.");
      } else if (modeId === MODE_ID) {
        updatePanel(true, "Movement active — drag a character token on the map.");
      }
    });
  } catch (error) {
    console.error("Could not initialize the Movement mode:", error);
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

  button.addEventListener("click", async event => {
    event.preventDefault();
    if (!registered) {
      setStatus("Movement is not ready yet. Check the Owlbear scene and try again.");
      return;
    }
    try {
      if (active) {
        const previous = previousMode;
        previousMode = null;
        setStatus("Stopping Movement…");
        if (previous?.toolId && previous?.modeId) {
          await OBR.tool.activateMode(previous.toolId, previous.modeId);
        } else {
          await OBR.tool.activateMode(POINTER_TOOL_ID, POINTER_TOOL_ID);
        }
        updatePanel(false, "Movement stopped.");
        return;
      }

      setStatus("Activating Movement…");
      previousMode = {
        toolId: await OBR.tool.getActiveTool(),
        modeId: await OBR.tool.getActiveToolMode()
      };
      // Attach the custom mode to Owlbear's Pointer tool. This lets the sheet
      // activate it directly without requiring a separate toolbar tool click.
      await OBR.tool.activateMode(POINTER_TOOL_ID, MODE_ID);
      // Do not block testing on getActiveToolMode(): Owlbear can resolve the
      // activation request before its active-mode state is reflected to the SDK.
      updatePanel(true, "Movement activation requested — try dragging a character token.");
    } catch (error) {
      console.error("Could not toggle Movement mode:", error);
      setStatus("Could not activate Movement: " + (error?.message || String(error)));
    }
  });

  const sceneReady = await OBR.scene.isReady();
  if (sceneReady) await initializeMovementTool();
  else OBR.scene.onReadyChange(ready => {
    if (ready) void initializeMovementTool();
  });
}
