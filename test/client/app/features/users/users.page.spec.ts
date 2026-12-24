import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { settle } from '../../../testing';
import type { Me, User } from '../../../../../src/client/src/app/core/api/models';
import { AuthStore } from '../../../../../src/client/src/app/core/auth/auth.store';
import { errorInterceptor } from '../../../../../src/client/src/app/core/http/error.interceptor';
import { UsersPage } from '../../../../../src/client/src/app/features/users/users.page';

const user = (over: Partial<User> = {}): User =>
  ({
    id: 'u2',
    username: 'jo',
    display_name: 'Jo',
    email: null,
    role: 'member',
    timezone: 'UTC',
    disabled: false,
    has_password: true,
    sign_in_methods: ['password', 'Authelia'],
    created_at: '2026-12-01T00:00:00Z',
    last_login_at: null,
    ...over,
  }) as User;
const ADMIN = user({ id: 'u1', username: 'sam', display_name: 'Sam', role: 'admin' });

async function setup(users: User[] = [ADMIN, user()]) {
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
  TestBed.inject(AuthStore).set({ ...ADMIN, identities: [] } as unknown as Me);
  const http = TestBed.inject(HttpTestingController);
  const f = TestBed.createComponent(UsersPage);
  await settle();
  http.expectOne('/api/v1/users').flush(users);
  await settle();
  await f.whenStable();
  return { f, http, el: f.nativeElement as HTMLElement };
}
const button = (el: HTMLElement, text: string): HTMLButtonElement =>
  Array.from(el.querySelectorAll<HTMLButtonElement>('button')).find(
    (b) => b.textContent?.trim() === text,
  )!;
const row = (el: HTMLElement, name: string): HTMLButtonElement =>
  el.querySelector<HTMLButtonElement>(`ul button[aria-label="Edit ${name}"]`)!;
const fill = (input: HTMLInputElement, value: string): void => {
  input.value = value;
  input.dispatchEvent(new Event('input'));
};

describe('UsersPage', () => {
  it('lists people with their role, state and ways to sign in', async () => {
    const { el } = await setup([ADMIN, user({ disabled: true })]);
    const text = el.textContent!;
    expect(text).toContain('Sam');
    expect(text).toContain('Admin');
    expect(text).toContain('Switched off');
    expect(text).toContain('Password, Authelia');
    expect(text).toContain('Has not signed in yet');
  });

  it('adds a person without a password (they will use a provider)', async () => {
    const { f, http, el } = await setup();
    button(el, 'Add a user').click();
    const [username, name] = Array.from(
      el.querySelectorAll<HTMLInputElement>('dialog input[type=text]'),
    );
    fill(username!, ' kai ');
    fill(name!, 'Kai');
    await f.whenStable();
    button(el, 'Add user').click();
    const req = http.expectOne('/api/v1/users');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ username: 'kai', display_name: 'Kai', role: 'member' });
    req.flush(user({ id: 'u3', username: 'kai', display_name: 'Kai' }), {
      status: 201,
      statusText: 'Created',
    });
    await settle();
    http.expectOne('/api/v1/users').flush([ADMIN, user(), user({ id: 'u3', display_name: 'Kai' })]);
    await settle();
    await f.whenStable();
    expect(el.textContent).toContain('Kai');
  });

  it('will not add someone whose password is too short', async () => {
    const { f, el } = await setup();
    button(el, 'Add a user').click();
    const text = Array.from(el.querySelectorAll<HTMLInputElement>('dialog input[type=text]'));
    fill(text[0]!, 'kai');
    fill(text[1]!, 'Kai');
    fill(el.querySelector<HTMLInputElement>('dialog input[autocomplete=new-password]')!, 'short');
    await f.whenStable();
    expect(button(el, 'Add user').disabled).toBe(true);
  });

  it('edits someone: makes them an admin', async () => {
    const { f, http, el } = await setup();
    row(el, 'Jo').click();
    el.querySelector<HTMLButtonElement>('dialog [role=switch]')!.click(); // Admin
    await f.whenStable();
    button(el, 'Save').click();
    const req = http.expectOne('/api/v1/users/u2');
    expect(req.request.method).toBe('PATCH');
    expect(req.request.body).toMatchObject({ role: 'admin', disabled: false, display_name: 'Jo' });
    req.flush(user({ role: 'admin' }));
    await settle();
    http.expectOne('/api/v1/users').flush([ADMIN, user({ role: 'admin' })]);
    await settle();
  });

  it('shows the server reason when the last admin cannot be changed', async () => {
    const { f, http, el } = await setup([ADMIN]);
    el.querySelector<HTMLButtonElement>('ul button')!.click();
    el.querySelector<HTMLButtonElement>('dialog [role=switch]')!.click();
    await f.whenStable();
    button(el, 'Save').click();
    http
      .expectOne('/api/v1/users/u1')
      .flush({ code: 'last_admin' }, { status: 409, statusText: 'Conflict' });
    await settle();
    await f.whenStable();
    expect(el.querySelector('dialog [role=alert]')!.textContent).toContain('at least one admin');
  });

  it('asks twice before deleting, and cannot delete yourself', async () => {
    const { f, http, el } = await setup();
    row(el, 'Sam').click(); // Sam, the signed-in admin
    await f.whenStable();
    expect(el.querySelector('[aria-label="Delete this user"]')).toBeNull();
    el.querySelector('dialog')!.dispatchEvent(new Event('close'));
    row(el, 'Jo').click();
    await f.whenStable();
    el.querySelector<HTMLButtonElement>('[aria-label="Delete this user"]')!.click();
    await f.whenStable();
    expect(el.textContent).toContain("It can't be undone");
    http.expectNone('/api/v1/users/u2');
    button(el, 'Delete for good').click();
    http.expectOne('/api/v1/users/u2').flush(null, { status: 204, statusText: 'No Content' });
    await settle();
    http.expectOne('/api/v1/users').flush([ADMIN]);
    await settle();
  });

  it('sets a new password, signing the person out everywhere', async () => {
    const { f, http, el } = await setup();
    row(el, 'Jo').click();
    await f.whenStable();
    button(el, 'Set password').click(); // the row: opens the second pop-up
    await f.whenStable();
    expect(el.querySelectorAll('dialog[open]')).toHaveLength(1);
    fill(el.querySelector<HTMLInputElement>('#reset-form input')!, 'a fresh password');
    await f.whenStable();
    el.querySelector<HTMLButtonElement>('button[form=reset-form]')!.click();
    const req = http.expectOne('/api/v1/users/u2/password');
    expect(req.request.body).toEqual({ password: 'a fresh password' });
    req.flush(null, { status: 204, statusText: 'No Content' });
    await settle();
    http.expectOne('/api/v1/users').flush([ADMIN, user()]);
    await settle();
  });
});
