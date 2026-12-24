// Grabbing the mouse for looking around (pointer lock).
//
// Chrome refuses to grab it again for about 1.25 s after the player presses Escape. A click in that time is not lost:
// the grab is tried once more when the wait is over. Browsers that never allow it (some embedded views) fall back to
// dragging to look and clicking to use.
export const GRAB_RETRY_MS = 1300;

export function createMouseGrab({ request, held, wanted }: {
  // Asks the browser for the mouse. Missing when the browser cannot do it.
  request?: () => Promise<void> | void;
  held: () => boolean;
  // Whether the game still wants the mouse when the second try comes round.
  wanted: () => boolean;
}) {
  let grabbed = false;
  let fallback = !request;
  let retry: ReturnType<typeof setTimeout> | undefined;
  const cancel = () => { clearTimeout(retry); retry = undefined; };

  function ask(again: boolean) {
    const refused = () => {
      // Having worked before, it will work again: this is only the wait after Escape.
      if (!grabbed) fallback = true;
      else if (again) retry = setTimeout(() => { if (wanted() && !held()) ask(false); }, GRAB_RETRY_MS);
    };
    try {
      void Promise.resolve(request?.()).catch(refused);
    } catch { refused(); }
  }

  return {
    // A left click on the game. Returns whether it counts as a use; otherwise it only grabs the mouse.
    click(): boolean {
      if (held()) return true;
      const use = fallback;
      cancel();
      if (request) ask(true);
      return use;
    },
    // The browser gave or took back the mouse.
    changed() {
      if (!held()) return;
      cancel();
      grabbed = true;
      fallback = false;
    },
    cancel,
  };
}

// Lets go of the mouse for the game's own reasons (a puzzle or the CCTV screen opening), so that this is not taken for the
// player pressing Escape, which opens the menu.
let releasedByGame = false;
export function releaseMouse() {
  if (!document.pointerLockElement) return;
  releasedByGame = true;
  document.exitPointerLock();
}
// Whether the last time the mouse was let go was the game's doing. Asking clears it.
export function takeGameRelease() {
  const was = releasedByGame;
  releasedByGame = false;
  return was;
}
