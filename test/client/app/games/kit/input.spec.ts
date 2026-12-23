import { pointer } from '../test-env';
import { debug } from '../../../../../src/client/src/app/games/kit/debug';
import {
  createInput,
  type Direction,
  type KeyAction,
} from '../../../../../src/client/src/app/games/kit/input';

function setup() {
  const el = document.createElement('div');
  document.body.appendChild(el);
  const taps: [number, number][] = [];
  const swipes: Direction[] = [];
  const keys: KeyAction[] = [];
  const input = createInput(el, {
    tap: (x, y) => taps.push([x, y]),
    swipe: (d) => swipes.push(d),
    key: (k) => keys.push(k),
  });
  const press = (key: string, target: EventTarget = window) => {
    const e = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
    target.dispatchEvent(e);
    return e;
  };
  return { el, taps, swipes, keys, input, press };
}

describe('input', () => {
  afterEach(() => (document.body.innerHTML = ''));

  it('starts disabled: nothing is called and no key is swallowed', () => {
    const { el, taps, keys, input, press } = setup();
    el.dispatchEvent(pointer('pointerdown', 5, 5, 0));
    el.dispatchEvent(pointer('pointerup', 5, 5, 50));
    expect(taps).toEqual([]);
    expect(press('ArrowUp').defaultPrevented).toBe(false);
    expect(keys).toEqual([]);
    input.destroy();
  });

  it('calls tap for a short, still press', () => {
    const { el, taps, input } = setup();
    input.enable();
    el.dispatchEvent(pointer('pointerdown', 10, 20, 0));
    el.dispatchEvent(pointer('pointerup', 12, 21, 100));
    expect(taps).toEqual([[12, 21]]);
    input.destroy();
  });

  it('is not a tap when it was held long or drifted too far, and not a swipe either', () => {
    const { el, taps, swipes, input } = setup();
    input.enable();
    el.dispatchEvent(pointer('pointerdown', 10, 20, 0));
    el.dispatchEvent(pointer('pointerup', 10, 20, 900));
    el.dispatchEvent(pointer('pointerdown', 10, 20, 0));
    el.dispatchEvent(pointer('pointerup', 25, 20, 50));
    expect(taps).toEqual([]);
    expect(swipes).toEqual([]);
    input.destroy();
  });

  it.each([
    ['right', 60, 5],
    ['left', -60, 5],
    ['down', 5, 60],
    ['up', 5, -60],
  ] as const)('swipes %s once, as soon as it is clear', (dir, dx, dy) => {
    const { el, taps, swipes, input } = setup();
    input.enable();
    el.dispatchEvent(pointer('pointerdown', 100, 100, 0));
    el.dispatchEvent(pointer('pointermove', 100 + dx, 100 + dy, 30));
    el.dispatchEvent(pointer('pointermove', 100 + dx * 2, 100 + dy * 2, 60));
    el.dispatchEvent(pointer('pointerup', 100 + dx * 2, 100 + dy * 2, 80));
    expect(swipes).toEqual([dir]);
    expect(taps).toEqual([]);
    input.destroy();
  });

  it('ignores a diagonal drag', () => {
    const { el, swipes, input } = setup();
    input.enable();
    el.dispatchEvent(pointer('pointerdown', 100, 100, 0));
    el.dispatchEvent(pointer('pointermove', 140, 140, 30));
    expect(swipes).toEqual([]);
    input.destroy();
  });

  it('maps arrows, WASD and Space/Enter, and stops the page scrolling', () => {
    const { keys, input, press } = setup();
    input.enable();
    expect(press('ArrowLeft').defaultPrevented).toBe(true);
    press('w');
    press('D');
    press(' ');
    press('Enter');
    press('q');
    expect(keys).toEqual(['left', 'up', 'right', 'select', 'select']);
    input.destroy();
  });

  it('leaves keys alone on a button, and when a modifier is held', () => {
    const { el, keys, input, press } = setup();
    const button = document.createElement('button');
    el.appendChild(button);
    input.enable();
    expect(press(' ', button).defaultPrevented).toBe(false);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', ctrlKey: true }));
    expect(keys).toEqual([]);
    input.destroy();
  });

  it('disable stops everything again, and destroy gives every listener back', () => {
    const before = debug.listeners;
    const { el, taps, keys, input, press } = setup();
    expect(debug.listeners).toBe(before + 5);
    input.enable();
    input.disable();
    el.dispatchEvent(pointer('pointerdown', 1, 1, 0));
    el.dispatchEvent(pointer('pointerup', 1, 1, 10));
    press('ArrowUp');
    expect(taps).toEqual([]);
    expect(keys).toEqual([]);
    input.destroy();
    input.destroy();
    expect(debug.listeners).toBe(before);
  });
});
