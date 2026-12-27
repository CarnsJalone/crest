import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import type { Note, Session, SwellDetail } from '../../../../../src/client/src/app/core/api/models';
import { errorInterceptor } from '../../../../../src/client/src/app/core/http/error.interceptor';
import { settle } from '../../../testing';
import { WaveStore } from '../../../../../src/client/src/app/features/wave/wave.store';
import { withInterceptors } from '@angular/common/http';
import { Subject, of, throwError } from 'rxjs';
import { NotesApi } from '../../../../../src/client/src/app/features/support/notes-api';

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

const noNotes = () => of({ notes: [] });

async function setup(notes: Partial<NotesApi> = { forSwell: noNotes }) {
  TestBed.configureTestingModule({
    providers: [
      { provide: NotesApi, useValue: notes },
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

  const RUN = {
    id: 'run1',
    break_id: 'walk',
    swell_id: 'bored',
    position: 1,
    started_at: '2026-03-02T12:00:00Z',
    ends_at: '2026-03-02T12:03:00Z',
    extended_minutes: 0,
    pick: 'chosen' as const,
    check_back_id: 'cb1',
  };

  it('starts a break, which locks the wave into it', async () => {
    const { store, http } = await setup();
    store.session.set(session());
    const done = store.startBreak('walk');
    const req = http.expectOne(`/api/v1/sessions/${SID}/breaks/walk/start`);
    expect(req.request.method).toBe('POST');
    req.flush(RUN);
    expect((await done)?.ends_at).toBe('2026-03-02T12:03:00Z');
    expect(store.activeBreak()?.break_id).toBe('walk');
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

  it('a break already running elsewhere re-reads the wave', async () => {
    const { store, http } = await setup();
    const done = store.startBreak('walk');
    http
      .expectOne(`/api/v1/sessions/${SID}/breaks/walk/start`)
      .flush({ detail: 'x', code: 'break_active' }, { status: 409, statusText: 'x' });
    await tick();
    http.expectOne(`/api/v1/sessions/${SID}`).flush(session({ active_break: RUN }));
    expect(await done).toBeNull();
    expect(store.error()?.code).toBe('break_active');
    expect(store.activeBreak()?.break_id).toBe('walk');
  });

  it('adds time to the running break', async () => {
    const { store, http } = await setup();
    store.session.set(session({ active_break: RUN }));
    const done = store.extendBreak(5);
    const req = http.expectOne(`/api/v1/sessions/${SID}/breaks/active/extend`);
    expect(req.request.body).toEqual({ minutes: 5 });
    req.flush({ ...RUN, ends_at: '2026-03-02T12:08:00Z', extended_minutes: 5 });
    await done;
    expect(store.activeBreak()?.ends_at).toBe('2026-03-02T12:08:00Z');
  });

  it('Done frees the wave, then asks how the wave is now', async () => {
    const { store, http, nav } = await setup();
    store.session.set(session({ active_break: RUN }));
    const done = store.finishBreak();
    const req = http.expectOne(`/api/v1/sessions/${SID}/breaks/active/finish`);
    expect(req.request.body).toEqual({ result: 'done' });
    req.flush(null, { status: 204, statusText: 'No Content' });
    await tick();
    http.expectOne(`/api/v1/sessions/${SID}`).flush(session());
    await done;
    expect(store.activeBreak()).toBeNull();
    expect(nav).toHaveBeenCalledWith(['/s', SID, 'close']);
  });

  it('Done carries on to the re-rate page even if the break was already over', async () => {
    const { store, http, nav } = await setup();
    store.session.set(session({ active_break: RUN }));
    const done = store.finishBreak();
    http
      .expectOne(`/api/v1/sessions/${SID}/breaks/active/finish`)
      .flush({ detail: 'x', code: 'no_active_break' }, { status: 409, statusText: 'x' });
    await tick();
    http.expectOne(`/api/v1/sessions/${SID}`).flush(session());
    await done;
    expect(nav).toHaveBeenCalledWith(['/s', SID, 'close']);
  });

  it('"I\'m still riding" keeps this wave and goes back to its breaks', async () => {
    const { store, http, nav } = await setup();
    const done = store.stillRiding(4);
    const req = http.expectOne(`/api/v1/sessions/${SID}/still-riding`);
    expect(req.request.body).toEqual({ intensity: 4 });
    req.flush(session());
    await done;
    expect(store.session()?.id).toBe(SID);
    expect(nav).toHaveBeenCalledWith(['/s', SID, 'w']);

    const again = store.stillRiding(null);
    const second = http.expectOne(`/api/v1/sessions/${SID}/still-riding`);
    expect(second.request.body).toEqual({});
    second.flush(session());
    await again;
  });

  it('"I\'m still riding" on a wave that already ended recovers instead of failing', async () => {
    const { store, http, nav } = await setup();
    const done = store.stillRiding(null);
    http
      .expectOne(`/api/v1/sessions/${SID}/still-riding`)
      .flush({ detail: 'x', code: 'session_closed' }, { status: 409, statusText: 'x' });
    await tick();
    http.expectOne(`/api/v1/sessions/${SID}`).flush(session({ outcome: 'rode_it_out' }));
    await done;
    expect(nav).not.toHaveBeenCalledWith(['/s', SID, 'w']);
  });

  it('"I slipped" saves the rating first, then goes to the slip screens', async () => {
    const { store, http, nav } = await setup();
    const done = store.slipFromClose(6);
    const req = http.expectOne(`/api/v1/sessions/${SID}`);
    expect(req.request.method).toBe('PATCH');
    expect(req.request.body).toEqual({ intensity_end: 6 });
    req.flush(session({ intensity_end: 6 }));
    await done;
    expect(nav).toHaveBeenCalledWith(['/slip'], { queryParams: { sid: SID } });
  });

  it('"I slipped" with no rating goes straight there', async () => {
    const { store, http, nav } = await setup();
    await store.slipFromClose(null);
    http.expectNone(`/api/v1/sessions/${SID}`);
    expect(nav).toHaveBeenCalledWith(['/slip'], { queryParams: { sid: SID } });
  });

  const CAPSIZE = { ...RUN, pick: 'capsize' as const, swell_id: null };

  it('Done on a capsize break goes to its questions', async () => {
    const { store, http, nav } = await setup();
    store.session.set(session({ active_break: CAPSIZE }));
    const done = store.finishBreak();
    http.expectOne(`/api/v1/sessions/${SID}/breaks/active/finish`).flush(null);
    await tick();
    http
      .expectOne(`/api/v1/sessions/${SID}`)
      .flush(session({ break_runs: [{ ...CAPSIZE, result: 'done' }] }));
    await done;
    expect(nav).toHaveBeenCalledWith(['/s', SID, 'after']);
    expect(store.rates).toBe(true);
  });

  it('a swap opens the new break without adding to history', async () => {
    const { store, http, nav } = await setup();
    const done = store.swap();
    const req = http.expectOne(`/api/v1/sessions/${SID}/breaks/active/swap`);
    expect(req.request.method).toBe('POST');
    req.flush({ ...CAPSIZE, id: 'run2', break_id: 'water' });
    await done;
    expect(nav).toHaveBeenCalledWith(['/s', SID, 'b', 'water'], { replaceUrl: true });
  });

  it('a swap of a break finished elsewhere goes to the questions', async () => {
    const { store, http, nav } = await setup();
    const done = store.swap();
    http
      .expectOne(`/api/v1/sessions/${SID}/breaks/active/swap`)
      .flush({ detail: 'x', code: 'no_active_break' }, { status: 409, statusText: 'x' });
    await tick();
    http.expectOne(`/api/v1/sessions/${SID}`).flush(session());
    await done;
    expect(nav).toHaveBeenCalledWith(['/s', SID, 'after']);
  });

  it('another random break opens it', async () => {
    const { store, http, nav } = await setup();
    const done = store.anotherRandom();
    http
      .expectOne(`/api/v1/sessions/${SID}/capsize`)
      .flush(session({ active_break: CAPSIZE, break_runs: [CAPSIZE] }));
    await done;
    expect(nav).toHaveBeenCalledWith(['/s', SID, 'b', 'walk']);
  });

  const EMPTY = { before: null, now: null, swell: null };
  const ALL = { before: 9, now: 5, swell: 'bored' };

  it('"I rode it out" after a capsize sends one request with only the answers given', async () => {
    const { store, http, nav } = await setup();
    store.session.set(session());
    const done = store.rodeItOutAfter(ALL);
    const req = http.expectOne(`/api/v1/sessions/${SID}`);
    expect(req.request.body).toEqual({
      outcome: 'rode_it_out',
      intensity_before: 9,
      intensity_end: 5,
      swell_id: 'bored',
    });
    req.flush(session({ outcome: 'rode_it_out' }));
    await done;
    expect(nav).toHaveBeenCalledWith(['/s', SID, 'ridden']);

    const skipped = store.rodeItOutAfter(EMPTY);
    const second = http.expectOne(`/api/v1/sessions/${SID}`);
    expect(second.request.body).toEqual({ outcome: 'rode_it_out' });
    second.flush(session({ outcome: 'rode_it_out' }));
    await skipped;
  });

  it('"I\'m still riding" after a capsize posts once, then shows the still-riding page', async () => {
    const { store, http, nav } = await setup();
    store.session.set(session({ swell_id: 'bored' }));
    const done = store.stillRidingAfter(ALL);
    const req = http.expectOne(`/api/v1/sessions/${SID}/still-riding`);
    // The swell is the wave's already: not sent again.
    expect(req.request.body).toEqual({ intensity_before: 9, intensity: 5 });
    req.flush(session());
    await done;
    expect(nav).toHaveBeenCalledWith(['/s', SID, 'still']);
  });

  it('"I slipped" after a capsize saves only when there is something to save', async () => {
    const { store, http, nav } = await setup();
    store.session.set(session());
    await store.slipAfter(EMPTY);
    http.expectNone(`/api/v1/sessions/${SID}`);
    expect(nav).toHaveBeenCalledWith(['/slip'], { queryParams: { sid: SID } });

    const done = store.slipAfter({ ...EMPTY, now: 7 });
    const req = http.expectOne(`/api/v1/sessions/${SID}`);
    expect(req.request.body).toEqual({ intensity_end: 7 });
    req.flush(session());
    await done;
  });

  it('changing the swell mid-wave does not ask for a rating again', async () => {
    const { store, http, nav } = await setup();
    const done = store.chooseSwell('bored');
    http
      .expectOne(`/api/v1/sessions/${SID}`)
      .flush(session({ swell_id: 'bored', break_runs: [{ ...RUN, result: 'done' }] }));
    await tick();
    http.expectOne('/api/v1/swells/bored').flush(detail(true));
    await done;
    expect(nav).toHaveBeenCalledWith(['/s', SID, 'w']);
  });

  describe('notes from last time', () => {
    const note = (id: string) => ({ id, text: `idea ${id}` }) as Note;

    async function loaded(api: Partial<NotesApi>) {
      const all = await setup(api);
      const done = all.store.refresh();
      all.http.expectOne(`/api/v1/sessions/${SID}`).flush(session({ swell_id: 'bored' }));
      await tick();
      all.http.expectOne('/api/v1/swells/bored').flush(detail(true));
      await done;
      return all;
    }

    it('come with the swell, and a new wave starts without them', async () => {
      const { store } = await loaded({ forSwell: () => of({ notes: [note('a')] }) });
      expect(store.notes()).toEqual([note('a')]);
      store.open('another');
      expect(store.notes()).toEqual([]);
    });

    it('never break the page when they cannot be loaded', async () => {
      const { store } = await loaded({ forSwell: () => throwError(() => new Error('down')) });
      expect(store.swell()?.swell.name).toBe('Bored');
      expect(store.notes()).toEqual([]);
    });

    it('drop a hidden one and let an older one move up', async () => {
      let shown = [note('a'), note('b')];
      const update = vi.fn(() => {
        shown = [note('b'), note('c')];
        return of(note('a'));
      });
      const { store } = await loaded({ forSwell: () => of({ notes: shown }), update });
      expect(await store.hideNote('a')).toBe(true);
      expect(update).toHaveBeenCalledWith('a', { hidden: true });
      expect(store.notes().map((n) => n.id)).toEqual(['b', 'c']);
    });

    it('keep one that could not be hidden', async () => {
      const { store } = await loaded({
        forSwell: () => of({ notes: [note('a')] }),
        update: () => throwError(() => new Error('down')),
      });
      expect(await store.hideNote('a')).toBe(false);
      expect(store.notes()).toEqual([note('a')]);
    });

    it('keeps the others when the list cannot be read again after a hide', async () => {
      let asked = 0;
      const { store } = await loaded({
        forSwell: () =>
          asked++ ? throwError(() => new Error('down')) : of({ notes: [note('a'), note('b')] }),
        update: () => of(note('a')),
      });
      await store.hideNote('a');
      expect(store.notes()).toEqual([note('b')]);
    });

    const other = { ...detail(true), swell: { id: 'other', name: 'Other', intensity: true } };
    const notesOf = (id: string) => of({ notes: [note(`${id}-note`)] });

    it('does not put a hidden note’s swell back after the swell has changed', async () => {
      const patched = new Subject<Note>();
      const { store, http } = await loaded({ forSwell: notesOf, update: () => patched });
      const hiding = store.hideNote('bored-note');
      const choosing = store.chooseSwell('other');
      http.expectOne(`/api/v1/sessions/${SID}`).flush(session({ swell_id: 'other' }));
      await tick();
      http.expectOne('/api/v1/swells/other').flush(other);
      await choosing;
      patched.next(note('bored-note'));
      patched.complete();
      await hiding;
      expect(store.notes()).toEqual([note('other-note')]);
    });

    it('drops a late refresh of the swell they have left', async () => {
      const slow = new Subject<{ notes: Note[] }>();
      const { store, http } = await setup({
        forSwell: (id: string) => (id === 'bored' ? slow : notesOf(id)),
      });
      const refreshing = store.refresh();
      http.expectOne(`/api/v1/sessions/${SID}`).flush(session({ swell_id: 'bored' }));
      await tick();
      const late = http.expectOne('/api/v1/swells/bored');
      const choosing = store.chooseSwell('other');
      http.expectOne(`/api/v1/sessions/${SID}`).flush(session({ swell_id: 'other' }));
      await tick();
      http.expectOne('/api/v1/swells/other').flush(other);
      await choosing;
      late.flush(detail(true));
      slow.next({ notes: [note('bored-note')] });
      slow.complete();
      await refreshing;
      expect(store.swell()?.swell.id).toBe('other');
      expect(store.notes()).toEqual([note('other-note')]);
    });

    it('lets only the latest swell choice land', async () => {
      const { store, http, nav } = await loaded({ forSwell: notesOf });
      const first = store.chooseSwell('bored');
      const slow = http.expectOne(`/api/v1/sessions/${SID}`);
      const second = store.chooseSwell('other');
      http.expectOne(`/api/v1/sessions/${SID}`).flush(session({ swell_id: 'other' }));
      await tick();
      http.expectOne('/api/v1/swells/other').flush(other);
      await second;
      slow.flush(session({ swell_id: 'bored' }));
      await tick();
      http.expectOne('/api/v1/swells/bored').flush(detail(true));
      await first;
      expect(store.swell()?.swell.id).toBe('other');
      expect(store.notes()).toEqual([note('other-note')]);
      expect(nav).toHaveBeenCalledTimes(1);
    });

    it('never brings a hidden note back with an answer asked for before the hide', async () => {
      const slow = new Subject<{ notes: Note[] }>();
      let asked = 0;
      const { store, http } = await loaded({
        forSwell: () => (asked++ === 1 ? slow : of({ notes: [note('a'), note('b')] })),
        update: () => of(note('a')),
      });
      const refreshing = store.refresh();
      http.expectOne(`/api/v1/sessions/${SID}`).flush(session({ swell_id: 'bored' }));
      await tick();
      const swell = http.expectOne('/api/v1/swells/bored');
      await store.hideNote('a');
      swell.flush(detail(true));
      slow.next({ notes: [note('a'), note('b')] });
      slow.complete();
      await refreshing;
      expect(store.notes()).toEqual([note('b')]);
    });
  });
});
