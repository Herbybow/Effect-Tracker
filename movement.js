import OBR from "@owlbear-rodeo/sdk";

const NS = "com.effect-tracker/data";
const TOOL_ID = "com.effect-tracker/movement-tool";
const MODE_ID = "com.effect-tracker/movement-mode";

let registered = false;
let initializing = false;
let active = false;
let assignedCharacterId = null;
let interaction = null;
let dragStartPosition = null;
let pointerOffset = null;
let dragSession = 0;
let moveRequest = 0;
let latestPosition = null;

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
    ? "Choose Effect Tracker Move in the right toolbar, then drag your assigned character."
    : "Assign a character in Effect Tracker before using Effect Tracker Move.";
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
  pointerOffset = null;
  latestPosition = null;
  dragSession++;
  moveRequest++;
  const output = document.getElementById("movement-distance");
  if (output) output.textContent = "0";
  if (active) setStatus(readyMessage());
}

function worldPosition(viewportPosition) {
  // ToolEvent.pointerPosition is already in Owlbear's viewport/scene coordinate
  // space. Do not inverse-transform it again (that doubles/scales the drag).
  return viewportPosition;
}

async function beginCharacterDrag(event) {
  if (interaction) {
    const [, stop] = interaction;
    stop();
    interaction = null;
  }
  await refreshAssignedCharacter();
  if (!assignedCharacterId) {
    setStatus("Assign a character in Effect Tracker before moving.");
    return;
  }

  const target = event?.target;
  if (!target || target.id !== assignedCharacterId) {
    setStatus("Only your assigned character can be moved with Effect Tracker Move.");
    return;
  }
  if (target.locked || target.layer !== "CHARACTER" || target.type !== "IMAGE") {
    setStatus("Your assigned character cannot be moved in its current state.");
    return;
  }

  const [character] = await OBR.scene.items.getItems(item => item.id === assignedCharacterId);
  if (!character) {
    setStatus("Your assigned character is not on this scene.");
    return;
  }

  const pointer = await worldPosition(event.pointerPosition);
  dragStartPosition = { ...character.position };
  pointerOffset = {
    x: character.position.x - pointer.x,
    y: character.position.y - pointer.y
  };
  latestPosition = { ...character.position };
  dragSession++;
  moveRequest++;

  const output = document.getElementById("movement-distance");
  if (output) output.textContent = "0";
  setStatus("Moving " + (character.name || "your assigned character") + "…");

  interaction = await OBR.interaction.startItemInteraction([character]);
}

async function moveCharacter(event) {
  if (!interaction || !dragStartPosition || !pointerOffset) return;
  const session = dragSession;
  const request = ++moveRequest;
  try {
    const pointer = await worldPosition(event.pointerPosition);
    if (session !== dragSession || request !== moveRequest || !interaction) return;

    const unsnapped = {
      x: pointer.x + pointerOffset.x,
      y: pointer.y + pointerOffset.y
    };
    const position = await OBR.scene.grid.snapPosition(unsnapped, 1);
    if (session !== dragSession || request !== moveRequest || !interaction) return;

    const [dispatch] = interaction;
    dispatch(draft => {
      draft[0].position = position;
    });
    latestPosition = { ...position };

    const distance = await OBR.scene.grid.getDistance(dragStartPosition, position);
    if (session !== dragSession || request !== moveRequest) return;
    const value = Number(distance);
    const output = document.getElementById("movement-distance");
    if (output) output.textContent = Number.isFinite(value) ? String(Number(value.toFixed(2))) : "0";
  } catch (error) {
    console.error("Could not move or measure the assigned character:", error);
    setStatus("Movement error: " + (error?.message || String(error)));
  }
}

async function finishCharacterDrag(cancelled = false) {
  if (!interaction) return;
  const currentInteraction = interaction;
  interaction = null;
  moveRequest++;
  const [update, stop] = currentInteraction;

  const session = dragSession;
  const finalPosition = latestPosition;
  const characterId = assignedCharacterId;
  if (dragStartPosition && finalPosition) {
    try {
      // Apply one last interaction update, then commit the final position to
      // the scene so it persists after the high-frequency interaction ends.
      update(draft => {
        draft[0].position = finalPosition;
      });
      stop();
      await OBR.scene.items.updateItems([characterId], items => {
        if (items[0]) items[0].position = finalPosition;
      });
      const distance = await OBR.scene.grid.getDistance(dragStartPosition, finalPosition);
      if (session === dragSession) {
        const value = Number(distance);
        const output = document.getElementById("movement-distance");
        if (output) output.textContent = Number.isFinite(value) ? String(Number(value.toFixed(2))) : "0";
      }
    } catch (error) {
      console.error("Could not finalise movement:", error);
      setStatus("Could not save final position: " + (error?.message || String(error)));
    }
  } else {
    stop();
  }

  dragStartPosition = null;
  pointerOffset = null;
  latestPosition = null;
  dragSession++;
  setStatus(cancelled ? "Movement cancelled." : "Movement complete. " + readyMessage());
}

async function initializeMovementTool() {
  if (registered || initializing) return;
  initializing = true;
  try {
    await refreshAssignedCharacter();

    await OBR.tool.createMode({
      id: MODE_ID,
      icons: [{
        icon: "https://herbybow.github.io/Effect-Tracker/prototype/Effects.svg",
        label: "Move",
        filter: { activeTools: [TOOL_ID] }
      }],
      cursors: [{ cursor: "grabbing", filter: { dragging: true } }],
      onActivate() {
        updatePanel(true, readyMessage());
      },
      onDeactivate() {
        void finishCharacterDrag(true);
        updatePanel(false, "Effect Tracker Move is inactive.");
      },
      onToolDragStart(_, event) {
        void beginCharacterDrag(event).catch(error => {
          console.error("Could not start character movement:", error);
          setStatus("Could not start movement: " + (error?.message || String(error)));
        });
      },
      onToolDragMove(_, event) {
        void moveCharacter(event);
      },
      onToolDragEnd() {
        void finishCharacterDrag();
      },
      onToolDragCancel() {
        void finishCharacterDrag(true);
      }
    });

    await OBR.tool.create({
      id: TOOL_ID,
      icons: [{
        icon: "https://herbybow.github.io/Effect-Tracker/prototype/Effects.svg",
        label: "Effect Tracker Move"
      }],
      defaultMode: MODE_ID
    });

    registered = true;
    updateUnit(await OBR.scene.grid.getType());
    OBR.scene.grid.onChange(grid => updateUnit(grid.type));
    OBR.player.onChange(() => {
      void refreshAssignedCharacter().catch(error => {
        console.error("Could not refresh assigned character:", error);
      });
    });
    OBR.tool.onToolChange(toolId => {
      if (toolId !== TOOL_ID && active) {
        void finishCharacterDrag(true);
        updatePanel(false, "Effect Tracker Move is inactive.");
      }
    });
    updatePanel(false, readyMessage());
  } catch (error) {
    console.error("Could not initialize Effect Tracker Move:", error);
    updatePanel(false, "Movement tool unavailable: " + (error?.message || String(error)));
  } finally {
    initializing = false;
  }
}

export async function setupMovementTool() {
  if (!document.getElementById("movement-panel")) return;
  setStatus("Waiting for the Owlbear scene…");
  const sceneReady = await OBR.scene.isReady();
  if (sceneReady) await initializeMovementTool();
  else OBR.scene.onReadyChange(ready => {
    if (ready) void initializeMovementTool();
  });
}
