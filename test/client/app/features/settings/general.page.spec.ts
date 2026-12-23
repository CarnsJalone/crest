import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { settle } from '../../../testing';
import { GeneralPage } from '../../../../../src/client/src/app/features/settings/general.page';

const crest = (origin: 'file' | 'app', over: object = {}) => ({
  kind: 'crest',
  id: 'crest',
  origin,
  position: 0,
  data: {
    profile: { name: 'Sam', timezone: 'UTC' },
    greetings: ['Hi.'],
    check_back_minutes: 20,
    break_minutes: 4,
    ...over,
  },
});
const overview = (origin: 'file' | 'app', writable = true, mode?: 'files' | 'app') => ({
  mode: mode ?? (origin === 'file' ? 'files' : 'app'),
  writable,
  config_dir: '',
  using_examples: false,
  items: { crest: crest(origin), swells: [], breaks: [], principles: [] },
  issues: [],
  break_types: [],
});

async function setup(origin: 'file' | 'app', writable = true, mode?: 'files' | 'app') {
  TestBed.configureTestingModule({
    providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
  });
  const http = TestBed.inject(HttpTestingController);
  const f = TestBed.createComponent(GeneralPage);
  await settle();
  http.expectOne('/api/v1/shape').flush(overview(origin, writable, mode));
  await settle();
  await f.whenStable();
  return { f, http };
}
const inputs = (f: { nativeElement: HTMLElement }): HTMLInputElement[] =>
  Array.from(f.nativeElement.querySelectorAll('input'));

describe('Settings › General', () => {
  it('shows the saved numbers and saves them, keeping the rest of crest.yaml', async () => {
    const { f, http } = await setup('app');
    const [breakMin, checkBack] = inputs(f);
    expect(breakMin!.value).toBe('4');
    expect(checkBack!.value).toBe('20');

    breakMin!.value = '7';
    breakMin!.dispatchEvent(new Event('input'));
    await f.whenStable();
    (f.nativeElement.querySelector('button[type=submit]') as HTMLButtonElement).click();
    const req = http.expectOne('/api/v1/shape/crest/crest');
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({
      profile: { name: 'Sam', timezone: 'UTC' },
      greetings: ['Hi.'],
      check_back_minutes: 20,
      break_minutes: 7,
    });
    req.flush({});
    await settle();
    await settle();
    http.expectOne('/api/v1/shape').flush(overview('app'));
  });

  it('is locked, with the files banner, when crest.yaml comes from files', async () => {
    const { f } = await setup('file');
    expect(inputs(f).every((i) => i.matches(':disabled'))).toBe(true);
    expect(f.nativeElement.textContent).toContain('From your config files');
    expect(f.nativeElement.querySelector('button[type=submit]')).toBeNull();
  });

  it('is editable in files mode when the app owns crest.yaml (the dir has none)', async () => {
    const { f } = await setup('app', true, 'files');
    expect(inputs(f).some((i) => i.matches(':disabled'))).toBe(false);
    expect(f.nativeElement.querySelector('button[type=submit]')).not.toBeNull();
  });

  it('says so when saving is turned off', async () => {
    const { f } = await setup('app', false);
    expect(f.nativeElement.textContent).toContain('Saving is turned off');
    expect(inputs(f).every((i) => i.matches(':disabled'))).toBe(true);
  });
});
