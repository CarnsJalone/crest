import { debug } from './debug';

export type Direction = 'up' | 'down' | 'left' | 'right';
export type KeyAction = Direction | 'select';

export interface InputHandlers {
  /** `x`, `y` in CSS pixels from the element's top left. */
  tap?(x: number, y: number): void;
  swipe?(dir: Direction): void;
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
  let down: { x: number; y: number; t: number; fired: boolean } | null = null;

  const point = (e: PointerEvent): { x: number; y: number } => {
    const r = el.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const onDown = (e: PointerEvent): void => {
    if (!enabled) return;
    down = { x: e.clientX, y: e.clientY, t: e.timeStamp, fired: false };
    try {
      el.setPointerCapture?.(e.pointerId);
    } catch {
      // capture is a nicety (a drag that leaves the canvas); not worth failing over
    }
  };
  const onMove = (e: PointerEvent): void => {
    if (!enabled || !down || down.fired || !handlers.swipe) return;
    const dx = e.clientX - down.x;
    const dy = e.clientY - down.y;
    const ax = Math.abs(dx);
    const ay = Math.abs(dy);
    if (Math.max(ax, ay) < SWIPE_MIN) return;
    if (ax >= ay * SWIPE_AXIS_RATIO) down.fired = true;
    else if (ay >= ax * SWIPE_AXIS_RATIO) down.fired = true;
    else return;
    handlers.swipe(ax > ay ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up');
  };
  const onUp = (e: PointerEvent): void => {
    const d = down;
    down = null;
    if (!enabled || !d || d.fired) return;
    const moved = Math.hypot(e.clientX - d.x, e.clientY - d.y);
    if (moved < TAP_MAX_MOVE && e.timeStamp - d.t <= TAP_MAX_MS) {
      const p = point(e);
      handlers.tap?.(p.x, p.y);
    }
  };
  const onCancel = (): void => {
    down = null;
  };
  const onKey = (e: KeyboardEvent): void => {
    if (!enabled || !handlers.key || e.ctrlKey || e.metaKey || e.altKey) return;
    const action = KEYS[e.key];
    if (!action || ownsKeys(e.target)) return;
    e.preventDefault();
    if (e.repeat && action === 'select') return;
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
    },
    destroy: () => {
      if (!alive) return;
      alive = false;
      enabled = false;
      for (const [target, type, fn] of subs) {
        target.removeEventListener(type, fn);
        debug.listeners--;
      }
    },
  };
}
