import { stubCanvas, stubResizeObserver, type CanvasRecorder } from '../test-env';
import { debug } from '../../../../../src/client/src/app/games/kit/debug';
import { createSurface } from '../../../../../src/client/src/app/games/kit/surface';

describe('surface', () => {
  let canvas: CanvasRecorder;
  let restoreRO: () => void;
  beforeEach(() => {
    canvas = stubCanvas();
    restoreRO = stubResizeObserver();
  });
  afterEach(() => {
    canvas.restore();
    restoreRO();
    document.body.innerHTML = '';
    vi.unstubAllGlobals();
  });

  function host(w: number, h: number): HTMLElement {
    const el = document.createElement('div');
    Object.defineProperty(el, 'clientWidth', { value: w });
    Object.defineProperty(el, 'clientHeight', { value: h });
    document.body.appendChild(el);
    return el;
  }

  it('adds one labelled canvas that fills the host', () => {
    const el = host(360, 500);
    const s = createSurface(el, 'A game board', () => undefined);
    const c = Array.from(el.querySelectorAll('canvas')) as HTMLCanvasElement[];
    expect(c.length).toBe(1);
    expect(c[0]?.getAttribute('role')).toBe('img');
    expect(c[0]?.getAttribute('aria-label')).toBe('A game board');
    expect([s.width, s.height]).toEqual([360, 500]);
    s.destroy();
  });

  it('never draws above 2x, however sharp the screen', () => {
    vi.stubGlobal('devicePixelRatio', 3);
    const s = createSurface(host(100, 200), 'x', () => undefined);
    expect(s.scale).toBe(2);
    expect([s.canvas.width, s.canvas.height]).toEqual([200, 400]);
    s.destroy();
  });

  it('destroy removes the canvas and the observer, once', () => {
    const before = debug.observers;
    const el = host(100, 100);
    const s = createSurface(el, 'x', () => undefined);
    expect(debug.observers).toBe(before + 1);
    s.destroy();
    s.destroy();
    expect(el.querySelector('canvas')).toBeNull();
    expect(debug.observers).toBe(before);
  });
});
