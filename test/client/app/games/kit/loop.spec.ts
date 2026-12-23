import { installFrames, type FrameClock } from '../test-env';
import { debug } from '../../../../../src/client/src/app/games/kit/debug';
import { createLoop } from '../../../../../src/client/src/app/games/kit/loop';

describe('loop', () => {
  let frames: FrameClock;
  beforeEach(() => (frames = installFrames()));
  afterEach(() => frames.restore());

  it('does not run until woken, and sleeps when the frame says so', () => {
    let calls = 0;
    const loop = createLoop(() => ++calls < 3);
    frames.step(100);
    expect(calls).toBe(0);
    loop.invalidate();
    frames.step(200);
    expect(calls).toBe(3); // returned false on the third: asleep again
    expect(frames.pending()).toBe(0);
    loop.invalidate();
    frames.step(32);
    expect(calls).toBe(4);
    loop.destroy();
  });

  it('clamps a long gap between frames to 50 ms', () => {
    const dts: number[] = [];
    const loop = createLoop((dt) => {
      dts.push(dt);
      return dts.length < 2;
    });
    loop.invalidate();
    frames.step(48);
    expect(dts.every((d) => d <= 50)).toBe(true);
    loop.destroy();
  });

  it('pause stops frames and resume starts them again', () => {
    let calls = 0;
    const loop = createLoop(() => (calls++, true));
    loop.invalidate();
    frames.step(48);
    const seen = calls;
    loop.pause();
    frames.step(200);
    expect(calls).toBe(seen);
    loop.invalidate(); // a wake while paused does nothing
    frames.step(100);
    expect(calls).toBe(seen);
    loop.resume();
    frames.step(48);
    expect(calls).toBeGreaterThan(seen);
    loop.destroy();
  });

  it('destroy leaves no frame pending and stays quiet', () => {
    const loop = createLoop(() => true);
    loop.invalidate();
    expect(debug.frames).toBe(1);
    loop.destroy();
    expect(debug.frames).toBe(0);
    loop.invalidate();
    loop.resume();
    expect(frames.pending()).toBe(0);
    expect(debug.frames).toBe(0);
  });
});
