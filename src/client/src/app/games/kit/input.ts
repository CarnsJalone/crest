import { debug } from './debug';

export type Direction = 'up' | 'down' | 'left' | 'right';
export type KeyAction = Direction | 'select' | 'rotate' | 'flip' | 'alt';

/** A drag a game claims at pointer down (by returning true from `start`). */
export interface DragHandlers {
  /**
   * Does a drag begin here? True claims the pointer: no swipe for it. If the pointer then does
   * not move, the game's `tap` or `press` (when it has them) fires instead and `cancel` is called.
   */
  start(x: number, y: number): boolean;
  move(x: number, y: number): void;
  end(x: number, y: number): void;
  /** The pointer was cancelled, or input was switched off mid-drag. */
  cancel(): void;
}

export interface InputHandlers {
  /** `x`, `y` in CSS pixels from the element's top left. */
  tap?(x: number, y: number): void;
  /** Held still for 450 ms. Fires while held (so feedback is at once) and suppresses the tap. */
  press?(x: number, y: number): void;
  swipe?(dir: Direction): void;
  drag?: DragHandlers;
  key?(action: KeyAction): void;
}

export interface Input {
  enable(): void;
  disable(): void;
  destroy(): void;
}

const TAP_MAX_MOVE = 10;
const TAP_MAX_MS = 300;
const SWIPE_MIN = 24;
const SWIPE_AXIS_RATIO = 1.5;
export const PRESS_MS = 450;

const KEYS: Record<string, KeyAction> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  w: 'up',
  s: 'down',
  a: 'left',
  d: 'right',
  W: 'up',
  S: 'down',
  A: 'left',
  D: 'right',
  ' ': 'select',
  Enter: 'select',
  r: 'rotate',
  R: 'rotate',
  f: 'flip',
  F: 'flip',
  l: 'alt',
  L: 'alt',
};

/** Keys that mean something else on a control: leave them alone there. */
function ownsKeys(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable || /^(INPUT|TEXTAREA|SELECT|BUTTON|A|SUMMARY)$/.test(target.tagName)
  );
}

/**
 * Pointer Events (touch, mouse and pen alike) on `el`, plus the keyboard on the window.
 * Starts disabled: while disabled nothing is called and no key is swallowed.
 * A tap is under 10 px and 300 ms. A swipe is 24 px or more with its main axis at least 1.5×
 * the other, and fires as soon as it is clear, so play feels immediate.
 */
export function createInput(el: HTMLElement, handlers: InputHandlers): Input {
  let enabled = false;
  let down: { x: number; y: number; t: number; fired: boolean; pressed: boolean } | null = null;
  let dragging = false;
  /** A claimed drag that has not moved yet: still a tap or a press if the game also takes those. */
  let claim: { x: number; y: number; t: number; moved: boolean; pressed: boolean } | null = null;
  let pressTimer: ReturnType<typeof setTimeout> | null = null;

  const clearPress = (): void => {
    if (pressTimer !== null) {
      clearTimeout(pressTimer);
      pressTimer = null;
      debug.timers--;
    }
  };

  const point = (e: PointerEvent): { x: number; y: number } => {
    const r = el.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const onDown = (e: PointerEvent): void => {
    if (!enabled) return;
    try {
      el.setPointerCapture?.(e.pointerId);
    } catch {
      // capture is a nicety (a drag that leaves the canvas); not worth failing over
    }
    if (handlers.drag) {
      const p = point(e);
      if (handlers.drag.start(p.x, p.y)) {
        dragging = true;
        down = null;
        const c = { x: e.clientX, y: e.clientY, t: e.timeStamp, moved: false, pressed: false };
        claim = c;
        clearPress();
        if (handlers.press) {
          pressTimer = setTimeout(() => {
            pressTimer = null;
            debug.timers--;
            if (enabled && claim === c && !c.moved) {
              c.pressed = true;
              handlers.press?.(p.x, p.y);
            }
          }, PRESS_MS);
          debug.timers++;
        }
        return;
      }
    }
    const d = { x: e.clientX, y: e.clientY, t: e.timeStamp, fired: false, pressed: false };
    down = d;
    clearPress();
    if (handlers.press) {
      const at = point(e);
      pressTimer = setTimeout(() => {
        pressTimer = null;
        debug.timers--;
        if (enabled && down === d && !d.fired) {
          d.pressed = true;
          handlers.press?.(at.x, at.y);
        }
      }, PRESS_MS);
      debug.timers++;
    }
  };
  const onMove = (e: PointerEvent): void => {
    if (dragging) {
      if (enabled) {
        const p = point(e);
        if (
          claim &&
          !claim.moved &&
          Math.hypot(e.clientX - claim.x, e.clientY - claim.y) >= TAP_MAX_MOVE
        ) {
          claim.moved = true;
          clearPress();
        }
        handlers.drag?.move(p.x, p.y);
      }
      return;
    }
    if (!enabled || !down || down.fired) return;
    const dx = e.clientX - down.x;
    const dy = e.clientY - down.y;
    const ax = Math.abs(dx);
    const ay = Math.abs(dy);
    if (Math.max(ax, ay) >= TAP_MAX_MOVE) clearPress();
    if (!handlers.swipe) return;
    if (Math.max(ax, ay) < SWIPE_MIN) return;
    if (ax >= ay * SWIPE_AXIS_RATIO) down.fired = true;
    else if (ay >= ax * SWIPE_AXIS_RATIO) down.fired = true;
    else return;
    handlers.swipe(ax > ay ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up');
  };
  const onUp = (e: PointerEvent): void => {
    if (dragging) {
      dragging = false;
      const c = claim;
      claim = null;
      clearPress();
      if (!enabled) handlers.drag?.cancel();
      else if (c && !c.moved && (c.pressed || (handlers.tap && e.timeStamp - c.t <= TAP_MAX_MS))) {
        // Held in place: the game takes it as a press or a tap, not as a drag.
        handlers.drag?.cancel();
        const p = point(e);
        if (!c.pressed) handlers.tap?.(p.x, p.y);
      } else {
        const p = point(e);
        handlers.drag?.end(p.x, p.y);
      }
      return;
    }
    const d = down;
    down = null;
    clearPress();
    if (!enabled || !d || d.fired || d.pressed) return;
    const moved = Math.hypot(e.clientX - d.x, e.clientY - d.y);
    if (moved < TAP_MAX_MOVE && e.timeStamp - d.t <= TAP_MAX_MS) {
      const p = point(e);
      handlers.tap?.(p.x, p.y);
    }
  };
  const onCancel = (): void => {
    down = null;
    claim = null;
    clearPress();
    if (dragging) {
      dragging = false;
      handlers.drag?.cancel();
    }
  };
  const onKey = (e: KeyboardEvent): void => {
    if (!enabled || !handlers.key || e.ctrlKey || e.metaKey || e.altKey) return;
    const action = e.shiftKey && (e.key === 'Enter' || e.key === ' ') ? 'alt' : KEYS[e.key];
    if (!action || ownsKeys(e.target)) return;
    e.preventDefault();
    if (e.repeat && action !== 'up' && action !== 'down' && action !== 'left' && action !== 'right')
      return;
    handlers.key(action);
  };

  const subs: [EventTarget, string, EventListener][] = [
    [el, 'pointerdown', onDown as EventListener],
    [el, 'pointermove', onMove as EventListener],
    [el, 'pointerup', onUp as EventListener],
    [el, 'pointercancel', onCancel],
    [window, 'keydown', onKey as EventListener],
  ];
  for (const [target, type, fn] of subs) {
    target.addEventListener(type, fn);
    debug.listeners++;
  }
  let alive = true;
  return {
    enable: () => {
      enabled = alive;
    },
    disable: () => {
      enabled = false;
      down = null;
      claim = null;
      clearPress();
      if (dragging) {
        dragging = false;
        handlers.drag?.cancel();
      }
    },
    destroy: () => {
      if (!alive) return;
      alive = false;
      enabled = false;
      clearPress();
      dragging = false;
      for (const [target, type, fn] of subs) {
        target.removeEventListener(type, fn);
        debug.listeners--;
      }
    },
  };
}
