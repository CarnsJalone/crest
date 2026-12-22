import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { settle } from '../../../testing';
import { ItemFormPage } from './item-form.page';
import { ShapeStore } from './shape.store';

type Origin = 'file' | 'app' | 'builtin';
const item = (kind: string, id: string, origin: Origin, extra: object = {}, data: object = {}) => ({
  kind,
  id,
  origin,
  position: 0,
  data: { id, name: `Name of ${id}`, ...data },
  ...extra,
});

const overview = (over: { swells?: object[]; issues?: object[]; writable?: boolean } = {}) => ({
  mode: 'files',
  writable: over.writable ?? true,
  config_dir: '/x',
  using_examples: false,
  issues: over.issues ?? [],
  break_types: [],
  items: {
    crest: item('crest', 'crest', 'file', {}, { break_minutes: 3 }),
    swells: over.swells ?? [
      item(
        'swell',
        'bored',
        'file',
        { links: ['break:walk', 'break:porch'], joined: ['break:porch'] },
        { breaks: [{ id: 'walk' }] },
      ),
      item('swell', 'mine', 'app', { links: ['break:walk'] }, { breaks: [{ id: 'walk' }] }),
    ],
    breaks: [
      item('break', 'walk', 'file', { links: [], joined: [] }),
      item('break', 'porch', 'app', { links: [], joined: [] }, { swells: [{ id: 'bored' }] }),
    ],
    principles: [],
  },
});

async function setup(kind: string, id: string | undefined, ov = overview(), query: object = {}) {
  sessionStorage.clear();
  TestBed.configureTestingModule({
    providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([]), ShapeStore],
  });
  const http = TestBed.inject(HttpTestingController);
  const f = TestBed.createComponent(ItemFormPage);
  f.componentRef.setInput('kind', kind);
  if (id) f.componentRef.setInput('id', id);
  for (const [k, v] of Object.entries(query)) f.componentRef.setInput(k, v);
  await settle();
  http.expectOne('/api/v1/shape').flush(ov);
  await settle();
  f.detectChanges();
  await settle();
  f.detectChanges();
  return { f, http, el: f.nativeElement as HTMLElement };
}
const text = (el: HTMLElement) => el.textContent ?? '';

describe('Shape item form: links from either end', () => {
  it('on a locked swell shows its links, says which you added, and offers to add a break', async () => {
    const { el } = await setup('swell', 'bored');
    expect(text(el)).toContain('Breaks on this swell');
    expect(text(el)).toContain('Name of porch');
    expect(text(el)).toContain('added by you');
    const add = Array.from(el.querySelectorAll('a')).find((a) =>
      a.textContent?.includes('Add a break to this swell'),
    );
    expect(add).toBeTruthy();
    expect(add!.getAttribute('href')).toBe('/settings/shape/break/new?swell=bored');
  });

  it('offers no add button when saving is off', async () => {
    const { el } = await setup('swell', 'bored', overview({ writable: false }));
    expect(text(el)).toContain('Breaks on this swell');
    expect(text(el)).not.toContain('Add a break to this swell');
  });

  it('on a locked break offers to add a principle', async () => {
    const { el } = await setup('break', 'walk');
    const add = Array.from(el.querySelectorAll('a')).find((a) =>
      a.textContent?.includes('Add a principle to this break'),
    );
    expect(add!.getAttribute('href')).toBe('/settings/shape/principle/new?break=walk');
  });

  it('on a swell you made lists only the breaks that joined it, under "Also here"', async () => {
    const swells = [
      item('swell', 'mine', 'app', {
        links: ['break:walk', 'break:porch'],
        joined: ['break:porch'],
      }),
    ];
    const { el } = await setup('swell', 'mine', overview({ swells }));
    expect(text(el)).toContain('Also here');
    expect(text(el)).toContain('Name of porch');
    expect(text(el)).not.toContain('added by you');
  });

  it('a new break opened from a swell starts out joined to it, and the picker saves `swells`', async () => {
    const { f, http, el } = await setup('break', undefined, overview(), { swell: 'bored' });
    expect(text(el)).toContain('Swells it helps with');
    expect(text(el)).toContain('this break joins it');
    expect(text(el)).toContain('Name of bored'); // already chosen in the picker

    (
      f.componentInstance as unknown as { draft: { update: (fn: (d: object) => object) => void } }
    ).draft.update((d) => ({ ...d, id: 'x', name: 'X' }));
    f.detectChanges();
    sessionStorage.setItem('crest-shape-confirmed', '1');
    (f.componentInstance as unknown as { store: ShapeStore }).store.confirm();
    f.detectChanges();
    const save = Array.from(el.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Save'),
    )!;
    save.click();
    await settle();
    const req = http.expectOne('/api/v1/shape/break');
    expect(req.request.body).toMatchObject({ id: 'x', swells: [{ id: 'bored' }] });
  });

  it('a new principle opened from a break starts out joined to it', async () => {
    const { el } = await setup('principle', undefined, overview(), { break: 'walk' });
    expect(text(el)).toContain('Breaks it shows with');
    expect(text(el)).toContain('Name of walk');
  });

  it('a set-aside item says it needs a fix, and why', async () => {
    const swells = [
      item(
        'swell',
        'mine',
        'app',
        { status: 'set_aside', links: [] },
        { breaks: [{ id: 'gone' }] },
      ),
    ];
    const issues = [
      { item: 'swell:mine', field: '', message: 'needs at least one break', severity: 'error' },
    ];
    const { el } = await setup('swell', 'mine', overview({ swells, issues }));
    expect(text(el)).toContain('Needs a fix');
    expect(text(el)).toContain('needs at least one break');
  });
});
