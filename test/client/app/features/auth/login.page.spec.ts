import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { settle } from '../../../testing';
import { AuthStore } from '../../../../../src/client/src/app/core/auth/auth.store';
import { errorInterceptor } from '../../../../../src/client/src/app/core/http/error.interceptor';
import { LoginPage } from '../../../../../src/client/src/app/features/auth/login.page';

const STATUS = {
  setup_required: false,
  local_login: true,
  providers: [{ id: 'sso', name: 'Authelia', button_label: 'Sign in with Authelia' }],
};

async function setup(status: object | null = STATUS, url = '/login') {
  window.history.replaceState({}, '', url);
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(withInterceptors([errorInterceptor])),
      provideHttpClientTesting(),
      provideRouter([{ path: '**', children: [] }]),
    ],
  });
  TestBed.inject(AuthStore).status.set(status as never);
  const f = TestBed.createComponent(LoginPage);
  await f.whenStable();
  return { f, http: TestBed.inject(HttpTestingController), el: f.nativeElement as HTMLElement };
}

function type(el: HTMLElement, selector: string, value: string): void {
  const input = el.querySelector<HTMLInputElement>(selector)!;
  input.value = value;
  input.dispatchEvent(new Event('input'));
}

describe('LoginPage', () => {
  afterEach(() => window.history.replaceState({}, '', '/'));

  it('has a username and a password a password manager can fill, and a button per provider', async () => {
    const { el } = await setup();
    expect(el.querySelector('input[autocomplete=username]')).not.toBeNull();
    expect(el.querySelector('input[autocomplete=current-password]')).not.toBeNull();
    const link = el.querySelector<HTMLAnchorElement>('a[href^="/api/v1/auth/oidc/sso/start"]')!;
    expect(link.textContent).toContain('Sign in with Authelia');
  });

  it('keeps the page you wanted on the provider button, and drops an unsafe one', async () => {
    const a = await setup(STATUS, '/login?next=%2Freports');
    expect(a.el.querySelector('a[href*="/start"]')!.getAttribute('href')).toBe(
      '/api/v1/auth/oidc/sso/start?next=%2Freports',
    );
    TestBed.resetTestingModule();
    const b = await setup(STATUS, '/login?next=%2F%2Fevil.example');
    expect(b.el.querySelector('a[href*="/start"]')!.getAttribute('href')).toBe(
      '/api/v1/auth/oidc/sso/start',
    );
  });

  it('signs in and goes where you were headed', async () => {
    const { f, http, el } = await setup(STATUS, '/login?next=%2Freports');
    const router = TestBed.inject(Router);
    type(el, 'input[autocomplete=username]', ' sam ');
    type(el, 'input[autocomplete=current-password]', 'tide pool');
    await f.whenStable();
    el.querySelector<HTMLButtonElement>('button[type=submit]')!.click();
    const req = http.expectOne('/api/v1/auth/login');
    expect(req.request.body).toEqual({ username: 'sam', password: 'tide pool' });
    req.flush({
      id: 'u',
      username: 'sam',
      display_name: 'Sam',
      role: 'member',
      timezone: 'UTC',
      has_password: true,
      identities: [],
    });
    await settle();
    await settle();
    expect(TestBed.inject(AuthStore).signedIn()).toBe(true);
    expect(router.url).toBe('/reports');
  });

  it('says the sign-in did not match, in plain words, and clears the password', async () => {
    const { f, http, el } = await setup();
    type(el, 'input[autocomplete=username]', 'sam');
    type(el, 'input[autocomplete=current-password]', 'wrong');
    await f.whenStable();
    el.querySelector<HTMLButtonElement>('button[type=submit]')!.click();
    http
      .expectOne('/api/v1/auth/login')
      .flush(
        { code: 'bad_credentials', detail: 'no such user' },
        { status: 401, statusText: 'Unauthorized' },
      );
    await settle();
    await f.whenStable();
    expect(el.querySelector('[role=alert]')!.textContent).toContain("don't match");
    expect(el.textContent).not.toContain('no such user');
    expect(el.querySelector<HTMLInputElement>('input[autocomplete=current-password]')!.value).toBe(
      '',
    );
  });

  it('says how long to wait after too many tries', async () => {
    const { f, http, el } = await setup();
    type(el, 'input[autocomplete=username]', 'sam');
    type(el, 'input[autocomplete=current-password]', 'x');
    await f.whenStable();
    el.querySelector<HTMLButtonElement>('button[type=submit]')!.click();
    http
      .expectOne('/api/v1/auth/login')
      .flush(
        { code: 'too_many_attempts', retry_after: 900 },
        { status: 429, statusText: 'Too Many' },
      );
    await settle();
    await f.whenStable();
    expect(el.querySelector('[role=alert]')!.textContent).toContain('15 minutes');
  });

  it('explains a provider that sent you back refused', async () => {
    const { el } = await setup(STATUS, '/login?error=not_allowed');
    expect(el.querySelector('[role=alert]')!.textContent).toContain("isn't allowed");
  });

  it('shows only the provider buttons when passwords are off', async () => {
    const { el } = await setup({ ...STATUS, local_login: false });
    expect(el.querySelector('input')).toBeNull();
    expect(el.querySelector('a[href*="/start"]')).not.toBeNull();
  });

  it('points to the way back in when nothing is switched on', async () => {
    const { el } = await setup({ setup_required: false, local_login: false, providers: [] });
    expect(el.querySelector('[role=alert]')!.textContent).toContain('crest auth local-login on');
  });

  it('does not submit an empty form', async () => {
    const { el } = await setup();
    expect(el.querySelector<HTMLButtonElement>('button[type=submit]')!.disabled).toBe(true);
  });

  it('goes to /setup on a brand-new install', async () => {
    const { f } = await setup({ ...STATUS, setup_required: true });
    await settle();
    expect(TestBed.inject(Router).url).toBe('/setup');
    expect(f).toBeDefined();
  });
});
