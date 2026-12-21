import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import type { Session, SwellDetail } from '../../core/api/models';
import { errorInterceptor } from '../../core/http/error.interceptor';
import { settle } from '../../../testing';
import { WaveStore } from './wave.store';
import { withInterceptors } from '@angular/common/http';

const SID = '11111111-2222-3333-4444-555555555555';
const session = (over: Partial<Session> = {}): Session => ({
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
const detail = (intensity: boolean): SwellDetail => ({
  swell: { id: 'bored', name: 'Bored', intensity },
  breaks: [{ id: 'walk', name: 'Walk', type: 'guided-instructions', steps: [] }],
});

async function setup() {
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(withInterceptors([errorInterceptor])),
      provideHttpClientTesting(),
      provideRouter([]),
      WaveStore,
    ],
  });
  const http = TestBed.inject(HttpTestingController);
  const router = TestBed.inject(Router);
  const nav = vi.spyOn(router, 'navigate').mockResolvedValue(true);
  const navUrl = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
  const store = TestBed.inject(WaveStore);
  store.open(SID);
  await settle(); // the two lists load as soon as the store exists
  http.expectOne('/api/v1/swells').flush({ config_version_id: 1, swells: [] });
  http.expectOne((r) => r.url === '/api/v1/principles').flush([]);
  return { store, http, nav, navUrl };
}
const tick = () => new Promise((r) => setTimeout(r));

describe('WaveStore', () => {
  it('loads the session and, once chosen, its swell', async () => {
    const { store, http } = await setup();
    const done = store.refresh();
    http.expectOne(`/api/v1/sessions/${SID}`).flush(session({ swell_id: 'bored' }));
    await tick();
    http.expectOne('/api/v1/swells/bored').flush(detail(true));
    expect((await done)?.swell_id).toBe('bored');
    expect(store.swell()?.swell.name).toBe('Bored');
    expect(store.rates).toBe(true);
  });

  it('treats an unknown session as gone', async () => {
    const { store, http } = await setup();
    const done = store.refresh();
    http
      .expectOne(`/api/v1/sessions/${SID}`)
      .flush({ detail: 'x', code: 'not_found' }, { status: 404, statusText: 'x' });
    expect(await done).toBeNull();
  });

  it('goes to the rating step for a swell with intensity, and straight to the breaks without', async () => {
    for (const [intensity, step] of [
      [true, 'rate'],
      [false, 'w'],
    ] as const) {
      TestBed.resetTestingModule();
      const { store, http, nav } = await setup();
      const done = store.chooseSwell('bored');
      http.expectOne(`/api/v1/sessions/${SID}`).flush(session({ swell_id: 'bored' }));
      await tick();
      http.expectOne('/api/v1/swells/bored').flush(detail(intensity));
      await done;
      expect(nav).toHaveBeenCalledWith(['/s', SID, step]);
    }
  });

  it('only sends a rating when there is one', async () => {
    const { store, http, nav } = await setup();
    await store.rate(null);
    http.expectNone(`/api/v1/sessions/${SID}`);
    expect(nav).toHaveBeenCalledWith(['/s', SID, 'w']);

    const done = store.rate(7);
    const req = http.expectOne(`/api/v1/sessions/${SID}`);
    expect(req.request.method).toBe('PATCH');
    expect(req.request.body).toEqual({ intensity_start: 7 });
    req.flush(session({ intensity_start: 7 }));
    await done;
    expect(store.session()?.intensity_start).toBe(7);
  });

  it('closes with an optional ending rating and shows the ridden page', async () => {
    const { store, http, nav } = await setup();
    const done = store.rodeItOut(3);
    const req = http.expectOne(`/api/v1/sessions/${SID}`);
    expect(req.request.body).toEqual({ outcome: 'rode_it_out', intensity_end: 3 });
    req.flush(session({ outcome: 'rode_it_out' }));
    await done;
    expect(nav).toHaveBeenCalledWith(['/s', SID, 'ridden']);

    const skipped = store.rodeItOut(null);
    expect(http.expectOne(`/api/v1/sessions/${SID}`).request.body).toEqual({
      outcome: 'rode_it_out',
    });
    http.match(`/api/v1/sessions/${SID}`);
    void skipped;
  });

  it('a double tap on a closed wave lands on the ridden page, not an error', async () => {
    const { store, http, navUrl } = await setup();
    const done = store.rodeItOut(null);
    http
      .expectOne(`/api/v1/sessions/${SID}`)
      .flush({ detail: 'closed', code: 'session_closed' }, { status: 409, statusText: 'x' });
    await tick();
    http.expectOne(`/api/v1/sessions/${SID}`).flush(session({ outcome: 'rode_it_out' }));
    await done;
    expect(navUrl).toHaveBeenCalledWith(`/s/${SID}/ridden`);
    expect(store.error()).toBeNull();
  });

  it('a write on a slipped wave goes home', async () => {
    const { store, http, navUrl } = await setup();
    const done = store.chooseSwell('bored');
    http
      .expectOne(`/api/v1/sessions/${SID}`)
      .flush({ detail: 'x', code: 'session_closed' }, { status: 409, statusText: 'x' });
    await tick();
    http.expectOne(`/api/v1/sessions/${SID}`).flush(session({ outcome: 'slipped' }));
    await done;
    expect(navUrl).toHaveBeenCalledWith('/');
  });

  it('shows a warm error for other failures and stays put', async () => {
    const { store, http, nav } = await setup();
    const done = store.rate(5);
    http
      .expectOne(`/api/v1/sessions/${SID}`)
      .flush({ detail: 'boom', code: 'invalid' }, { status: 422, statusText: 'x' });
    await done;
    expect(store.error()?.message).toContain("didn't fit");
    expect(nav).not.toHaveBeenCalled();
    expect(store.busy()).toBe(false);
  });

  it('never lets a failed analytics event surface', async () => {
    const { store, http } = await setup();
    const done = store.log({ type: 'principle_viewed', principle_id: 'urges-pass' });
    http
      .expectOne(`/api/v1/sessions/${SID}/events`)
      .flush({ detail: 'x', code: 'session_closed' }, { status: 409, statusText: 'x' });
    await done;
    expect(store.error()).toBeNull();
  });

  it('starts a timed break and returns when it ends', async () => {
    const { store, http } = await setup();
    const done = store.startBreak('walk');
    const req = http.expectOne(`/api/v1/sessions/${SID}/breaks/walk/start`);
    expect(req.request.method).toBe('POST');
    const body = {
      break_id: 'walk',
      type: 'background-task',
      started_at: '2026-03-02T12:00:00Z',
      ends_at: '2026-03-02T12:03:00Z',
    };
    req.flush(body);
    expect((await done)?.ends_at).toBe('2026-03-02T12:03:00Z');
  });

  it('a break that cannot start shows a warm error and returns null', async () => {
    const { store, http } = await setup();
    const done = store.startBreak('walk');
    http
      .expectOne(`/api/v1/sessions/${SID}/breaks/walk/start`)
      .flush({ detail: 'x', code: 'invalid' }, { status: 422, statusText: 'x' });
    expect(await done).toBeNull();
    expect(store.error()).not.toBeNull();
  });

  it('records how a break ended, then asks how the wave is now', async () => {
    const { store, http, nav } = await setup();
    const done = store.leaveBreak('walk', 'skipped');
    const req = http.expectOne(`/api/v1/sessions/${SID}/breaks/walk/finish`);
    expect(req.request.body).toEqual({ result: 'skipped' });
    req.flush(null, { status: 204, statusText: 'No Content' });
    await done;
    expect(nav).toHaveBeenCalledWith(['/s', SID, 'close']);
  });

  it('still asks how the wave is now when recording fails', async () => {
    const { store, http, nav } = await setup();
    const done = store.leaveBreak('walk', 'done');
    http
      .expectOne(`/api/v1/sessions/${SID}/breaks/walk/finish`)
      .flush({ detail: 'x', code: 'session_closed' }, { status: 409, statusText: 'x' });
    await done;
    expect(nav).toHaveBeenCalledWith(['/s', SID, 'close']);
    expect(store.error()).toBeNull();
  });
});
