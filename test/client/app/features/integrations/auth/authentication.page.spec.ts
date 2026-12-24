import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { settle } from '../../../../testing';
import type { AuthProvider } from '../../../../../../src/client/src/app/core/api/models';
import { errorInterceptor } from '../../../../../../src/client/src/app/core/http/error.interceptor';
import { AuthenticationPage } from '../../../../../../src/client/src/app/features/integrations/auth/authentication.page';

const provider = (over: Partial<AuthProvider> = {}): AuthProvider =>
  ({
    id: 'sso',
    name: 'Authelia',
    enabled: true,
    origin: 'app',
    config: {},
    redirect_uri: 'https://crest.example/api/v1/auth/oidc/sso/callback',
    linked_users: 2,
    created_at: '2026-12-01T00:00:00Z',
    updated_at: '2026-12-01T00:00:00Z',
    last_test_at: null,
    last_error: null,
    ...over,
  }) as AuthProvider;

async function setup(providers: AuthProvider[] = [provider()], local = true) {
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(withInterceptors([errorInterceptor])),
      provideHttpClientTesting(),
      provideRouter([]),
    ],
  });
  const http = TestBed.inject(HttpTestingController);
  const f = TestBed.createComponent(AuthenticationPage);
  await settle();
  http.expectOne('/api/v1/auth/providers').flush(providers);
  http.expectOne('/api/v1/auth/settings').flush({ local_login: local });
  await settle();
  await f.whenStable();
  return { f, http, el: f.nativeElement as HTMLElement };
}

describe('AuthenticationPage', () => {
  it('lists providers with how many people use each', async () => {
    const { el } = await setup();
    expect(el.textContent).toContain('Authelia');
    expect(el.textContent).toContain('2 people');
  });

  it('invites the first provider when there is none', async () => {
    const { el } = await setup([]);
    expect(el.textContent).toContain('No provider yet');
    expect(el.querySelector('a[href$="/new"]')).not.toBeNull();
  });

  it('marks a provider set by the environment as locked, with no switch to refuse', async () => {
    const { el } = await setup([provider({ origin: 'env' })]);
    expect(el.textContent).toContain("Set by the server's environment");
    expect(el.textContent).toContain('View');
    expect(el.textContent).toContain('Check it');
    expect(el.querySelectorAll('crest-service-row [role=switch]')).toHaveLength(0);
  });

  it('switching password sign-in off asks the server, and puts the switch back if it refuses', async () => {
    const { f, http, el } = await setup();
    el.querySelector<HTMLButtonElement>('[role=switch]')!.click();
    const req = http.expectOne('/api/v1/auth/settings');
    expect(req.request.body).toEqual({ local_login: false });
    req.flush({ code: 'invalid' }, { status: 422, statusText: 'x' });
    await settle();
    await f.whenStable();
    expect(el.querySelector('[role=switch]')!.getAttribute('aria-checked')).toBe('true');
    expect(el.querySelector('[role=alert]')).not.toBeNull();
  });

  it('turning a provider off re-reads whether passwords are back on', async () => {
    const { http, el } = await setup([provider()], false);
    const switches = el.querySelectorAll<HTMLButtonElement>('[role=switch]');
    switches[switches.length - 1]!.click();
    http.expectOne('/api/v1/auth/providers/sso').flush(provider({ enabled: false }));
    await settle();
    http.expectOne('/api/v1/auth/settings').flush({ local_login: true });
    await settle();
  });

  it('checks a provider and shows the answer', async () => {
    const { f, http, el } = await setup();
    Array.from(el.querySelectorAll<HTMLButtonElement>('button'))
      .find((b) => b.textContent!.includes('Check it'))!
      .click();
    http
      .expectOne('/api/v1/auth/providers/sso/test')
      .flush({ ok: false, error: 'could not reach it' });
    await settle();
    await f.whenStable();
    expect(el.textContent).toContain('could not reach it');
  });
});
