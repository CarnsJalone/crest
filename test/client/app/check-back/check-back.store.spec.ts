import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { settle } from '../../testing';
import type { CheckBack, Plan, Session } from '../../../../src/client/src/app/core/api/models';
import { errorInterceptor } from '../../../../src/client/src/app/core/http/error.interceptor';
import { CheckBackStore } from '../../../../src/client/src/app/check-back/check-back.store';
import { planSentence } from '../../../../src/client/src/app/check-back/plan-words';
import { PlansApi } from '../../../../src/client/src/app/check-back/plans-api';

const SID = '11111111-2222-3333-4444-555555555555';
const PENDING = '/api/v1/check-backs/pending';
const PLAN = '/api/v1/plans/next';
const OPEN = '/api/v1/sessions/open';

/** Answer a look: the pending check-backs and the plan. */
function answer(http: HttpTestingController, checkBacks: CheckBack[], plan: Plan | null = null) {
  for (const r of http.match(PENDING)) r.flush(checkBacks);
  for (const r of http.match(PLAN)) r.flush(plan);
}

const plan = (over: Partial<Plan> = {}): Plan => ({
  id: 'p1',
  break: { id: 'walk', name: 'Take a short walk' },
  hour: 21,
  due_at: new Date(Date.now() - 1000).toISOString(),
  when: 'today',
  ...over,
});

const checkBack = (over: Partial<CheckBack> = {}): CheckBack => ({
  id: 'cb1',
  session_id: SID,
  reason: 'wave_open',
  break_id: null,
  due_at: new Date(Date.now() - 1000).toISOString(),
  snoozes: 0,
  can_snooze: true,
  url: `/s/${SID}/close`,
  ...over,
});

async function setup(first: CheckBack[], url = '/reports', planned: Plan | null = null) {
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(withInterceptors([errorInterceptor])),
      provideHttpClientTesting(),
      provideRouter([{ path: '**', children: [] }]),
      CheckBackStore,
    ],
  });
  const router = TestBed.inject(Router);
  await router.navigateByUrl(url);
  const http = TestBed.inject(HttpTestingController);
  const store = TestBed.inject(CheckBackStore);
  await settle();
  // The store asks once when it starts (and again after the navigation above, if it ran first).
  answer(http, first, planned);
  await settle();
  return { store, http, router };
}

describe('CheckBackStore', () => {
  it('shows a due check-back and tells the server once', async () => {
    const { store, http } = await setup([checkBack()]);
    expect(store.active()?.id).toBe('cb1');
    http.expectOne('/api/v1/check-backs/cb1/seen').flush(checkBack());
    http.verify();
  });

  it('stays quiet where the page already asks, and shows up once you leave', async () => {
    const { store, http, router } = await setup([checkBack()], '/');
    expect(store.active()).toBeNull();
    http.expectNone('/api/v1/check-backs/cb1/seen');

    await router.navigateByUrl('/reports');
    await settle();
    answer(http, [checkBack()]);
    await settle();
    expect(store.active()?.id).toBe('cb1');
    http.match('/api/v1/check-backs/cb1/seen').forEach((r) => r.flush(checkBack()));
  });

  it.each(['/s/abc/w', '/slip', '/checked-in'])('stays quiet on %s', async (url) => {
    const { store } = await setup([checkBack()], url);
    expect(store.active()).toBeNull();
  });

  it('waits for one that is not due yet, then shows it', async () => {
    const { store, http } = await setup([
      checkBack({ due_at: new Date(Date.now() + 300).toISOString() }),
    ]);
    expect(store.active()).toBeNull();
    await vi.waitFor(() => expect(store.active()?.id).toBe('cb1'), { timeout: 2000 });
    http.match('/api/v1/check-backs/cb1/seen').forEach((r) => r.flush(checkBack()));
  });

  it('"I rode it out" closes the wave and goes to the ridden page', async () => {
    const { store, http, router } = await setup([checkBack()]);
    http.match('/api/v1/check-backs/cb1/seen').forEach((r) => r.flush(checkBack()));
    const nav = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const done = store.rodeItOut();
    const req = http.expectOne(`/api/v1/sessions/${SID}`);
    expect(req.request.method).toBe('PATCH');
    expect(req.request.body).toEqual({ outcome: 'rode_it_out' });
    req.flush({});
    await settle();
    expect(nav).toHaveBeenCalledWith(['/s', SID, 'ridden']);
    answer(http, []);
    await done;
    expect(store.active()).toBeNull();
  });

  it('"I slipped" goes to the slip screen for that wave', async () => {
    const { store, http, router } = await setup([checkBack()]);
    http.match('/api/v1/check-backs/cb1/seen').forEach((r) => r.flush(checkBack()));
    const nav = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    await store.slipped();
    expect(nav).toHaveBeenCalledWith(['/slip'], { queryParams: { sid: SID } });
    expect(store.active()).toBeNull();
  });

  it("a break timer's card takes you back to the break", async () => {
    const timer = checkBack({
      reason: 'break_timer',
      break_id: 'walk',
      url: `/s/${SID}/b/walk`,
    });
    const { store, http, router } = await setup([timer]);
    http.match('/api/v1/check-backs/cb1/seen').forEach((r) => r.flush(timer));
    const nav = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    await store.toBreak();
    expect(nav).toHaveBeenCalledWith(`/s/${SID}/b/walk`);
    expect(store.active()).toBeNull();
  });

  it('snoozing asks the server, then looks again', async () => {
    const { store, http } = await setup([checkBack()]);
    http.match('/api/v1/check-backs/cb1/seen').forEach((r) => r.flush(checkBack()));
    const done = store.snooze(5);
    const req = http.expectOne('/api/v1/check-backs/cb1/snooze');
    expect(req.request.body).toEqual({ minutes: 5 });
    req.flush(checkBack({ id: 'cb2', snoozes: 1 }));
    await settle();
    answer(http, [checkBack({ id: 'cb2', due_at: new Date(Date.now() + 300_000).toISOString() })]);
    await done;
    expect(store.active()).toBeNull();
  });

  it('the last snooze just closes the card, with no request', async () => {
    const { store, http } = await setup([checkBack({ can_snooze: false })]);
    http.match('/api/v1/check-backs/cb1/seen').forEach((r) => r.flush(checkBack()));
    await store.snooze();
    expect(store.active()).toBeNull();
    http.expectNone('/api/v1/check-backs/cb1/snooze');
  });
});

describe('CheckBackStore with a planned check-in', () => {
  async function due(url = '/reports', open: unknown = null, over: Partial<Plan> = {}) {
    const ctx = await setup([], url, plan(over));
    ctx.http.match(OPEN).forEach((r) => r.flush({ session: open, check_back_due: false }));
    await settle();
    return ctx;
  }

  it.each(['/reports', '/'])('shows a due plan on %s and tells the server once', async (url) => {
    const { store, http } = await due(url);
    expect(store.plan()?.id).toBe('p1');
    http.expectOne('/api/v1/plans/p1/seen').flush(null);
    http.verify();
  });

  it.each(['/s/abc/w', '/slip', '/checked-in'])('keeps a plan quiet on %s', async (url) => {
    const { store, http } = await due(url);
    expect(store.plan()).toBeNull();
    http.expectNone(OPEN);
  });

  it('waits while a wave is open', async () => {
    const { store, http } = await due('/reports', { entry: 'craving' });
    expect(store.plan()).toBeNull();
    http.expectNone('/api/v1/plans/p1/seen');
  });

  it('lets a due check-back go first', async () => {
    const { store, http } = await setup([checkBack()], '/reports', plan());
    expect(store.active()?.id).toBe('cb1');
    expect(store.plan()).toBeNull();
    http.expectNone(OPEN);
  });

  it('shows a plan when its time comes, with no page load', async () => {
    const { store, http } = await setup(
      [],
      '/reports',
      plan({ due_at: new Date(Date.now() + 300).toISOString() }),
    );
    expect(store.plan()).toBeNull();
    await vi.waitFor(() => http.expectOne(OPEN).flush({ session: null }), { timeout: 2000 });
    await settle();
    expect(store.plan()?.id).toBe('p1');
  });

  it('looks again when a plan is set on another page', async () => {
    const { http } = await setup([]);
    TestBed.inject(PlansApi).set({ hour: 21, break_id: null }).subscribe();
    http.expectOne({ method: 'PUT', url: PLAN }).flush(plan());
    await settle();
    expect(http.match((r) => r.method === 'GET' && r.url === PLAN).length).toBe(1);
  });

  it('"Waters are calm" answers it and records nothing else', async () => {
    const { store, http } = await due();
    const done = store.calm();
    http.expectOne('/api/v1/plans/p1/calm').flush(null);
    await settle();
    answer(http, []);
    await done;
    expect(store.plan()).toBeNull();
  });

  it.each([
    [{ active_break: { break_id: 'walk' } }, ['/s', SID, 'b', 'walk']],
    [{ active_break: null, swell_id: null, break_runs: [] }, ['/s', SID]],
    [{ active_break: null, swell_id: 'bored', break_runs: [] }, ['/s', SID, 'w']],
  ])('starting goes where the wave is', async (session, path) => {
    const { store, http, router } = await due();
    const nav = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const done = store.startPlan();
    const req = http.expectOne('/api/v1/plans/p1/start');
    req.flush({ id: SID, ...session } as unknown as Session);
    await settle();
    answer(http, []);
    await done;
    expect(nav).toHaveBeenCalledWith(path);
  });

  it('words the hour and the break', () => {
    expect(planSentence(plan())).toBe('You wanted Take a short walk ready for tonight.');
    expect(planSentence(plan({ hour: 13 }))).toBe('You wanted Take a short walk ready for today.');
    expect(planSentence(plan({ break: null }))).toBe('You wanted a check-in tonight.');
  });
});
