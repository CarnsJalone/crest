import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { settle } from '../../../testing';
import { ShapePage } from '../../../../../src/client/src/app/features/shape/shape.page';
import { ShapeStore } from '../../../../../src/client/src/app/features/shape/shape.store';

const item = (kind: string, id: string, origin: string, extra: object = {}) => ({
  kind,
  id,
  origin,
  position: 0,
  data: { id, name: `Name of ${id}` },
  ...extra,
});
const overview = (mode: 'files' | 'app') => ({
  mode,
  writable: true,
  config_dir: '/x',
  using_examples: false,
  issues: [],
  break_types: [],
  items: {
    crest: item('crest', 'crest', 'app'),
    swells: [
      item('swell', 'ok', 'app', { links: ['break:a', 'break:b'] }),
      item('swell', 'broken', 'app', { status: 'set_aside', links: [] }),
    ],
    breaks: [],
    principles: [],
  },
});
const exportBody = (scope: 'all' | 'app', files: number) => ({
  status: 'success',
  mode: 'files',
  scope,
  files: Array.from({ length: files }, (_, i) => ({ path: `f${i}.yaml`, yaml: '' })),
  zip_url: '/zip',
  directions: ['Unzip it.'],
});

async function setup(mode: 'files' | 'app' = 'files') {
  sessionStorage.clear();
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.setAttribute('open', '');
  }; // jsdom has no modal dialogs
  TestBed.configureTestingModule({
    providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([]), ShapeStore],
  });
  const http = TestBed.inject(HttpTestingController);
  const f = TestBed.createComponent(ShapePage);
  await settle();
  http.expectOne('/api/v1/shape').flush(overview(mode));
  await settle();
  f.detectChanges();
  return { f, http, el: f.nativeElement as HTMLElement };
}
const text = (el: HTMLElement) => el.textContent ?? '';

describe('Shape page', () => {
  it('says what is locked and what you can still add, in files mode', async () => {
    const { el } = await setup();
    expect(text(el)).toContain(
      'You can still add your own here and link them to any swell or break',
    );
  });

  it('counts a swell’s effective breaks and flags one that needs a fix', async () => {
    const { el } = await setup();
    expect(text(el)).toContain('2 breaks');
    expect(text(el)).toContain('Needs a fix');
  });

  it('brings everything ashore by default, and only what you made when asked', async () => {
    const { f, http, el } = await setup();
    (
      Array.from(el.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Bring it ashore'),
      ) as HTMLButtonElement
    ).click();
    await settle();
    http
      .expectOne((r) => r.url === '/api/v1/shape/export' && !r.params.has('scope'))
      .flush(exportBody('all', 5));
    await settle();
    f.detectChanges();
    expect(text(el)).toContain('Your whole config');
    const only = Array.from(el.querySelectorAll('input[type=radio]')).find((i) =>
      i.parentElement?.textContent?.includes('Only what I made here'),
    ) as HTMLInputElement;
    only.checked = true;
    only.dispatchEvent(new Event('change'));
    f.detectChanges();
    await settle();
    http
      .expectOne((r) => r.url === '/api/v1/shape/export' && r.params.get('scope') === 'app')
      .flush(exportBody('app', 1));
    await settle();
    f.detectChanges();
    expect(text(el)).toContain('What you made here');
    expect(text(el)).toContain('1 file in one zip');
  });

  it('offers one option in app mode', async () => {
    const { el } = await setup('app');
    expect(el.querySelectorAll('input[type=radio]').length).toBe(0);
  });

  it('opens the add sheet for breaks and principles, and keeps a plain link for swells', async () => {
    const { el } = await setup();
    const links = Array.from(el.querySelectorAll('a')).map((a) => a.textContent?.trim());
    expect(links).toContain('Add a swell');
    expect(links).not.toContain('Add a break');
    const add = Array.from(el.querySelectorAll('section button')).find(
      (b) => b.textContent?.trim() === 'Add a break',
    ) as HTMLButtonElement;
    add.click();
    const sheet = el.querySelector('crest-add-link-sheet dialog') as HTMLDialogElement;
    expect(sheet.hasAttribute('open')).toBe(true);
    expect(text(sheet)).toContain('Pick one you have');
    expect(text(sheet)).toContain('Make a new one');
    expect(
      Array.from(el.querySelectorAll('section button')).some(
        (b) => b.textContent?.trim() === 'Add a principle',
      ),
    ).toBe(true);
  });
});
