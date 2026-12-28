import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { EnvironmentInjector, runInInjectionContext } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { ActivatedRouteSnapshot } from '@angular/router';
import { of } from 'rxjs';
import { NotesApi } from '../../../../../src/client/src/app/features/support/notes-api';
import { Router, UrlTree, convertToParamMap, provideRouter } from '@angular/router';
import type { Session, SwellDetail } from '../../../../../src/client/src/app/core/api/models';
import { settle } from '../../../testing';
import { wave, type Need } from '../../../../../src/client/src/app/features/wave/wave.guards';
import { WaveStore } from '../../../../../src/client/src/app/features/wave/wave.store';

const SID = '11111111-2222-3333-4444-555555555555';
const session = (over: Partial<Session>): Session => ({
  id: SID,
  started_at: '2026-03-02T12:00:00Z',
  ended_at: null,
  entry: 'craving',
  intensity_start: null,
  intensity_end: null,
  outcome: null,
  swell_id: null,
  config_version_id: 1,
  is_test: false,
  ...over,
});
const swell = (intensity: boolean): SwellDetail => ({
  swell: { id: 'bored', name: 'Bored', intensity },
  breaks: [
    {
      id: 'walk',
      name: 'Walk',
      type: 'guided-instructions',
      steps: [],
      games: [],
      minutes: 3,
      start_label: 'Start',
      done_label: 'Done',
    },
  ],
});

async function run(need: Need, s: Partial<Session>, sw: SwellDetail | null, breakId = 'walk') {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideRouter([]),
      { provide: NotesApi, useValue: { forSwell: () => of({ notes: [] }) } },
      WaveStore,
    ],
  });
  const http = TestBed.inject(HttpTestingController);
  const result = runInInjectionContext(TestBed.inject(EnvironmentInjector), () =>
    wave(need)(
      { paramMap: convertToParamMap({ sid: SID, breakId }) } as unknown as ActivatedRouteSnapshot,
      {} as never,
    ),
  ) as Promise<boolean | UrlTree>;
  await settle();
  http.expectOne('/api/v1/swells').flush({ config_version_id: 1, swells: [] });
  http.expectOne((r) => r.url === '/api/v1/principles').flush([]);
  http.expectOne(`/api/v1/sessions/${SID}`).flush(session(s));
  if (s.swell_id && sw) {
    await new Promise((r) => setTimeout(r));
    http.expectOne('/api/v1/swells/bored').flush(sw);
  }
  const out = await result;
  return out instanceof UrlTree ? TestBed.inject(Router).serializeUrl(out) : out;
}

describe('wave guards', () => {
  it('lets an open craving see the swell picker', async () => {
    expect(await run('live', {}, null)).toBe(true);
  });
  it.each<[string, Partial<Session>]>([
    ['finished', { outcome: 'rode_it_out' }],
    ['a check-in', { entry: 'ok_checkin' }],
  ])('sends %s sessions home', async (_n, s) => {
    expect(await run('live', s, null)).toBe('/');
  });
  it('sends a wave with no swell back to choose one', async () => {
    expect(await run('swell', {}, null)).toBe(`/s/${SID}`);
    expect(await run('break', {}, null)).toBe(`/s/${SID}`);
  });
  it('only shows the rating step for swells with intensity on', async () => {
    expect(await run('rating', { swell_id: 'bored' }, swell(true))).toBe(true);
    expect(await run('rating', { swell_id: 'bored' }, swell(false))).toBe(`/s/${SID}/w`);
  });
  it('only opens breaks the swell offers', async () => {
    expect(await run('break', { swell_id: 'bored' }, swell(true), 'walk')).toBe(true);
    expect(await run('break', { swell_id: 'bored' }, swell(true), 'other')).toBe(`/s/${SID}/w`);
  });
  describe('while a break is running', () => {
    const active_break = {
      id: 'r1',
      break_id: 'walk',
      swell_id: 'bored',
      position: 1,
      started_at: '2026-03-02T12:00:00Z',
      ends_at: '2026-03-02T12:03:00Z',
      extended_minutes: 0,
      pick: 'chosen' as const,
      check_back_id: null,
    };
    const running = { swell_id: 'bored', active_break };
    it('keeps the break page open', async () => {
      expect(await run('break', running, swell(true), 'walk')).toBe(true);
    });
    it.each<Need>(['live', 'swell', 'rating', 'break'])(
      'sends the %s page back to the break',
      async (need) => {
        const id = need === 'break' ? 'other' : 'walk';
        expect(await run(need, running, swell(true), id)).toBe(`/s/${SID}/b/walk`);
      },
    );
  });
  describe('a capsize wave', () => {
    const capsizeRun = {
      id: 'r1',
      break_id: 'walk',
      swell_id: null,
      position: 1,
      started_at: '2026-03-02T12:00:00Z',
      ends_at: '2026-03-02T12:03:00Z',
      extended_minutes: 0,
      pick: 'capsize' as const,
      check_back_id: null,
    };
    const running = { active_break: capsizeRun, break_runs: [capsizeRun] };
    const done = { break_runs: [{ ...capsizeRun, result: 'done' as const }] };

    it('shows its running break with no swell', async () => {
      expect(await run('break', running, null, 'walk')).toBe(true);
    });
    it('asks its questions at `after`: `close` leads there', async () => {
      expect(await run('close', done, null)).toBe(`/s/${SID}/after`);
      expect(await run('after', done, null)).toBe(true);
    });
    it('`after` belongs to capsize waves only', async () => {
      expect(await run('after', {}, null)).toBe(`/s/${SID}/close`);
      expect(await run('close', {}, null)).toBe(true);
    });
    it('Back to a finished capsize break goes to the questions', async () => {
      expect(await run('break', done, null, 'walk')).toBe(`/s/${SID}/after`);
    });
    it('a running break sends `after` and `still` back to it', async () => {
      expect(await run('after', running, null)).toBe(`/s/${SID}/b/walk`);
      expect(await run('live', running, null)).toBe(`/s/${SID}/b/walk`);
    });
  });
  it('a planned break asks its questions at `after` too, with or without a swell', async () => {
    const planned = {
      id: 'r1',
      break_id: 'walk',
      swell_id: null,
      position: 1,
      started_at: '2026-03-02T12:00:00Z',
      ends_at: '2026-03-02T12:03:00Z',
      extended_minutes: 0,
      pick: 'planned' as const,
      result: 'done' as const,
      check_back_id: null,
    };
    expect(await run('close', { break_runs: [planned] }, null)).toBe(`/s/${SID}/after`);
    expect(await run('after', { break_runs: [planned] }, null)).toBe(true);
  });
  it('shows the ridden page only after riding it out', async () => {
    expect(await run('ridden', { outcome: 'rode_it_out' }, null)).toBe(true);
    expect(await run('ridden', { outcome: 'slipped' }, null)).toBe('/');
    expect(await run('ridden', {}, null)).toBe('/');
  });
});
