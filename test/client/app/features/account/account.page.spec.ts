import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { settle } from '../../../testing';
import type { Me } from '../../../../../src/client/src/app/core/api/models';
import { AuthStore } from '../../../../../src/client/src/app/core/auth/auth.store';
import { errorInterceptor } from '../../../../../src/client/src/app/core/http/error.interceptor';
import { AccountPage } from '../../../../../src/client/src/app/features/account/account.page';

const ME: Me = {
  id: 'u1',
  username: 'sam',
  display_name: 'Sam',
  role: 'member',
  timezone: 'UTC',
  has_password: true,
  identities: [
    { id: 'i1', provider_id: 'sso', provider_name: 'Authelia', email: 'sam@example.org' },
  ],
} as Me;
const DEVICES = [
  {
    id: 'd1',
    label: 'Firefox on Linux',
    method: 'password',
    created_at: '2026-12-01T00:00:00Z',
    last_seen_at: '2026-12-20T10:00:00Z',
    current: true,
  },
  {
    id: 'd2',
    label: 'Safari on iPhone',
    method: 'password',
    created_at: '2026-12-01T00:00:00Z',
    last_seen_at: '2026-12-19T10:00:00Z',
    current: false,
  },
];
const STATUS = {
  setup_required: false,
  local_login: true,
  providers: [
    { id: 'sso', name: 'Authelia', button_label: 'x' },
    { id: 'kc', name: 'Keycloak', button_label: 'y' },
  ],
};

async function setup(me: Me = ME, url = '/settings/account') {
  window.history.replaceState({}, '', url);
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.setAttribute('open', '');
  }; // jsdom has no modal dialogs
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.removeAttribute('open');
  };
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(withInterceptors([errorInterceptor])),
      provideHttpClientTesting(),
      provideRouter([]),
    ],
  });
  TestBed.inject(AuthStore).set(me);
  const http = TestBed.inject(HttpTestingController);
  const f = TestBed.createComponent(AccountPage);
  await settle();
  http.expectOne('/api/v1/auth/me/sessions').flush(DEVICES);
  http.expectOne('/api/v1/auth/status').flush(STATUS);
  await settle();
  await f.whenStable();
  return { f, http, el: f.nativeElement as HTMLElement };
}
const buttons = (el: HTMLElement, text: string): HTMLElement[] =>
  Array.from(el.querySelectorAll<HTMLElement>('button, a')).filter((b) =>
    b.textContent?.includes(text),
  );

describe('AccountPage', () => {
  afterEach(() => window.history.replaceState({}, '', '/'));

  it('shows who you are and saves a changed name and time zone', async () => {
    const { f, http, el } = await setup();
    const [name, tz] = Array.from(el.querySelectorAll<HTMLInputElement>('form input'));
    expect(name!.value).toBe('Sam');
    const save = buttons(el, 'Save')[0] as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    name!.value = 'Sammy';
    name!.dispatchEvent(new Event('input'));
    tz!.value = 'America/New_York';
    tz!.dispatchEvent(new Event('input'));
    await f.whenStable();
    save.click();
    const req = http.expectOne('/api/v1/auth/me');
    expect(req.request.method).toBe('PATCH');
    expect(req.request.body).toEqual({ display_name: 'Sammy', timezone: 'America/New_York' });
    req.flush({ ...ME, display_name: 'Sammy', timezone: 'America/New_York' });
    await settle();
    expect(TestBed.inject(AuthStore).me()?.display_name).toBe('Sammy');
  });

  it('Undo puts the name and time zone back to the saved ones', async () => {
    const { f, el } = await setup();
    const [name] = Array.from(el.querySelectorAll<HTMLInputElement>('form input'));
    expect(buttons(el, 'Undo')).toHaveLength(0);
    name!.value = 'Sammy';
    name!.dispatchEvent(new Event('input'));
    await f.whenStable();
    buttons(el, 'Undo')[0]!.click();
    await f.whenStable();
    expect(name!.value).toBe('Sam');
    expect(el.textContent).toContain('Nothing to save');
  });

  it('lists devices, marks this one, and can sign another out', async () => {
    const { f, http, el } = await setup();
    expect(el.textContent).toContain('This device');
    expect(el.textContent).toContain('Safari on iPhone');
    el.querySelector<HTMLButtonElement>('[aria-label="Sign out Safari on iPhone"]')!.click();
    http
      .expectOne('/api/v1/auth/me/sessions/d2')
      .flush(null, { status: 204, statusText: 'No Content' });
    await settle();
    await f.whenStable();
    expect(el.textContent).not.toContain('Safari on iPhone');
  });

  it('offers only providers not yet connected, and links through the API', async () => {
    const { el } = await setup();
    const connect = buttons(el, 'Connect').filter((b) => b.tagName === 'A');
    expect(connect).toHaveLength(1);
    expect(connect[0]!.getAttribute('aria-label')).toBe('Connect Keycloak');
    expect(connect[0]!.getAttribute('href')).toBe(
      '/api/v1/auth/oidc/kc/link?next=%2Fsettings%2Faccount',
    );
  });

  it('disconnects a sign-in and says plainly when it is the only way in', async () => {
    const { f, http, el } = await setup();
    buttons(el, 'Disconnect')[0]!.click();
    http
      .expectOne('/api/v1/auth/me/identities/i1')
      .flush({ code: 'invalid' }, { status: 422, statusText: 'x' });
    await settle();
    await f.whenStable();
    expect(el.querySelector('[role=alert]')).not.toBeNull();
    expect(el.textContent).not.toContain('Disconnected.');
  });

  it('changes the password with the current one, in a sheet', async () => {
    const { f, http, el } = await setup();
    buttons(el, 'Change password')[0]!.click();
    const inputs = Array.from(el.querySelectorAll<HTMLInputElement>('dialog input'));
    expect(inputs.map((i) => i.getAttribute('autocomplete'))).toEqual([
      'current-password',
      'new-password',
    ]);
    inputs[0]!.value = 'old one here';
    inputs[0]!.dispatchEvent(new Event('input'));
    inputs[1]!.value = 'brand new one';
    inputs[1]!.dispatchEvent(new Event('input'));
    await f.whenStable();
    el.querySelector<HTMLButtonElement>('dialog button[type=submit]')!.click();
    const req = http.expectOne('/api/v1/auth/me/password');
    expect(req.request.body).toEqual({ current: 'old one here', new: 'brand new one' });
    req.flush(null, { status: 204, statusText: 'No Content' });
    await settle();
    http.expectOne('/api/v1/auth/me').flush(ME);
    await settle();
    http.expectOne('/api/v1/auth/me/sessions').flush([DEVICES[0]]);
    await settle();
    await f.whenStable();
    expect(el.textContent).toContain('Password saved');
  });

  it('a wrong current password says so inside the sheet', async () => {
    const { f, http, el } = await setup();
    buttons(el, 'Change password')[0]!.click();
    const inputs = Array.from(el.querySelectorAll<HTMLInputElement>('dialog input'));
    inputs[0]!.value = 'nope nope';
    inputs[0]!.dispatchEvent(new Event('input'));
    inputs[1]!.value = 'brand new one';
    inputs[1]!.dispatchEvent(new Event('input'));
    await f.whenStable();
    el.querySelector<HTMLButtonElement>('dialog button[type=submit]')!.click();
    http
      .expectOne('/api/v1/auth/me/password')
      .flush({ code: 'bad_credentials' }, { status: 401, statusText: 'x' });
    await settle();
    await f.whenStable();
    expect(el.querySelector('dialog [role=alert]')!.textContent).toContain(
      "isn't your current password",
    );
  });

  it('an account without a password gets "Set a password" and no current-password field', async () => {
    const { el } = await setup({ ...ME, has_password: false });
    expect(buttons(el, 'Set a password')).toHaveLength(1);
    expect(el.querySelectorAll('dialog input')).toHaveLength(1);
  });

  it('tells you after connecting a provider, or when it was refused', async () => {
    const a = await setup(ME, '/settings/account?connected=kc');
    expect(a.el.textContent).toContain('Connected.');
    TestBed.resetTestingModule();
    const b = await setup(ME, '/settings/account?error=not_allowed');
    expect(b.el.querySelector('[role=alert]')!.textContent).toContain("isn't allowed");
  });

  const SETTINGS = '/api/v1/reports/settings';
  const counter = (el: HTMLElement) => el.querySelector<HTMLButtonElement>('[role=switch]')!;

  it('turns the days-since-a-slip count on, once the server says so', async () => {
    const { f, http, el } = await setup();
    http.expectOne(SETTINGS).flush({ show_days_since_slip: false, first_break_id: null });
    await f.whenStable();
    expect(el.textContent).toContain('Days since my last slip');
    counter(el).click();
    await f.whenStable();
    expect(counter(el).getAttribute('aria-checked')).toBe('false');
    const req = http.expectOne(SETTINGS);
    expect(req.request.body).toEqual({ show_days_since_slip: true });
    req.flush({ show_days_since_slip: true, first_break_id: null });
    await settle();
    await f.whenStable();
    expect(counter(el).getAttribute('aria-checked')).toBe('true');
  });

  it('keeps the switch where it was and says so when saving fails', async () => {
    const { f, http, el } = await setup();
    http.expectOne(SETTINGS).flush({ show_days_since_slip: false, first_break_id: null });
    await f.whenStable();
    counter(el).click();
    http.expectOne(SETTINGS).flush({}, { status: 500, statusText: 'x' });
    await settle();
    http.expectOne(SETTINGS).flush({ show_days_since_slip: false, first_break_id: null });
    await settle();
    await f.whenStable();
    expect(counter(el).getAttribute('aria-checked')).toBe('false');
    // Said in the Reports section, beside the switch, not up at the top of the page.
    const section = counter(el).closest('crest-section')!;
    expect(section.textContent).toContain('Days since my last slip');
    expect(section.querySelector('[role=alert]')!.textContent).toContain("Couldn't save that");
    expect(el.querySelectorAll('[role=alert]')).toHaveLength(1);
  });
});
