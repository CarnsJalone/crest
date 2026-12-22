/** `npm run games:report`: the quality numbers for every game, as a table. */
import { GAMES } from '../registry';
import type { GameId } from '../../core/api/models';
import { oldTidepool } from './fixtures/old-tidepool';
import { createModel as tidepoolModel } from '../tidepool/logic';
import { measure, type Metrics } from './metrics';
import type { AnyModel } from '../model';

const f = (n: number | null, d = 2): string =>
  n === null ? '-' : !Number.isFinite(n) ? 'inf' : n.toFixed(d);

function row(name: string, m: Metrics): string[] {
  return [
    name,
    `${f(m.median.random, 1)} / ${f(m.median.rote, 1)} / ${f(m.median.greedy, 1)} / ${f(m.median.planner, 1)}`,
    `${f(m.gapGreedyRandom)}x (p ${f(m.pGreedyRandom, 4)})`,
    `${f(m.gapGreedyRote)}x (p ${f(m.pGreedyRote, 4)})`,
    `${f(m.gapPlannerGreedy)}x (p ${f(m.pPlannerGreedy, 4)})`,
    `${f(m.relevanceShare * 100, 0)}% / flat ${m.flatRun}`,
    f(m.branching, 1),
    f(m.paceSeconds, 0),
    `${m.adaptRise ?? '-'} / ${m.adaptDrop ?? '-'} / ${m.boardsPerSession}`,
    `${f(m.tier0Moves, 0)} / ${f(m.firstMoveProgress * 100, 0)}%`,
    f(Math.max(...m.generateMs), 1),
    `${m.unsolved}/${m.fairnessTotal}`,
  ];
}

async function main(): Promise<void> {
  const head = [
    'game',
    'median progress rnd/rote/greedy/planner',
    'greedy vs random',
    'greedy vs rote',
    'planner vs greedy',
    'relevant / flat run',
    'branching',
    'pace s',
    'adapt up/down/boards',
    'tier0 moves / first-move',
    'gen ms',
    'unsolved',
  ];
  const rows: string[][] = [head];
  // `GAMES_ONLY=cove,untangle npm run games:report` measures just those (and skips the fixtures).
  const only = (
    globalThis as { process?: { env: Record<string, string | undefined> } }
  ).process?.env['GAMES_ONLY']?.split(',');
  for (const id of Object.keys(GAMES) as GameId[]) {
    if (only && !only.includes(id)) continue;
    rows.push(row(id, measure(await GAMES[id].model())));
  }
  if (only) return print(rows, head);
  rows.push(row('old-tidepool (frozen)', measure(oldTidepool as unknown as AnyModel)));
  rows.push(
    row(
      'tidepool 5x5+2 rocks',
      measure(tidepoolModel({ size: 5, rocks: 2 }) as unknown as AnyModel),
    ),
  );
  print(rows, head);
}

function print(rows: string[][], head: string[]): void {
  const w = head.map((_, c) => Math.max(...rows.map((r) => (r[c] as string).length)));
  for (const r of rows) console.log(r.map((x, c) => x.padEnd(w[c] as number)).join(' | '));
}

void main();
