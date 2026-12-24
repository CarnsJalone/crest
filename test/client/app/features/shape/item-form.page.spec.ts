import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { settle } from '../../../testing';
import { ItemFormPage } from '../../../../../src/client/src/app/features/shape/item-form.page';
import { ShapeStore } from '../../../../../src/client/src/app/features/shape/shape.store';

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

async function setup(
  kind: string,
  id: string | undefined,
  ov = overview(),
  query: object = {},
  confirmed = false,
) {
  sessionStorage.clear();
  if (confirmed) sessionStorage.setItem('crest-shape-confirmed', '1');
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.setAttribute('open', '');
  }; // jsdom has no modal dialogs
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.removeAttribute('open');
  };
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
    expect(text(el)).toContain('Its breaks');
    expect(text(el)).toContain('Name of porch');
    expect(text(el)).toContain('Added by you');
    const add = Array.from(el.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Add a break to this swell'),
    );
    expect(add).toBeTruthy();
    add!.click();
    const sheet = el.querySelector('crest-add-link-sheet dialog') as HTMLDialogElement;
    expect(sheet.hasAttribute('open')).toBe(true);
    expect(text(sheet)).toContain('Pick one you have');
    expect(text(sheet)).toContain('Your config files stay as they are');
  });

  it('offers no add button when saving is off', async () => {
    const { el } = await setup('swell', 'bored', overview({ writable: false }));
    expect(text(el)).toContain('Its breaks');
    expect(text(el)).not.toContain('Add a break to this swell');
  });

  it('on a locked break offers to add a principle', async () => {
    const { el } = await setup('break', 'walk');
    const add = Array.from(el.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Add a principle to this break'),
    );
    expect(add).toBeTruthy();
    add!.click();
    expect(text(el.querySelector('crest-add-link-sheet dialog')!)).toContain('Add a principle');
  });

  it('on a locked swell only links the app can remove get a Remove button', async () => {
    const swells = [
      item(
        'swell',
        'bored',
        'file',
        {
          links: ['break:walk', 'break:porch'],
          joined: ['break:porch'],
          removable: ['break:porch'],
        },
        { breaks: [{ id: 'walk' }] },
      ),
    ];
    const { http, el } = await setup('swell', 'bored', overview({ swells }), {}, true);
    const remove = (name: string) =>
      el.querySelector(`[aria-label="Remove ${name} from Name of bored"]`);
    expect(remove('Name of walk')).toBeNull(); // written in a file
    const porch = remove('Name of porch')!;
    expect(porch).toBeTruthy();
    (porch.closest('button') as HTMLButtonElement).click();
    await settle();
    const req = http.expectOne((r) => r.method === 'DELETE' && r.url === '/api/v1/shape/links');
    expect(req.request.params.get('from')).toBe('swell:bored');
    expect(req.request.params.get('to')).toBe('break:porch');
    req.flush(null, { status: 204, statusText: 'No Content' });
  });

  it('asks "Save to this app?" once before a Remove in files mode', async () => {
    const swells = [
      item('swell', 'bored', 'file', { links: ['break:porch'], removable: ['break:porch'] }),
    ];
    const { http, el } = await setup('swell', 'bored', overview({ swells }));
    (
      el
        .querySelector('[aria-label="Remove Name of porch from Name of bored"]')!
        .closest('button') as HTMLButtonElement
    ).click();
    await settle();
    http.expectNone((r) => r.method === 'DELETE');
    const yes = Array.from(el.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Save it'),
    )!;
    yes.click();
    await settle();
    http
      .expectOne((r) => r.method === 'DELETE' && r.url === '/api/v1/shape/links')
      .flush(null, {
        status: 204,
        statusText: 'No Content',
      });
  });

  it('on a swell you made, "Add a break" opens the sheet and a pick is added to the unsaved list', async () => {
    const { f, http, el } = await setup('swell', 'mine');
    expect(el.querySelector('select')).toBeNull(); // the add row is a button, not a list
    const open = Array.from(el.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Add a break',
    );
    expect(open).toBeTruthy();
    open!.click();
    const sheet = el.querySelector('crest-add-link-sheet dialog') as HTMLDialogElement;
    expect(sheet.hasAttribute('open')).toBe(true);
    const walk = Array.from(sheet.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Name of walk'),
    ) as HTMLButtonElement;
    expect(walk.disabled).toBe(true); // already on the swell
    expect(walk.textContent).toContain('Already here');
    const porch = Array.from(sheet.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Name of porch'),
    ) as HTMLButtonElement;
    porch.click();
    f.detectChanges();
    await settle();
    http.expectNone((r) => r.method !== 'GET'); // nothing is saved until Save
    expect(Array.from(el.querySelectorAll('ol li')).map((li) => li.textContent)).toEqual(
      expect.arrayContaining([expect.stringContaining('Name of porch')]),
    );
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
    expect(text(el)).not.toContain('Added by you');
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
    expect(text(el)).toContain('Where it shows');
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

  it('following a link to another item fills the form again', async () => {
    const { f, el } = await setup('swell', 'mine');
    const name = () => el.querySelector<HTMLInputElement>('input')!.value;
    expect(name()).toBe('Name of mine');
    f.componentRef.setInput('id', 'bored');
    await settle();
    f.detectChanges();
    expect(name()).toBe('Name of bored');
  });

  it('Save waits for a change, and Undo puts the item back', async () => {
    const { f, el } = await setup('swell', 'mine');
    const button = (label: string) =>
      Array.from(el.querySelectorAll('button')).find((b) => b.textContent?.trim() === label);
    expect(button('Save')!.disabled).toBe(true);
    const name = el.querySelector<HTMLInputElement>('input')!;
    name.value = 'Renamed';
    name.dispatchEvent(new Event('input'));
    f.detectChanges();
    expect(button('Save')!.disabled).toBe(false);
    button('Undo')!.click();
    f.detectChanges();
    expect(name.value).toBe('Name of mine');
    expect(button('Save')!.disabled).toBe(true);
  });
});
