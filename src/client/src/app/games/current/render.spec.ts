import { readPalette } from '../kit/palette';
import { stubCanvas, type CanvasRecorder } from '../test-env';
import { createRng } from '../kit/rng';
import { flow, generate } from './logic';
import { drawBoard } from './render';

describe('current: drawing', () => {
  let canvas: CanvasRecorder;
  beforeEach(() => (canvas = stubCanvas()));
  afterEach(() => canvas.restore());

  function frame() {
    const board = generate(createRng(5), 5);
    const { reached } = flow(board);
    const ctx = document.createElement('canvas').getContext('2d') as CanvasRenderingContext2D;
    drawBoard(ctx, {
      board,
      w: 320,
      h: 400,
      palette: readPalette(document.body),
      reached,
      litAt: new Float64Array(25),
      clock: 1000,
      turning: new Map(),
      focus: 0,
      showFocus: false,
      offsetX: 0,
      ripple: -1,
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
});
