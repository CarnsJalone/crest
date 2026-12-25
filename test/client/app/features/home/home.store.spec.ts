import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import type { Session } from '../../../../../src/client/src/app/core/api/models';
import { errorInterceptor } from '../../../../../src/client/src/app/core/http/error.interceptor';
import { settle } from '../../../testing';
import { HomeStore } from '../../../../../src/client/src/app/features/home/home.store';

const session = (over: Partial<Session>): Session => ({
  id: 'abc',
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

async function setup(open: { session: Session | null; check_back_due: boolean }) {
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(withInterceptors([errorInterceptor])),
      provideHttpClientTesting(),
      provideRouter([]),
      HomeStore,
    ],
  });
  const http = TestBed.inject(HttpTestingController);
  const router = TestBed.inject(Router);
  const nav = vi.spyOn(router, 'navigate').mockResolvedValue(true);
  const navUrl = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
  const store = TestBed.inject(HomeStore);
  await settle();
  http.expectOne('/api/v1/greeting').flush({ text: 'Hello there.' });
  http.expectOne('/api/v1/sessions/open').flush(open);
  await settle();
  return { store, http, nav, navUrl };
}
const tick = () => new Promise((r) => setTimeout(r));

describe('HomeStore', () => {
  it('has no unfinished wave when nothing is open', async () => {
    const { store } = await setup({ session: null, check_back_due: false });
    expect(store.wave()).toBeNull();
    expect(store.greeting.value()?.text).toBe('Hello there.');
  });

  it('an open check-in is not a wave to check back on', async () => {
    const { store } = await setup({
      session: session({ entry: 'ok_checkin' }),
      check_back_due: false,
    });
    expect(store.wave()).toBeNull();
  });

  it('surfaces an unfinished craving and whether the check-back is due', async () => {
    const { store } = await setup({ session: session({}), check_back_due: true });
    expect(store.wave()?.id).toBe('abc');
    expect(store.checkBackDue()).toBe(true);
  });

  it('check-in logs a check-in and shows the thank-you page', async () => {
    const { store, http, navUrl } = await setup({ session: null, check_back_due: false });
    const done = store.checkIn();
    const req = http.expectOne('/api/v1/sessions');
    expect(req.request.body).toEqual({ entry: 'ok_checkin' });
    req.flush(session({ entry: 'ok_checkin', outcome: 'ok' }));
    await done;
    expect(navUrl).toHaveBeenCalledWith('/checked-in');
  });

  it('riding a wave starts a craving and opens its flow', async () => {
    const { store, http, nav } = await setup({ session: null, check_back_due: false });
    const done = store.startWave();
    http.expectOne('/api/v1/sessions').flush(session({ id: 'new1' }));
    await done;
    expect(nav).toHaveBeenCalledWith(['/s', 'new1']);
  });

  it('capsize posts once and opens the running break', async () => {
    const { store, http, nav } = await setup({ session: null, check_back_due: false });
    const done = store.capsize();
    expect(store.busy()).toBe(true);
    const req = http.expectOne('/api/v1/capsize');
    expect(req.request.method).toBe('POST');
    req.flush(session({ id: 'new1', active_break: { break_id: 'walk' } as never }));
    await done;
    expect(nav).toHaveBeenCalledWith(['/s', 'new1', 'b', 'walk']);
    expect(store.busy()).toBe(false);
  });

  it('a failed capsize shows the error and frees the buttons', async () => {
    const { store, http, nav } = await setup({ session: null, check_back_due: false });
    const done = store.capsize();
    http
      .expectOne('/api/v1/capsize')
      .flush({ detail: 'x', code: 'invalid' }, { status: 422, statusText: 'x' });
    await done;
    await settle();
    http.expectOne('/api/v1/sessions/open').flush({ session: null, check_back_due: false });
    expect(store.error()).not.toBeNull();
    expect(store.busy()).toBe(false);
    expect(nav).not.toHaveBeenCalled();
  });

  it('"I rode it out" on the check-back card closes the wave', async () => {
    const { store, http, nav } = await setup({ session: session({}), check_back_due: true });
    const done = store.rodeIt();
    const req = http.expectOne('/api/v1/sessions/abc');
    expect(req.request.body).toEqual({ outcome: 'rode_it_out' });
    req.flush(session({ outcome: 'rode_it_out' }));
    await tick();
    await done;
    expect(nav).toHaveBeenCalledWith(['/s', 'abc', 'ridden']);
  });
});
