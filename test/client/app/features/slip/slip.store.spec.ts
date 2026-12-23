import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import type { Session } from '../../../../../src/client/src/app/core/api/models';
import { settle } from '../../../testing';
import { SlipStore } from '../../../../../src/client/src/app/features/slip/slip.store';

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
const tick = () => new Promise((r) => setTimeout(r));

async function setup(sid: string | null) {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideRouter([]),
      {
        provide: ActivatedRoute,
        useValue: { snapshot: { queryParamMap: new Map(sid ? [['sid', sid]] : []) } },
      },
      SlipStore,
    ],
  });
  const http = TestBed.inject(HttpTestingController);
  const navUrl = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  const store = TestBed.inject(SlipStore);
  await settle();
  http.expectOne('/api/v1/swells').flush({ config_version_id: 1, swells: [] });
  return { store, http, navUrl };
}

describe('SlipStore', () => {
  it('logs a new slip when there is no wave to attach to', async () => {
    const { store, http, navUrl } = await setup(null);
    const done = store.submit('bored', '  text a friend ');
    await tick();
    const req = http.expectOne('/api/v1/slips');
    expect(req.request.body).toEqual({ swell_id: 'bored', next_time_note: 'text a friend' });
    req.flush(session({ outcome: 'slipped' }));
    await done;
    expect(navUrl).toHaveBeenCalledWith('/slip/logged');
  });

  it('attaches the slip to the open wave, and sends a blank note as null', async () => {
    const { store, http } = await setup(SID);
    http.expectOne(`/api/v1/sessions/${SID}`).flush(session({ swell_id: 'bored' }));
    const done = store.submit(null, '   ');
    await tick();
    http.expectOne(`/api/v1/sessions/${SID}`).flush(session({}));
    await tick();
    const req = http.expectOne(`/api/v1/sessions/${SID}/slip`);
    expect(req.request.body).toEqual({ swell_id: null, next_time_note: null });
    req.flush(session({ outcome: 'slipped' }));
    await done;
  });

  it('a resubmit after the slip was logged does not log it twice', async () => {
    const { store, http, navUrl } = await setup(SID);
    http.expectOne(`/api/v1/sessions/${SID}`).flush(session({ outcome: 'slipped' }));
    const done = store.submit(null, '');
    await tick();
    http.expectOne(`/api/v1/sessions/${SID}`).flush(session({ outcome: 'slipped' }));
    await done;
    http.expectNone(`/api/v1/sessions/${SID}/slip`);
    http.expectNone('/api/v1/slips');
    expect(navUrl).toHaveBeenCalledWith('/slip/logged');
  });

  it('a wave that already ended makes this a new slip', async () => {
    const { store, http } = await setup(SID);
    http.expectOne(`/api/v1/sessions/${SID}`).flush(session({ outcome: 'rode_it_out' }));
    const done = store.submit(null, '');
    await tick();
    http.expectOne(`/api/v1/sessions/${SID}`).flush(session({ outcome: 'rode_it_out' }));
    await tick();
    http.expectOne('/api/v1/slips').flush(session({ outcome: 'slipped' }));
    await done;
  });

  it('ignores a malformed sid in the link', async () => {
    const { store, http } = await setup('{{');
    expect(store.sid).toBeNull();
    http.expectNone((r) => r.url.includes('/sessions/'));
    expect(store.back).toEqual(['/']);
  });
});
