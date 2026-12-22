import { debug } from './debug';

export interface Surface {
  readonly canvas: HTMLCanvasElement;
  readonly ctx: CanvasRenderingContext2D;
  /** CSS pixels. The context is pre-scaled, so games draw in these. */
  readonly width: number;
  readonly height: number;
  readonly scale: number;
  destroy(): void;
}

/** Used when the host has no size yet (hidden, or a test DOM). */
const FALLBACK = 320;
/** Canvas memory is what gets phone tabs killed: never draw above 2×. */
const MAX_DPR = 2;

/** One canvas filling `host`, sharp up to 2×, resized with the host. */
export function createSurface(host: HTMLElement, label: string, onResize: () => void): Surface {
  const canvas = document.createElement('canvas');
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', label);
  canvas.style.cssText =
    'display:block;width:100%;height:100%;touch-action:none;user-select:none;' +
    '-webkit-user-select:none;-webkit-touch-callout:none';
  host.appendChild(canvas);
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) {
    canvas.remove();
    throw new Error('canvas 2d is not available');
  }

  const surface = {
    canvas,
    ctx,
    width: FALLBACK,
    height: FALLBACK,
    scale: 1,
    destroy,
  } as { -readonly [K in keyof Surface]: Surface[K] };

  function measure(): void {
    surface.width = host.clientWidth || FALLBACK;
    surface.height = host.clientHeight || FALLBACK;
    surface.scale = Math.min(globalThis.devicePixelRatio || 1, MAX_DPR);
    canvas.width = Math.round(surface.width * surface.scale);
    canvas.height = Math.round(surface.height * surface.scale);
    ctx!.setTransform(surface.scale, 0, 0, surface.scale, 0, 0);
  }
  measure();

  let observer: ResizeObserver | null = null;
  if (typeof ResizeObserver !== 'undefined') {
    observer = new ResizeObserver(() => {
      measure();
      onResize();
    });
    observer.observe(host);
    debug.observers++;
  }

  function destroy(): void {
    if (observer) {
      observer.disconnect();
      observer = null;
      debug.observers--;
    }
    canvas.remove();
  }
  return surface;
}
