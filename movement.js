import OBR from "@owlbear-rodeo/sdk";

const NS = "com.effect-tracker/data";
const MODE_ID = "com.effect-tracker/movement-mode";
const POINTER_TOOL_ID = "rodeo.owlbear.tools/pointer";

let registered = false;
let initializing = false;
let active = false;
let assignedCharacterId = null;
let dragStartPosition = null;
let dragSession = 0;
let distanceRequest = 0;
let finishing = false;

function setStatus(message) {
  const status = document.getElementById("movement-status");
  if (status) status.textContent = message;
}

function updatePanel(isActive, message) {
  active = isActive;
  document.getElementById("movement-panel")?.classList.toggle("movement-active", isActive);
  setStatus(message);
}

function readyMessage() {
  return assignedCharacterId
    ? "Ready — drag your assigned character token on the map."
    : "Assign a character in Effect Tracker to measure its movement.";
}

function updateUnit(gridType) {
  const unit = document.getElementById("movement-unit");
  if (!unit) return;
  if (gridType === "HEX_HORIZONTAL" || gridType === "HEX_VERTICAL") unit.textContent = "hexes crossed";
  else if (gridType === "SQUARE") unit.textContent = "squares crossed";
  else unit.textContent = "grid units";
}

async function refreshAssignedCharacter() {
  const metadata = await OBR.player.getMetadata();
  const nextId = metadata?.[NS]?.activeCharacterId || null;
  if (nextId === assignedCharacterId) return;
  assignedCharacterId = nextId;
  dragStartPosition = null;
  dragSession++;
  distanceRequest++;
  finishing = false;
  const output = document.getElementById("movement-distance");
  if (output) output.textContent = "0";
  if (active) setStatus(readyMessage());
}

async function beginAssignedDrag() {
  if (!assignedCharacterId || finishing) return;
  try {
    const [character] = await OBR.scene.items.getItems(item => item.id === assignedCharacterId);
    if (!character || character.layer !== "CHARACTER" || character.type !== "IMAGE" || character.locked) {
      dragStartPosition = null;
      setStatus(character
        ? "Your assigned character is locked and cannot be moved."
        : "Your assigned character is not on this scene.");
      return;
    }
    dragStartPosition = { ...character.position };
    dragSession++;
    distanceRequest++;
    const output = document.getElementById("movement-distance");
    if (output) output.textContent = "0";
    setStatus("Measuring " + (character.name || "your assigned character") + "…");
  } catch (error) {
    console.error("Could not read the assigned character:", error);
    setStatus("Could not track your assigned character: " + (error?.message || String(error)));
  }
}

async function updateDistance(position, session = dragSession) {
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

function updateFromSceneItems(items) {
  if (!assignedCharacterId || !dragStartPosition) return;
  const character = items.find(item => item.id === assignedCharacterId);
  if (character) void updateDistance(character.position);
}

async function finishAssignedDrag() {
  if (!assignedCharacterId || !dragStartPosition || finishing) return;
  finishing = true;
  const characterId = assignedCharacterId;
  const session = dragSession;
  try {
    const [character] = await OBR.scene.items.getItems(item => item.id === characterId);
    if (character && session === dragSession) await updateDistance(character.position, session);
  } catch (error) {
    console.error("Could not read the final character position:", error);
  }
  if (session !== dragSession) {
    finishing = false;
    return;
  }
  dragStartPosition = null;
  dragSession++;
  distanceRequest++;
  finishing = false;
  setStatus("Movement measured. " + readyMessage());
}

async function initializeMovementMode() {
  if (registered || initializing) return;
  initializing = true;
  try {
    await refreshAssignedCharacter();
    await OBR.tool.createMode({
      id: MODE_ID,
      icons: [{
        icon: "https://herbybow.github.io/Effect-Tracker/prototype/Effects.svg",
        label: "Movement tracking",
        filter: { activeTools: [POINTER_TOOL_ID] }
      }],
      // Owlbear handles the actual token movement and grid snapping.
      // Effect Tracker observes only its assigned character's position.
      preventDrag: { dragging: true },
      onActivate() {
        updatePanel(true, readyMessage());
      },
      onDeactivate() {
        dragStartPosition = null;
        dragSession++;
        distanceRequest++;
        finishing = false;
        updatePanel(false, "Movement tracking paused while another tool is active.");
      },
      onToolDown() {
        void beginAssignedDrag();
      },
      onToolDragStart() {
        if (!dragStartPosition) void beginAssignedDrag();
      },
      onToolUp() {
        void finishAssignedDrag();
      },
      onToolDragEnd() {
        void finishAssignedDrag();
      },
      onToolDragCancel() {
        void finishAssignedDrag();
      }
    });

    registered = true;
    updateUnit(await OBR.scene.grid.getType());
    OBR.scene.grid.onChange(grid => updateUnit(grid.type));
    OBR.scene.items.onChange(items => updateFromSceneItems(items));
    OBR.player.onChange(() => {
      void refreshAssignedCharacter().catch(error => {
        console.error("Could not refresh assigned character:", error);
      });
    });
    OBR.tool.onToolModeChange(modeId => {
      if (modeId === MODE_ID) updatePanel(true, readyMessage());
      else if (active) {
        dragStartPosition = null;
        dragSession++;
        distanceRequest++;
        finishing = false;
        updatePanel(false, "Movement tracking paused while another tool is active.");
      }
    });

    await OBR.tool.activateMode(POINTER_TOOL_ID, MODE_ID);
    updatePanel(true, readyMessage());
  } catch (error) {
    console.error("Could not initialize automatic movement tracking:", error);
    updatePanel(false, "Movement tracking unavailable: " + (error?.message || String(error)));
  } finally {
    initializing = false;
  }
}

export async function setupMovementTool() {
  if (!document.getElementById("movement-panel")) return;
  setStatus("Waiting for the Owlbear scene…");
  const sceneReady = await OBR.scene.isReady();
  if (sceneReady) await initializeMovementMode();
  else OBR.scene.onReadyChange(ready => {
    if (ready) void initializeMovementMode();
  });
}
