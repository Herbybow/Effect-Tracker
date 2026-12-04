import OBR from "@owlbear-rodeo/sdk";

const MODE_ID = "com.effect-tracker/movement-mode";
const POINTER_TOOL_ID = "rodeo.owlbear.tools/pointer";

let registered = false;
let initializing = false;
let active = false;
let dragCharacterId = null;
let dragStartPosition = null;
let dragSession = 0;
let distanceRequest = 0;

const isCharacter = item =>
  item?.layer === "CHARACTER" && item?.type === "IMAGE" && !item?.locked;

function setStatus(message) {
  const status = document.getElementById("movement-status");
  if (status) status.textContent = message;
}

function updatePanel(isActive, message) {
  active = isActive;
  const panel = document.getElementById("movement-panel");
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
  const target = event?.target;
  if (!isCharacter(target)) {
    dragCharacterId = null;
    dragStartPosition = null;
    setStatus(target
      ? "The selected item is not an unlocked character token."
      : "Pointer down received without a token target — checking Owlbear drag events…");
    return;
  }

  dragCharacterId = target.id;
  dragStartPosition = { ...target.position };
  dragSession++;
  distanceRequest++;
  const output = document.getElementById("movement-distance");
  if (output) output.textContent = "0";
  setStatus("Measuring " + (target.name || "character") + "…");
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

async function finishCharacterDrag(cancelled = false) {
  if (!dragCharacterId) return;
  const characterId = dragCharacterId;
  const startPosition = dragStartPosition;
  const session = dragSession;
  try {
    const [item] = await OBR.scene.items.getItems(candidate => candidate.id === characterId);
    if (item) await updateDistanceFromPosition(item.position, session);
  } catch (error) {
    console.error("Could not read the final character position:", error);
  }
  if (session !== dragSession) return;
  dragCharacterId = null;
  dragStartPosition = null;
  dragSession++;
  distanceRequest++;
  setStatus(cancelled
    ? "Movement cancelled."
    : "Movement measured. Drag another character to measure its movement.");
}

async function initializeMovementTool() {
  if (registered || initializing) return;
  initializing = true;
  try {
    await OBR.tool.createMode({
      id: MODE_ID,
      icons: [{
        icon: "https://herbybow.github.io/Effect-Tracker/prototype/Effects.svg",
        label: "Movement tracking",
        filter: { activeTools: [POINTER_TOOL_ID] }
      }],
      // Keep Owlbear's native pointer drag and grid snapping. This mode only
      // observes the selected token's position; it never moves the token.
      preventDrag: { dragging: true },
      onActivate() {
        updatePanel(true, "Ready — drag any unlocked character token on the map.");
      },
      onDeactivate() {
        dragCharacterId = null;
        dragStartPosition = null;
        dragSession++;
        distanceRequest++;
        updatePanel(false, "Movement tracking paused while another tool is active.");
      },
      onToolDown(_, event) {
        beginCharacterDrag(event);
      },
      onToolDragStart(_, event) {
        // Some Owlbear interactions provide the target at drag start rather
        // than pointer-down. This is a safe fallback for those events.
        if (!dragCharacterId) beginCharacterDrag(event);
      },
      onToolDragMove() {
        // Scene item updates provide the live token position.
      },
      onToolUp() {
        void finishCharacterDrag();
      },
      onToolDragEnd() {
        void finishCharacterDrag();
      },
      onToolDragCancel() {
        void finishCharacterDrag(true);
      }
    });

    registered = true;
    try {
      updateUnit(await OBR.scene.grid.getType());
      OBR.scene.grid.onChange(grid => updateUnit(grid.type));
    } catch (error) {
      console.warn("Could not read the scene grid yet:", error);
    }

    OBR.scene.items.onChange(items => updateDistanceFromItems(items));
    OBR.tool.onToolModeChange(modeId => {
      if (modeId === MODE_ID) {
        updatePanel(true, "Ready — drag any unlocked character token on the map.");
      } else if (active) {
        dragCharacterId = null;
        dragStartPosition = null;
        dragSession++;
        distanceRequest++;
        updatePanel(false, "Movement tracking paused while another tool is active.");
      }
    });

    // Attach tracking to Owlbear's Pointer automatically. No separate
    // toolbar selection or Start/Stop button is needed.
    await OBR.tool.activateMode(POINTER_TOOL_ID, MODE_ID);
    updatePanel(true, "Ready — drag any unlocked character token on the map.");
  } catch (error) {
    console.error("Could not initialize automatic movement tracking:", error);
    updatePanel(false, "Movement tracking unavailable: " + (error?.message || String(error)));
  } finally {
    initializing = false;
  }
}

export async function setupMovementTool() {
  const panel = document.getElementById("movement-panel");
  if (!panel) return;
  setStatus("Waiting for the Owlbear scene…");

  const sceneReady = await OBR.scene.isReady();
  if (sceneReady) await initializeMovementTool();
  else OBR.scene.onReadyChange(ready => {
    if (ready) void initializeMovementTool();
  });
}
