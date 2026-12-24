import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { errorInterceptor } from '../../../../../../src/client/src/app/core/http/error.interceptor';
import { settle } from '../../../../testing';
import { ShapeStore } from '../../../../../../src/client/src/app/features/shape/shape.store';
import {
  AddLinkSheetComponent,
  type AddLinkMode,
  type LinkOwner,
} from '../../../../../../src/client/src/app/features/shape/add-link/add-link-sheet.component';

const item = (kind: string, id: string, origin: string, extra: object = {}, data: object = {}) => ({
  kind,
  id,
  origin,
  position: 0,
  data: { id, name: `Name of ${id}`, ...data },
  ...extra,
});
const overview = {
  mode: 'files',
  writable: true,
  config_dir: '/x',
  using_examples: false,
  issues: [],
  break_types: [],
  items: {
    crest: item('crest', 'crest', 'file'),
    swells: [item('swell', 'bored', 'file', { links: ['break:walk'] })],
    breaks: [
      item('break', 'mine', 'app'),
      item('break', 'walk', 'file', {}, { description: 'Around the block' }),
      item('break', 'stretch', 'builtin'),
      item('break', 'broken', 'app', { status: 'set_aside' }),
    ],
    principles: [item('principle', 'calm', 'builtin')],
  },
};

interface Options {
  target?: 'break' | 'principle';
  mode?: AddLinkMode;
  owner?: LinkOwner | null;
  have?: string[];
}

async function setup(o: Options = {}) {
  sessionStorage.clear();
  sessionStorage.setItem('crest-shape-confirmed', '1');
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.removeAttribute('open');
  };
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(withInterceptors([errorInterceptor])),
      provideHttpClientTesting(),
      provideRouter([]),
      ShapeStore,
    ],
  });
  const http = TestBed.inject(HttpTestingController);
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const store = TestBed.inject(ShapeStore);
  await settle();
  refresh(http);
  await settle();
  const f = TestBed.createComponent(AddLinkSheetComponent);
  f.componentRef.setInput('target', o.target ?? 'break');
  f.componentRef.setInput('mode', o.mode ?? 'link');
  f.componentRef.setInput(
    'owner',
    o.owner === undefined ? { kind: 'swell', id: 'bored' } : o.owner,
  );
  if (o.have) f.componentRef.setInput('have', o.have);
  const picked: string[] = [];
  f.componentInstance.picked.subscribe((id) => picked.push(id));
  f.detectChanges();
  f.componentInstance.open();
  f.detectChanges();
  const el = f.nativeElement as HTMLElement;
  return { f, http, el, picked, navigate, store };
}
const buttons = (el: HTMLElement) => Array.from(el.querySelectorAll('button'));
const byText = (el: HTMLElement, t: string) =>
  buttons(el).find((b) => b.textContent?.includes(t)) as HTMLButtonElement;
/** The second half of the pick-or-make toggle. */
const makeNew = (el: HTMLElement) =>
  el.querySelector<HTMLInputElement>('input[type=radio][value=make]')!.click();
/** The store reloads the overview after a write. */
const refresh = (http: HttpTestingController) =>
  http.match('/api/v1/shape').forEach((r) => r.flush(overview));

/** A row's pieces of text, in order. */
const words = (b: Element) =>
  Array.from(b.querySelectorAll('span span'))
    .map((e) => e.textContent?.trim())
    .filter(Boolean)
    .join(' ');

describe('Add a break sheet', () => {
  it('offers what you have in groups, with taken ones marked and set-aside ones left out', async () => {
    const { el } = await setup();
    const text = el.textContent ?? '';
    expect(text).toContain('Add a break');
    // Yours first, then your files, then built in; each row says which it is
    const rows = buttons(el).filter((b) => b.textContent?.includes('Name of'));
    expect(rows.map(words)).toEqual([
      'Name of mine Yours',
      'Name of walk Around the block From your files',
      'Name of stretch Built in',
    ]);
    expect(text).not.toContain('Name of broken');
    expect(text).toContain('Around the block');
    const walk = byText(el, 'Name of walk');
    expect(walk.disabled).toBe(true);
    expect(walk.textContent).toContain('Already here');
    expect(byText(el, 'Name of stretch').disabled).toBe(false);
  });

  it('searches', async () => {
    const { f, el } = await setup();
    const search = el.querySelector('input:not([type=radio])') as HTMLInputElement;
    search.value = 'stretch';
    search.dispatchEvent(new Event('input'));
    f.detectChanges();
    expect(el.textContent).toContain('Name of stretch');
    expect(el.textContent).not.toContain('Name of mine');
  });

  it('link mode: a pick joins the two on the server, then closes', async () => {
    const { f, http, el, picked } = await setup();
    byText(el, 'Name of stretch').click();
    await settle();
    const req = http.expectOne((r) => r.method === 'POST' && r.url === '/api/v1/shape/links');
    expect(req.request.body).toEqual({ from: 'swell:bored', to: 'break:stretch' });
    req.flush(item('swell', 'bored', 'file'));
    await settle();
    refresh(http); // the store refreshes
    await settle();
    f.detectChanges();
    expect(picked).toEqual(['stretch']);
    expect(el.querySelector('dialog')!.hasAttribute('open')).toBe(false);
  });

  it('link mode: shows the API message and stays open when the join is refused', async () => {
    const { f, http, el, picked } = await setup();
    byText(el, 'Name of stretch').click();
    await settle();
    http
      .expectOne((r) => r.url === '/api/v1/shape/links')
      .flush(
        { detail: 'break stretch is already here', code: 'conflict' },
        { status: 409, statusText: 'Conflict' },
      );
    await settle();
    f.detectChanges();
    expect(el.textContent).toContain('already here');
    expect(el.querySelector('dialog')!.hasAttribute('open')).toBe(true);
    expect(picked).toEqual([]);
  });

  it('draft mode: a pick is only handed back, nothing is written', async () => {
    const { http, el, picked } = await setup({ mode: 'draft', owner: null, have: ['mine'] });
    expect(byText(el, 'Name of mine').disabled).toBe(true); // the form already lists it
    expect(byText(el, 'Name of walk').disabled).toBe(false); // `have` replaces the owner's links
    byText(el, 'Name of walk').click();
    await settle();
    expect(picked).toEqual(['walk']);
    http.expectNone((r) => r.method !== 'GET');
  });

  it('browse mode: a pick opens that item', async () => {
    const { http, el, picked, navigate } = await setup({ mode: 'browse', owner: null });
    byText(el, 'Name of stretch').click();
    await settle();
    expect(navigate).toHaveBeenCalledWith(['/settings/shape', 'break', 'stretch']);
    expect(picked).toEqual([]);
    http.expectNone((r) => r.method !== 'GET');
  });

  it('link mode: making a new one posts it already joined to the owner, with the id slugified', async () => {
    const { f, http, el, picked } = await setup();
    makeNew(el);
    f.detectChanges();
    const name = el.querySelector('input:not([type=radio])') as HTMLInputElement;
    name.value = 'Sit on the porch';
    name.dispatchEvent(new Event('input'));
    f.detectChanges();
    const id = Array.from(el.querySelectorAll('input')).find(
      (i) => (i as HTMLInputElement).value === 'sit-on-the-porch',
    );
    expect(id).toBeTruthy();
    byText(el, 'Save').click();
    await settle();
    const req = http.expectOne((r) => r.method === 'POST' && r.url === '/api/v1/shape/break');
    expect(req.request.body).toEqual({
      id: 'sit-on-the-porch',
      name: 'Sit on the porch',
      swells: [{ id: 'bored' }],
    });
    req.flush(item('break', 'sit-on-the-porch', 'app'));
    await settle();
    refresh(http);
    await settle();
    expect(picked).toEqual(['sit-on-the-porch']);
  });

  it('"More options" opens the full form with the same prefill', async () => {
    const { f, el } = await setup();
    makeNew(el);
    f.detectChanges();
    const more = Array.from(el.querySelectorAll('a')).find((a) =>
      a.textContent?.includes('More options'),
    )!;
    expect(more.getAttribute('href')).toBe('/settings/shape/break/new?swell=bored');
  });

  it('draft mode: making a new one saves it, then hands back its id', async () => {
    const { f, http, el, picked } = await setup({ mode: 'draft', owner: null });
    makeNew(el);
    f.detectChanges();
    const name = el.querySelector('input:not([type=radio])') as HTMLInputElement;
    name.value = 'Porch';
    name.dispatchEvent(new Event('input'));
    f.detectChanges();
    byText(el, 'Save').click();
    await settle();
    const req = http.expectOne((r) => r.method === 'POST' && r.url === '/api/v1/shape/break');
    expect(req.request.body).toEqual({ id: 'porch', name: 'Porch' }); // no owner to name
    req.flush(item('break', 'porch', 'app'));
    await settle();
    refresh(http);
    await settle();
    expect(picked).toEqual(['porch']);
  });

  it('browse mode: making a new one saves it and goes back to the overview with "Saved"', async () => {
    const { f, http, el, navigate } = await setup({ mode: 'browse', owner: null });
    makeNew(el);
    f.detectChanges();
    const name = el.querySelector('input:not([type=radio])') as HTMLInputElement;
    name.value = 'Porch';
    name.dispatchEvent(new Event('input'));
    f.detectChanges();
    byText(el, 'Save').click();
    await settle();
    http.expectOne((r) => r.url === '/api/v1/shape/break').flush(item('break', 'porch', 'app'));
    await settle();
    refresh(http);
    await settle();
    expect(navigate).toHaveBeenCalledWith(['/settings/shape'], { queryParams: { saved: 'Porch' } });
  });

  it('a principle on a break: the pick joins `break:` to `principle:`, scope picks the form', async () => {
    const { f, http, el } = await setup({
      target: 'principle',
      owner: { kind: 'break', id: 'walk' },
    });
    expect(el.textContent).toContain('Add a principle');
    byText(el, 'Name of calm').click();
    await settle();
    const req = http.expectOne((r) => r.url === '/api/v1/shape/links');
    expect(req.request.body).toEqual({ from: 'break:walk', to: 'principle:calm' });
    req.flush(item('break', 'walk', 'file'));
    await settle();
    refresh(http);
    await settle();
    makeNew(el);
    f.detectChanges();
    expect(el.textContent).toContain('Where it shows');
  });

  it('asks "Save to this app?" once, in files mode, before writing', async () => {
    const { http, el, store } = await setup();
    store.needsConfirm.set(true);
    byText(el, 'Name of stretch').click();
    await settle();
    http.expectNone((r) => r.method !== 'GET');
    expect(el.textContent).toContain('Save to this app');
    byText(el, 'Save it').click();
    await settle();
    http
      .expectOne((r) => r.url === '/api/v1/shape/links')
      .flush(null, { status: 409, statusText: 'x' });
    expect(store.needsConfirm()).toBe(false);
  });
});
