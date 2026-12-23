import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { settle } from '../../../testing';
import { AuthStore } from '../../../../../src/client/src/app/core/auth/auth.store';
import { errorInterceptor } from '../../../../../src/client/src/app/core/http/error.interceptor';
import { SetupPage } from '../../../../../src/client/src/app/features/auth/setup.page';

async function setup(setupRequired = true) {
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(withInterceptors([errorInterceptor])),
      provideHttpClientTesting(),
      provideRouter([{ path: '**', children: [] }]),
    ],
  });
  TestBed.inject(AuthStore).status.set({
    setup_required: setupRequired,
    local_login: true,
    providers: [],
  });
  const f = TestBed.createComponent(SetupPage);
  await f.whenStable();
  return { f, http: TestBed.inject(HttpTestingController), el: f.nativeElement as HTMLElement };
}

function type(el: HTMLElement, selector: string, value: string, nth = 0): void {
  const input = el.querySelectorAll<HTMLInputElement>(selector)[nth]!;
  input.value = value;
  input.dispatchEvent(new Event('input'));
}

describe('SetupPage', () => {
  it('needs a long enough password, typed twice the same, before it can be submitted', async () => {
    const { f, el } = await setup();
    const submit = el.querySelector<HTMLButtonElement>('button[type=submit]')!;
    type(el, 'input[autocomplete=username]', 'sam');
    type(el, 'input[autocomplete=new-password]', 'short', 0);
    type(el, 'input[autocomplete=new-password]', 'short', 1);
    await f.whenStable();
    expect(submit.disabled).toBe(true);
    type(el, 'input[autocomplete=new-password]', 'a longer one', 0);
    await f.whenStable();
    expect(el.textContent).toContain("don't match");
    expect(submit.disabled).toBe(true);
    type(el, 'input[autocomplete=new-password]', 'a longer one', 1);
    await f.whenStable();
    expect(submit.disabled).toBe(false);
  });

  it('creates the admin, signs in, and goes home', async () => {
    const { f, http, el } = await setup();
    type(el, 'input[autocomplete=username]', 'sam');
    type(el, 'input[autocomplete=name]', 'Sam');
    type(el, 'input[autocomplete=new-password]', 'a longer one', 0);
    type(el, 'input[autocomplete=new-password]', 'a longer one', 1);
    await f.whenStable();
    el.querySelector<HTMLButtonElement>('button[type=submit]')!.click();
    const req = http.expectOne('/api/v1/auth/setup');
    expect(req.request.body).toMatchObject({
      username: 'sam',
      display_name: 'Sam',
      password: 'a longer one',
    });
    req.flush({
      id: 'u',
      username: 'sam',
      display_name: 'Sam',
      role: 'admin',
      timezone: 'UTC',
      has_password: true,
      identities: [],
    });
    await settle();
    await settle();
    expect(TestBed.inject(AuthStore).isAdmin()).toBe(true);
    expect(TestBed.inject(Router).url).toBe('/');
  });

  it('when someone else got there first, sends you to sign in', async () => {
    const { f, http, el } = await setup();
    type(el, 'input[autocomplete=username]', 'sam');
    type(el, 'input[autocomplete=new-password]', 'a longer one', 0);
    type(el, 'input[autocomplete=new-password]', 'a longer one', 1);
    await f.whenStable();
    el.querySelector<HTMLButtonElement>('button[type=submit]')!.click();
    http
      .expectOne('/api/v1/auth/setup')
      .flush({ code: 'setup_done' }, { status: 409, statusText: 'Conflict' });
    await settle();
    http
      .match('/api/v1/auth/status')
      .forEach((r) => r.flush({ setup_required: false, local_login: true, providers: [] }));
    await settle();
    await settle();
    expect(TestBed.inject(Router).url).toBe('/login');
  });

  it('is a one-time door: with an account already, it goes to /login', async () => {
    await setup(false);
    await settle();
    expect(TestBed.inject(Router).url).toBe('/login');
  });
});
