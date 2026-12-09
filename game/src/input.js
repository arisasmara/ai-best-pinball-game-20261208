// Komodo Nights — input.
// One job: read the keyboard and mouse and expose a clean, debounced state.
// Keys: Left/Z = left flipper, Right/M or / = right flipper, hold Space to
// charge the plunger and release to launch, R = restart, M = mute, P = pause.
// Mouse click anywhere on the table = nudge (the caller applies the impulse).

export function createInput(canvas) {
  const state = {
    leftFlipper: false,
    rightFlipper: false,
    space: false,
    spacePressed: false,  // edge: set true on keydown, cleared by the caller
    spaceReleased: false, // edge: set true on keyup, cleared by the caller
    restartPressed: false,
    mutePressed: false,
    pausePressed: false,
    nudge: null,          // {x, y} in canvas coords, set on click, cleared by caller
    anyKey: false,        // any key pressed (to start from the title screen)
  };

  const down = new Set();

  function onKeyDown(e) {
    if (e.repeat) return;
    down.add(e.code);
    state.anyKey = true;
    switch (e.code) {
      case 'ArrowLeft':
      case 'KeyZ':
        state.leftFlipper = true;
        break;
      case 'ArrowRight':
      case 'KeyM':
      case 'Slash':
        state.rightFlipper = true;
        break;
      case 'Space':
        state.space = true;
        state.spacePressed = true;
        e.preventDefault();
        break;
      case 'KeyR':
        state.restartPressed = true;
        break;
      case 'KeyN':
        state.mutePressed = true;
        break;
      case 'KeyP':
        state.pausePressed = true;
        break;
      default:
        break;
    }
    // Keep arrows/space from scrolling the page.
    if (e.code === 'ArrowLeft' || e.code === 'ArrowRight' || e.code === 'Space') {
      e.preventDefault();
    }
  }

  function onKeyUp(e) {
    down.delete(e.code);
    switch (e.code) {
      case 'ArrowLeft':
      case 'KeyZ':
        state.leftFlipper = false;
        break;
      case 'ArrowRight':
      case 'KeyM':
      case 'Slash':
        state.rightFlipper = false;
        break;
      case 'Space':
        state.space = false;
        state.spaceReleased = true;
        break;
      default:
        break;
    }
  }

  function onMouseDown(e) {
    const rect = canvas.getBoundingClientRect();
    const x = (e.clientX - rect.left) * (canvas.width / rect.width);
    const y = (e.clientY - rect.top) * (canvas.height / rect.height);
    state.nudge = { x, y };
    state.anyKey = true;
  }

  function onBlur() {
    down.clear();
    state.leftFlipper = false;
    state.rightFlipper = false;
    state.space = false;
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  canvas.addEventListener('mousedown', onMouseDown);
  window.addEventListener('blur', onBlur);

  // The caller clears the edge flags after reading them each frame.
  state.clearEdges = function clearEdges() {
    state.spacePressed = false;
    state.spaceReleased = false;
    state.restartPressed = false;
    state.mutePressed = false;
    state.pausePressed = false;
    state.nudge = null;
    state.anyKey = false;
  };

  return state;
}
