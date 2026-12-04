import OBR from "@owlbear-rodeo/sdk";

const TOOL_ID = "com.effect-tracker/movement-tool";
const MODE_ID = "com.effect-tracker/movement-mode";
const POINTER_TOOL_ID = "rodeo.owlbear.tools/pointer";

let registered = false;
let initializing = false;
let active = false;
let previousTool = null;
let dragStartPointer = null;
let lastPointerPosition = null;
let dragStartItemPosition = null;
let dragItemId = null;
let interactionUpdate = null;
let interactionStop = null;
let interactionState = null;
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

async function updateDistance(position) {
  if (!dragStartPointer) return;
  const request = ++distanceRequest;
  try {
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
  const target = event.target;
  if (!isCharacter(target)) {
    setStatus("Drag an unlocked character token to move it.");
    return;
  }

  dragStartPointer = await OBR.viewport.inverseTransformPoint(event.pointerPosition);
  lastPointerPosition = { ...dragStartPointer };
  dragItemId = target.id;
  distanceRequest++;
  const output = document.getElementById("movement-distance");
  if (output) output.textContent = "0";
  setStatus("Preparing to move " + (target.name || "character") + "…");

  try {
    const items = await OBR.scene.items.getItems([target.id]);
    const item = items[0];
    if (!item || !isCharacter(item)) throw new Error("The character is no longer available or is locked.");

    dragStartItemPosition = { ...item.position };
    interactionState = item;
    [interactionUpdate, interactionStop] = await OBR.interaction.startItemInteraction(item);
    setStatus("Moving " + (item.name || "character") + "…");
  } catch (error) {
    console.error("Could not start character movement:", error);
    clearDragState();
    setStatus("Could not move this character: " + (error?.message || String(error)));
  }
}

async function moveCharacterToPointer(viewportPosition) {
  if (!interactionUpdate || !dragStartPointer || !dragStartItemPosition) return;

  const position = await OBR.viewport.inverseTransformPoint(viewportPosition);
  lastPointerPosition = { ...position };
  const dx = position.x - dragStartPointer.x;
  const dy = position.y - dragStartPointer.y;
  interactionState = interactionUpdate((draft) => {
    draft.position = {
      x: dragStartItemPosition.x + dx,
      y: dragStartItemPosition.y + dy
    };
  });
}

function clearDragState() {
  dragStartPointer = null;
  lastPointerPosition = null;
  dragStartItemPosition = null;
  dragItemId = null;
  interactionUpdate = null;
  interactionStop = null;
  interactionState = null;
  distanceRequest++;
}

async function finishCharacterDrag(viewportPosition, cancelled = false) {
  if (!dragStartPointer) return;

  if (viewportPosition) {
    await moveCharacterToPointer(viewportPosition);
    const finalPointer = await OBR.viewport.inverseTransformPoint(viewportPosition);
    await updateDistance(finalPointer);
  }

  const itemId = dragItemId;
  const finalPosition = interactionState?.position
    ? { ...interactionState.position }
    : null;
  const stop = interactionStop;

  clearDragState();
  try {
    stop?.();
    if (itemId && finalPosition) {
      await OBR.scene.items.updateItems([itemId], (items) => {
        if (items[0]) items[0].position = finalPosition;
      });
    }
    setStatus(cancelled
      ? "Movement cancelled; current token position saved."
      : "Movement complete. Drag another character or click Stop Movement.");
  } catch (error) {
    console.error("Could not save character position:", error);
    setStatus("Movement ended, but saving failed: " + (error?.message || String(error)));
  }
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
        updatePanel(true, "Movement active — drag a character token on the map.");
      },
      onDeactivate() {
        if (dragStartPointer) void finishCharacterDrag(null, true);
        updatePanel(false, "Movement mode inactive.");
      },
      onToolDragStart(_, event) {
        void beginCharacterDrag(event);
      },
      onToolDragMove(_, event) {
        if (!dragStartPointer) return;
        void moveCharacterToPointer(event.pointerPosition).then(() => updateDistance(lastPointerPosition));
      },
      onToolDragEnd(_, event) {
        void finishCharacterDrag(event.pointerPosition);
      },
      onToolDragCancel(_, event) {
        void finishCharacterDrag(event.pointerPosition, true);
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
        if (dragStartPointer) void finishCharacterDrag(dragStartPointer, true);
        updatePanel(false, "Movement mode inactive.");
      }
    });
    OBR.tool.onToolModeChange((modeId) => {
      if (modeId !== MODE_ID && active) {
        if (dragStartPointer) void finishCharacterDrag(dragStartPointer, true);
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
        const restoreTool = previous?.toolId && previous.toolId !== TOOL_ID
          ? previous.toolId
          : POINTER_TOOL_ID;
        if (previous?.toolId === restoreTool && previous?.modeId) {
          await OBR.tool.activateMode(restoreTool, previous.modeId);
        } else {
          await OBR.tool.activateMode(POINTER_TOOL_ID, POINTER_TOOL_ID);
        }
        updatePanel(false, "Movement stopped.");
        return;
      }

      setStatus("Preparing Movement…");
      previousTool = {
        toolId: await OBR.tool.getActiveTool(),
        modeId: await OBR.tool.getActiveToolMode()
      };
      setStatus("Switching to Effect Tracker Movement…");
      await OBR.tool.activateMode(TOOL_ID, MODE_ID);
      updatePanel(true, "Movement active — drag a character token on the map.");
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
