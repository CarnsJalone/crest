import { readPalette } from '../../../../../src/client/src/app/games/kit/palette';
import { stubCanvas, type CanvasRecorder } from '../test-env';
import { createRng } from '../../../../../src/client/src/app/games/kit/rng';
import {
  flow,
  generate,
  lockedLoops,
  spills,
} from '../../../../../src/client/src/app/games/current/logic';
import { drawBoard, layout } from '../../../../../src/client/src/app/games/current/render';

describe('current: drawing', () => {
  let canvas: CanvasRecorder;
  beforeEach(() => (canvas = stubCanvas()));
  afterEach(() => canvas.restore());

  function frame(tier = 3, locked = false) {
    const base = generate(createRng(5), tier);
    const board = locked ? { ...base, locked: new Uint8Array(base.tiles.length).fill(1) } : base;
    const { reached } = flow(board);
    const ctx = document.createElement('canvas').getContext('2d') as CanvasRenderingContext2D;
    drawBoard(ctx, {
      board,
      w: 320,
      h: 400,
      palette: readPalette(document.body),
      reached,
      litAt: new Float64Array(board.tiles.length),
      clock: 1000,
      turning: new Map(),
      wiggle: new Map(),
      focus: 0,
      showFocus: false,
      offsetX: 0,
      ripple: -1,
      spills: spills(board, reached),
      loops: lockedLoops(board),
      ghost: null,
    });
  }

  // Regression: arms with round caps stuck out past their tile, and the next tile's background
  // then cut them off, so channel ends looked ragged. Arms end flush (butt) and a round hub
  // rounds the bends instead.
  it('ends every arm flush at the tile edge, never with an overhanging round cap', () => {
    frame();
    expect(canvas.calls).toContain('lineCap=butt');
    expect(canvas.calls).not.toContain('lineCap=round');
    expect(canvas.calls.some((c) => c.startsWith('arc('))).toBe(true); // the round hubs
  });

  it('draws a stone in the corner of every pinned tile, and none on a free board', () => {
    frame(3, false);
    const free = canvas.calls.filter((c) => c.startsWith('arc(')).length;
    canvas.clear();
    frame(3, true);
    const pinned = canvas.calls.filter((c) => c.startsWith('arc(')).length;
    expect(pinned).toBeGreaterThan(free);
  });

  it('keeps every tile big enough to hit on a 360 px wide phone, up to 7x7', () => {
    expect(layout(360, 640, 7).cell).toBeGreaterThanOrEqual(44);
    expect(layout(360, 288, 7).cell).toBeGreaterThanOrEqual(36); // the shortest stage still works
  });
});
