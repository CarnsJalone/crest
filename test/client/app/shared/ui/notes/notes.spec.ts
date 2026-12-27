import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { Note } from '../../../../../../src/client/src/app/core/api/models';
import { noteDate, noteMeta } from '../../../../../../src/client/src/app/shared/note-meta';
import { NextTimeNoteComponent } from '../../../../../../src/client/src/app/shared/ui/next-time-note/next-time-note.component';
import { NoteRowComponent } from '../../../../../../src/client/src/app/shared/ui/note-row/note-row.component';
import { ReturningNotesComponent } from '../../../../../../src/client/src/app/shared/ui/returning-notes/returning-notes.component';

const note = (over: Partial<Note> = {}): Note => ({
  id: 'n1',
  swell_id: 'bored',
  swell_name: 'Bored',
  text: 'Water the plants first.',
  source: 'ridden',
  hidden: false,
  created_at: '2026-06-22T12:00:00Z',
  ...over,
});

async function make<T>(type: new () => T, inputs: Record<string, unknown>) {
  TestBed.configureTestingModule({ providers: [provideRouter([])] });
  const f = TestBed.createComponent(type);
  for (const [k, v] of Object.entries(inputs)) f.componentRef.setInput(k, v);
  await f.whenStable();
  return { f, el: f.nativeElement as HTMLElement };
}

const KNOWN = 'Only you see this. It comes back with this swell.';
const LOOSE = 'Without a swell, it is kept on your notes page only.';

describe('note dates', () => {
  const now = new Date('2026-12-27T12:00:00Z');

  it('leaves out this year and keeps any other', () => {
    expect(noteDate('2026-12-22T12:00:00Z', now)).toBe('Dec 22');
    expect(noteDate('2025-11-12T12:00:00Z', now)).toBe('Nov 12, 2025');
  });

  it('says how the note came to be, or that it is hidden', () => {
    expect(noteMeta(note())).toContain('· after riding it out');
    expect(noteMeta(note({ source: 'slip' }))).toContain('· after a slip');
    expect(noteMeta(note({ hidden: true }))).toContain('· hidden from waves');
  });
});

describe('next-time note', () => {
  it('has a long field and no picker when the swell is known', async () => {
    const { el } = await make(NextTimeNoteComponent, { hint: 'A hint.', swellKnown: true });
    expect(el.textContent).toContain('What might help next time?');
    expect(el.textContent).toContain('A hint.');
    expect(el.textContent).toContain(KNOWN);
    expect(el.querySelector('textarea')!.maxLength).toBe(2000);
    expect(el.querySelector('select')).toBeNull();
  });

  it('asks which swell, and the caption follows the answer', async () => {
    const { el, f } = await make(NextTimeNoteComponent, {
      hint: 'A hint.',
      askSwell: true,
      options: [{ id: 'bored', label: 'Bored' }],
    });
    expect(el.textContent).toContain('Which swell was it? (optional)');
    expect(el.textContent).toContain('Choose a swell');
    expect(el.textContent).toContain(LOOSE);
    const select = el.querySelector('select')!;
    select.value = 'bored';
    select.dispatchEvent(new Event('change'));
    await f.whenStable();
    expect(el.textContent).toContain(KNOWN);
    expect(f.componentInstance.swell()).toBe('bored');
  });

  it('keeps what is typed in the model', async () => {
    const { el, f } = await make(NextTimeNoteComponent, { hint: 'A hint.' });
    const area = el.querySelector('textarea')!;
    area.value = 'stretch';
    area.dispatchEvent(new Event('input'));
    expect(f.componentInstance.text()).toBe('stretch');
  });
});

describe('returning notes panel', () => {
  it('lists each note with its own Hide', async () => {
    const { el, f } = await make(ReturningNotesComponent, {
      notes: [note(), note({ id: 'n2', text: 'Stand up.' })],
    });
    const hidden: string[] = [];
    f.componentInstance.hide.subscribe((id) => hidden.push(id));
    const buttons = Array.from(el.querySelectorAll('button'));
    expect(buttons.map((b) => b.getAttribute('aria-label'))).toEqual([
      'Hide: Water the plants first.',
      'Hide: Stand up.',
    ]);
    buttons[1]!.click();
    expect(hidden).toEqual(['n2']);
    expect(el.querySelector('a')!.textContent).toContain('All notes');
  });
});

describe('note row', () => {
  it('mutes a hidden note with colour, not opacity', async () => {
    const { el } = await make(NoteRowComponent, { note: note({ hidden: true }) });
    expect(el.querySelector('p')!.classList).toContain('text-muted');
    expect(el.textContent).toContain('hidden from waves');
  });

  it('asks to edit', async () => {
    const { el, f } = await make(NoteRowComponent, { note: note() });
    let asked = 0;
    f.componentInstance.edit.subscribe(() => asked++);
    expect(el.querySelector('p')!.classList).not.toContain('text-muted');
    el.querySelector('button')!.click();
    expect(asked).toBe(1);
  });
});
