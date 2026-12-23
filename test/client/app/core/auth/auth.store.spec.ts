import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { settle } from '../../../testing';
import type { Me } from '../../../../../src/client/src/app/core/api/models';
import { errorInterceptor } from '../../../../../src/client/src/app/core/http/error.interceptor';
import { AuthStore } from '../../../../../src/client/src/app/core/auth/auth.store';
import { safeNext } from '../../../../../src/client/src/app/core/auth/auth.guard';

const me = (role: 'admin' | 'member' = 'member'): Me => ({
  id: 'u1',
  username: 'sam',
  display_name: 'Sam',
  role,
  timezone: 'UTC',
  has_password: true,
  identities: [],
});

function setup() {
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(withInterceptors([errorInterceptor])),
      provideHttpClientTesting(),
      provideRouter([{ path: '**', children: [] }]),
    ],
  });
  return { store: TestBed.inject(AuthStore), http: TestBed.inject(HttpTestingController) };
}

describe('AuthStore', () => {
  it('knows who is signed in after load, and whether they are an admin', async () => {
    const { store, http } = setup();
    const done = store.load();
    http.expectOne('/api/v1/auth/me').flush(me('admin'));
    await done;
    expect(store.signedIn()).toBe(true);
    expect(store.isAdmin()).toBe(true);
    expect(store.ready()).toBe(true);
    http.expectNone('/api/v1/auth/status');
  });

  it('treats a 401 on load as "nobody", then fetches what the sign-in page needs', async () => {
    const { store, http } = setup();
    const done = store.load();
    http
      .expectOne('/api/v1/auth/me')
      .flush({ code: 'unauthenticated' }, { status: 401, statusText: 'Unauthorized' });
    await settle();
    http
      .expectOne('/api/v1/auth/status')
      .flush({ setup_required: true, local_login: true, providers: [] });
    await done;
    expect(store.signedIn()).toBe(false);
    expect(store.status()?.setup_required).toBe(true);
  });

  it('a 401 from any other call ends the session and goes to /login, remembering the page', async () => {
    const { store, http } = setup();
    store.set(me());
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/reports');
    const { ApiClient } = await import('../../../../../src/client/src/app/core/api/api-client');
    TestBed.inject(ApiClient)
      .summary()
      .subscribe({ error: () => undefined });
    http
      .expectOne((r) => r.url.includes('/summary'))
      .flush({ code: 'unauthenticated' }, { status: 401, statusText: 'Unauthorized' });
    await settle();
    http
      .match('/api/v1/auth/status')
      .forEach((r) => r.flush({ setup_required: false, local_login: true, providers: [] }));
    await settle();
    expect(store.signedIn()).toBe(false);
    expect(router.url).toBe('/login?next=%2Freports');
  });

  it('a wrong password (401 on a sign-in call) does not bounce the page', async () => {
    const { store, http } = setup();
    const router = TestBed.inject(Router);
    const { AuthApi } = await import('../../../../../src/client/src/app/core/auth/auth-api');
    TestBed.inject(AuthApi)
      .login('sam', 'nope')
      .subscribe({ error: () => undefined });
    http
      .expectOne('/api/v1/auth/login')
      .flush({ code: 'bad_credentials' }, { status: 401, statusText: 'Unauthorized' });
    await settle();
    expect(router.url).toBe('/');
    expect(store.signedIn()).toBe(false);
  });

  it('signs out to /login, or to the provider when it wants to end its own session', async () => {
    const { store, http } = setup();
    store.set(me());
    const router = TestBed.inject(Router);
    const out = store.signOut();
    http.expectOne('/api/v1/auth/logout').flush({ redirect: null });
    await settle();
    http
      .expectOne('/api/v1/auth/status')
      .flush({ setup_required: false, local_login: true, providers: [] });
    await out;
    expect(store.signedIn()).toBe(false);
    expect(router.url).toBe('/login');
  });
});

describe('safeNext', () => {
  it.each([
    ['/reports', '/reports'],
    ['/settings/account?x=1', '/settings/account?x=1'],
    ['//evil.example', null],
    ['https://evil.example', null],
    ['/\\evil.example', null],
    ['reports', null],
    ['', null],
    [null, null],
  ])('%s -> %s', (input, out) => {
    expect(safeNext(input)).toBe(out);
  });
});
