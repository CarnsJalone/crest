import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { Note } from '../../../../../src/client/src/app/core/api/models';
import { AuthStore } from '../../../../../src/client/src/app/core/auth/auth.store';
import { errorInterceptor } from '../../../../../src/client/src/app/core/http/error.interceptor';
import { NotesPage } from '../../../../../src/client/src/app/features/support/notes.page';
import { settle } from '../../../testing';

const note = (id: string, over: Partial<Note> = {}): Note => ({
  id,
  swell_id: 'bored',
  swell_name: 'Bored',
  text: `Idea ${id}`,
  source: 'ridden',
  hidden: false,
  created_at: '2020-12-22T12:00:00Z',
  ...over,
});

async function setup(notes: Note[]) {
  // jsdom has no modal dialogs.
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.open = false;
  };
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(withInterceptors([errorInterceptor])),
      provideHttpClientTesting(),
      provideRouter([]),
      { provide: AuthStore, useValue: { isAdmin: () => false } },
    ],
  });
  const http = TestBed.inject(HttpTestingController);
  const f = TestBed.createComponent(NotesPage);
  const el = f.nativeElement as HTMLElement;
  const done = async () => {
    await settle();
    await f.whenStable();
  };
  await settle();
  http.expectOne('/api/v1/notes').flush({ notes });
  await done();
  const button = (label: string) =>
    Array.from(el.querySelectorAll('button')).find((b) => b.textContent?.trim() === label)!;
  const sheet = () => el.querySelector('crest-note-sheet')!;
  const edit = async (i: number) => {
    el.querySelectorAll<HTMLButtonElement>('crest-note-row button')[i]!.click();
    await done();
  };
  return { el, http, done, button, sheet, edit };
}

const headings = (el: HTMLElement) =>
  Array.from(el.querySelectorAll('crest-section h2')).map((h) => h.textContent?.trim());

describe('Returning Notes page', () => {
  it('says so when there is nothing yet', async () => {
    const { el } = await setup([]);
    expect(el.textContent).toContain(
      'Nothing here yet. A note you leave after a wave shows up here.',
    );
  });

  it('has a section per swell, newest first, with no swell last', async () => {
    const { el } = await setup([
      note('a', { swell_id: null, swell_name: null }),
      note('b', { swell_id: 'late', swell_name: 'Late night' }),
      note('c'),
      note('d', { swell_id: 'late', swell_name: 'Late night', hidden: true }),
    ]);
    expect(headings(el)).toEqual(['Late night', 'Bored', 'No swell']);
    expect(el.textContent).toContain('The newest three show with this swell.');
    expect(el.textContent).toContain('Only you can see these.');
    expect(el.textContent).toContain('Kept here only.');
    expect(el.textContent).toContain('Dec 22, 2020 · hidden from waves');
  });

  it('saves the words and whether it shows, together', async () => {
    const { el, http, done, button, sheet, edit } = await setup([note('a')]);
    await edit(0);
    expect(sheet().textContent).toContain('Bored · Dec 22, 2020');
    const toggle = sheet().querySelector<HTMLButtonElement>('[role=switch]')!;
    expect(toggle.getAttribute('aria-checked')).toBe('true');
    toggle.click();
    const area = sheet().querySelector('textarea')!;
    area.value = 'Better idea';
    area.dispatchEvent(new Event('input'));
    await done();
    button('Save').click();
    const patch = http.expectOne('/api/v1/notes/a');
    expect(patch.request.body).toEqual({ text: 'Better idea', hidden: true });
    patch.flush(note('a', { text: 'Better idea', hidden: true }));
    await done();
    http.expectOne('/api/v1/notes').flush({ notes: [note('a', { text: 'Better idea' })] });
    await done();
    expect(el.querySelector('dialog')!.open).toBe(false);
    expect(el.textContent).toContain('Better idea');
  });

  it('will not save a blank note, and offers no switch without a swell', async () => {
    const { done, button, sheet, edit } = await setup([
      note('a', { swell_id: null, swell_name: null }),
    ]);
    await edit(0);
    expect(sheet().querySelector('[role=switch]')).toBeNull();
    const area = sheet().querySelector('textarea')!;
    area.value = '  ';
    area.dispatchEvent(new Event('input'));
    await done();
    expect(button('Save').disabled).toBe(true);
  });

  it('keeps the sheet open with its own words when a write fails', async () => {
    const { el, http, done, button, sheet, edit } = await setup([note('a')]);
    await edit(0);
    button('Delete').click();
    http
      .expectOne('/api/v1/notes/a')
      .flush({ detail: 'x', code: 'not_found' }, { status: 404, statusText: 'x' });
    await done();
    http.expectOne('/api/v1/notes').flush({ notes: [] });
    await done();
    expect(el.querySelector('dialog')!.open).toBe(true);
    expect(sheet().textContent).toContain('That note is already gone.');
  });

  it.each(['Save', 'Delete'])(
    'leaves another note’s sheet alone when a slow %s answers',
    async (action) => {
      for (const failed of [false, true]) {
        TestBed.resetTestingModule();
        const { el, http, done, button, sheet, edit } = await setup([note('a'), note('b')]);
        await edit(0);
        button(action).click();
        const slow = http.expectOne('/api/v1/notes/a');
        button('Cancel').click();
        await edit(1);
        if (failed) {
          slow.flush({ detail: 'x', code: 'not_found' }, { status: 404, statusText: 'x' });
        } else slow.flush(note('a'));
        await done();
        http.expectOne('/api/v1/notes').flush({ notes: [note('a'), note('b')] });
        await done();
        expect(el.querySelector('dialog')!.open).toBe(true);
        expect(sheet().querySelector('textarea')!.value).toBe('Idea b');
        expect(sheet().textContent).not.toContain('already gone');
      }
    },
  );
});
