import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { type Observable, Subject, of, throwError } from 'rxjs';
import { ApiClient } from '../../../../../src/client/src/app/core/api/api-client';
import type { Note, Session } from '../../../../../src/client/src/app/core/api/models';
import { ApiError } from '../../../../../src/client/src/app/core/http/api-error';
import { NotesApi } from '../../../../../src/client/src/app/features/support/notes-api';
import { RiddenPage } from '../../../../../src/client/src/app/features/wave/ridden.page';
import { WaveStore } from '../../../../../src/client/src/app/features/wave/wave.store';
import { settle } from '../../../testing';

const saved = { id: 'n1', text: 'Water the plants.', swell_id: 'bored' } as Note;

async function setup({
  swell = 'bored' as string | null,
  note = null as Note | null,
  load = undefined as ((sid: string) => Observable<{ note: Note | null }>) | undefined,
} = {}) {
  const save = vi.fn(() => of({ note: null }));
  const api = { forSession: vi.fn(load ?? (() => of({ note }))), saveForSession: save };
  const session = signal({ id: 'sid1', swell_id: swell } as Session);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: NotesApi, useValue: api },
      { provide: ApiClient, useValue: { summary: () => of(null) } },
      {
        provide: WaveStore,
        useValue: {
          sid: 'sid1',
          session,
          swells: { value: signal({ swells: [{ id: 'bored', name: 'Bored' }] }) },
        },
      },
    ],
  });
  const f = TestBed.createComponent(RiddenPage);
  await settle();
  await f.whenStable();
  const el = f.nativeElement as HTMLElement;
  const type = async (value: string) => {
    const area = el.querySelector('textarea')!;
    area.value = value;
    area.dispatchEvent(new Event('input'));
    await f.whenStable();
  };
  const pick = async (value: string) => {
    const select = el.querySelector('select')!;
    select.value = value;
    select.dispatchEvent(new Event('change'));
    await f.whenStable();
  };
  return { f, el, save, session, page: f.componentInstance, type, pick };
}

const down = () => throwError(() => new ApiError(0, 'network'));

describe('ridden page note', () => {
  it('writes nothing when nothing was typed', async () => {
    const { page, save, el } = await setup();
    expect(el.querySelector('select')).toBeNull();
    expect(await page.leave()).toBe(true);
    expect(save).not.toHaveBeenCalled();
  });

  it('saves on the way out', async () => {
    const { page, save, type } = await setup();
    await type('  stretch first  ');
    expect(await page.leave()).toBe(true);
    expect(save).toHaveBeenCalledExactlyOnceWith('sid1', { text: 'stretch first' });
  });

  it('shows what was saved, and writes only a change', async () => {
    const { page, save, el, type } = await setup({ note: saved });
    expect(el.querySelector('textarea')!.value).toBe('Water the plants.');
    expect(await page.leave()).toBe(true);
    expect(save).not.toHaveBeenCalled();
    await type('');
    await page.leave();
    expect(save).toHaveBeenCalledWith('sid1', { text: null });
  });

  it('asks for a swell on a wave without one and sends it with the note', async () => {
    const { page, save, el, type, f } = await setup({ swell: null });
    const select = el.querySelector('select')!;
    select.value = 'bored';
    select.dispatchEvent(new Event('change'));
    await f.whenStable();
    expect(await page.leave()).toBe(true);
    expect(save).not.toHaveBeenCalled(); // a swell on its own is not a note
    await type('stretch');
    await page.leave();
    expect(save).toHaveBeenCalledWith('sid1', { text: 'stretch', swell_id: 'bored' });
  });

  it('stays once when the save fails, keeping the text, then lets them go', async () => {
    const { page, save, el, type, f } = await setup();
    save.mockImplementation(down);
    await type('stretch');
    expect(await page.leave()).toBe(false);
    await f.whenStable();
    expect(el.querySelector('crest-alert')!.textContent).toContain("Couldn't save your note");
    expect(el.querySelector('textarea')!.value).toBe('stretch');
    expect(await page.leave()).toBe(true);
    expect(save).toHaveBeenCalledTimes(2);
  });

  it('never holds someone back from signing in', async () => {
    const { page, save, type } = await setup();
    save.mockImplementation(() => throwError(() => new ApiError(401, 'unauthenticated')));
    await type('stretch');
    expect(await page.leave()).toBe(true);
  });

  const loose = { id: 'n1', text: 'Water the plants.', swell_id: null } as Note;

  it('keeps a saved note when a swell is picked before it has loaded', async () => {
    const answer = new Subject<{ note: Note | null }>();
    const { page, save, el, pick, f } = await setup({ swell: null, load: () => answer });
    await pick('bored');
    const leaving = page.leave();
    expect(save).not.toHaveBeenCalled(); // nothing is known about the text yet
    answer.next({ note: loose });
    answer.complete();
    expect(await leaving).toBe(true);
    await f.whenStable();
    expect(el.querySelector('textarea')!.value).toBe('Water the plants.');
    expect(save).toHaveBeenCalledExactlyOnceWith('sid1', {
      text: 'Water the plants.',
      swell_id: 'bored',
    });
  });

  it('fills the text of a note that loads after a swell was picked', async () => {
    const answer = new Subject<{ note: Note | null }>();
    const { page, save, el, pick, f } = await setup({ swell: null, load: () => answer });
    await pick('bored');
    answer.next({ note: loose });
    answer.complete();
    await settle();
    await f.whenStable();
    expect(el.querySelector('textarea')!.value).toBe('Water the plants.');
    expect(el.querySelector('select')!.value).toBe('bored');
    await page.leave();
    expect(save).not.toHaveBeenCalledWith('sid1', expect.objectContaining({ text: null }));
  });

  it('never deletes a note that was never in the field', async () => {
    const answer = new Subject<{ note: Note | null }>();
    const { page, save, type } = await setup({ swell: null, load: () => answer });
    await type('a');
    await type('');
    answer.next({ note: loose });
    answer.complete();
    await page.leave();
    expect(save).not.toHaveBeenCalled();
  });

  it('shows each wave its own note when the page is reused for another one', async () => {
    const texts: Record<string, string> = { sid1: 'Note of one.', sid2: 'Note of two.' };
    const { page, save, el, type, session, f } = await setup({
      load: (sid) => of({ note: { text: texts[sid]!, swell_id: 'bored' } as Note }),
    });
    await type('Edited on one.');
    session.set({ id: 'sid2', swell_id: 'bored' } as Session);
    await settle();
    await f.whenStable();
    expect(el.querySelector('textarea')!.value).toBe('Note of two.');
    // What was typed stays with its own wave.
    expect(save).toHaveBeenCalledExactlyOnceWith('sid1', { text: 'Edited on one.' });
    await type('Edited on two.');
    await page.leave();
    expect(save).toHaveBeenLastCalledWith('sid2', { text: 'Edited on two.' });
  });
});
