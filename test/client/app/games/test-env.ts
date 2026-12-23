/**
 * Test doubles for the browser pieces the kit relies on, so games run for real in jsdom:
 * a manual animation-frame clock, a recording canvas context and a ResizeObserver stand-in.
 * Plain TypeScript (no test-runner imports): it is only ever imported by specs.
 */

export interface FrameClock {
  /** Run frames (16 ms apart) until `ms` of fake time has passed. */
  step(ms: number): void;
  pending(): number;
  restore(): void;
}

export function installFrames(): FrameClock {
  const g = globalThis as unknown as Record<string, unknown>;
  const saved = [g['requestAnimationFrame'], g['cancelAnimationFrame']];
  const queue = new Map<number, FrameRequestCallback>();
  let id = 0;
  let now = 1000;
  g['requestAnimationFrame'] = (cb: FrameRequestCallback) => {
    queue.set(++id, cb);
    return id;
  };
  g['cancelAnimationFrame'] = (handle: number) => void queue.delete(handle);
  return {
    step(ms) {
      for (let spent = 0; spent < ms; spent += 16) {
        now += 16;
        const due = [...queue];
        queue.clear();
        for (const [, cb] of due) cb(now);
      }
    },
    pending: () => queue.size,
    restore() {
      [g['requestAnimationFrame'], g['cancelAnimationFrame']] = saved;
    },
  };
}

export interface CanvasRecorder {
  readonly calls: string[];
  /** A short fingerprint of everything drawn so far. */
  hash(): string;
  clear(): void;
  restore(): void;
}

export function stubCanvas(): CanvasRecorder {
  const calls: string[] = [];
  const proxy: object = new Proxy(() => undefined, {
    get(_t, prop) {
      if (prop === 'measureText') return () => ({ width: 10 });
      if (typeof prop === 'symbol') return undefined;
      return (...args: unknown[]) => {
        calls.push(
          `${prop}(${args.map((a) => (typeof a === 'number' ? a.toFixed(2) : String(a))).join(',')})`,
        );
        return proxy;
      };
    },
    set(_t, prop, value) {
      calls.push(`${String(prop)}=${String(value)}`);
      return true;
    },
  });
  const proto = HTMLCanvasElement.prototype as unknown as { getContext: unknown };
  const saved = proto.getContext;
  proto.getContext = () => proxy;
  return {
    calls,
    hash() {
      let h = 0x811c9dc5;
      for (const c of calls)
        for (let i = 0; i < c.length; i++) h = Math.imul(h ^ c.charCodeAt(i), 0x01000193);
      return (h >>> 0).toString(16);
    },
    clear: () => void (calls.length = 0),
    restore: () => void (proto.getContext = saved),
  };
}

export function stubResizeObserver(): () => void {
  const g = globalThis as unknown as Record<string, unknown>;
  const saved = g['ResizeObserver'];
  g['ResizeObserver'] = class {
    observe = (): void => undefined;
    unobserve = (): void => undefined;
    disconnect = (): void => undefined;
  };
  return () => void (g['ResizeObserver'] = saved);
}

/** A pointer event jsdom can dispatch (it may lack PointerEvent), with a chosen timestamp. */
export function pointer(type: string, x: number, y: number, timeStamp?: number): Event {
  const e = new MouseEvent(type, { clientX: x, clientY: y, bubbles: true });
  if (timeStamp !== undefined) Object.defineProperty(e, 'timeStamp', { value: timeStamp });
  return e;
}
