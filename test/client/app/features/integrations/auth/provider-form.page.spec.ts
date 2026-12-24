import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { settle } from '../../../../testing';
import type { AuthProvider } from '../../../../../../src/client/src/app/core/api/models';
import { errorInterceptor } from '../../../../../../src/client/src/app/core/http/error.interceptor';
import { ProviderFormPage } from '../../../../../../src/client/src/app/features/integrations/auth/provider-form.page';

const SAVED = '********';
const existing = (over: Partial<AuthProvider> = {}): AuthProvider =>
  ({
    id: 'sso',
    name: 'Authelia',
    enabled: true,
    origin: 'app',
    config: {
      issuer: 'https://auth.example.org',
      client_id: 'crest',
      client_secret: SAVED,
      scopes: ['openid', 'profile'],
      admin_groups: ['admins'],
      allowed_groups: [],
      groups_claim: 'groups',
      auto_register: true,
    },
    redirect_uri: 'https://crest.example/api/v1/auth/oidc/sso/callback',
    linked_users: 0,
    created_at: '2026-12-01T00:00:00Z',
    updated_at: '2026-12-01T00:00:00Z',
    ...over,
  }) as AuthProvider;

async function setup(id = '', loaded?: AuthProvider) {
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
      provideRouter([{ path: '**', children: [] }]),
    ],
  });
  const http = TestBed.inject(HttpTestingController);
  const f = TestBed.createComponent(ProviderFormPage);
  f.componentRef.setInput('id', id);
  await settle();
  if (id) http.expectOne(`/api/v1/auth/providers/${id}`).flush(loaded ?? existing());
  await settle();
  await f.whenStable();
  return { f, http, el: f.nativeElement as HTMLElement };
}
const field = (el: HTMLElement, label: string): HTMLInputElement =>
  el.querySelector<HTMLInputElement>(
    `#${Array.from(el.querySelectorAll('label'))
      .find((l) => l.textContent!.trim() === label)!
      .getAttribute('for')}`,
  )!;
/** Switch the view, as `?view=` does, keeping the draft. */
async function view(f: ComponentFixture<ProviderFormPage>, name: string): Promise<void> {
  f.componentRef.setInput('view', name);
  await f.whenStable();
}
const fill = (input: HTMLInputElement | HTMLTextAreaElement, value: string): void => {
  input.value = value;
  input.dispatchEvent(new Event('input'));
};

describe('ProviderFormPage', () => {
  it('shows the redirect address to register, before the client fields', async () => {
    const { f, el } = await setup();
    fill(field(el, 'Name'), 'My SSO');
    await f.whenStable();
    expect(el.querySelector('crest-code-block')!.textContent).toContain(
      '/api/v1/auth/oidc/my-sso/callback',
    );
    const heading = Array.from(el.querySelectorAll('h2')).find(
      (h) => h.textContent!.trim() === 'Register this address first',
    )!;
    const clientId = field(el, 'Client ID');
    expect(
      heading.compareDocumentPosition(clientId) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('a preset fills the usual claims and scopes, and names the provider', async () => {
    const { f, el } = await setup();
    const select = field(el, 'Which provider?') as unknown as HTMLSelectElement;
    select.value = 'keycloak';
    select.dispatchEvent(new Event('change'));
    await f.whenStable();
    expect(field(el, 'Name').value).toBe('Keycloak');
    await view(f, 'groups');
    expect(field(el, 'Groups claim').value).toBe('realm_access.roles');
  });

  it('adds a provider: an id from the name, secret and group lists as typed', async () => {
    const { f, http, el } = await setup();
    const router = TestBed.inject(Router);
    fill(field(el, 'Name'), 'Authelia');
    fill(field(el, 'Issuer'), ' https://auth.example.org ');
    fill(field(el, 'Client ID'), 'crest');
    fill(field(el, 'Client secret'), 's3cret');
    await view(f, 'groups');
    fill(field(el, 'Admin groups'), 'admins\n\n staff ');
    await f.whenStable();
    await view(f, '');
    expect(field(el, 'Client ID').value).toBe('crest'); // the draft survives both ways
    el.querySelector<HTMLButtonElement>('button[type=submit]')!.click();
    const req = http.expectOne('/api/v1/auth/providers');
    expect(req.request.body.id).toBe('authelia');
    expect(req.request.body.config).toMatchObject({
      issuer: 'https://auth.example.org',
      client_id: 'crest',
      client_secret: 's3cret',
      admin_groups: ['admins', 'staff'],
      allowed_groups: [],
    });
    req.flush(existing(), { status: 201, statusText: 'Created' });
    await settle();
    await settle();
    expect(router.url).toBe('/integrations/authentication');
  });

  it('will not submit without an issuer and a client id, and says which', async () => {
    const { f, http, el } = await setup();
    fill(field(el, 'Name'), 'Authelia');
    await f.whenStable();
    el.querySelector<HTMLButtonElement>('button[type=submit]')!.click();
    await f.whenStable();
    http.expectNone('/api/v1/auth/providers');
    expect(el.textContent).toContain('The issuer address is needed.');
  });

  it('Save opens the view that holds the first problem', async () => {
    const { f, http, el } = await setup('sso');
    const router = TestBed.inject(Router);
    await view(f, 'groups');
    fill(field(el, 'Scopes'), 'profile');
    await view(f, '');
    el.querySelector<HTMLButtonElement>('button[type=submit]')!.click();
    await settle();
    expect(router.url).toContain('view=groups');
    http.expectNone('/api/v1/auth/providers/sso');
  });

  it('Undo puts every field back', async () => {
    const { f, el } = await setup('sso');
    fill(field(el, 'Client ID'), 'other');
    await f.whenStable();
    Array.from(el.querySelectorAll<HTMLButtonElement>('button'))
      .find((b) => b.textContent!.trim() === 'Undo')!
      .click();
    await f.whenStable();
    expect(field(el, 'Client ID').value).toBe('crest');
  });

  it('editing keeps a saved secret: untouched sends the stars, never the secret', async () => {
    const { f, http, el } = await setup('sso');
    expect(field(el, 'Client secret').value).toBe('');
    expect(el.textContent).toContain('Saved. Leave empty to keep it');
    fill(field(el, 'Client ID'), 'crest2');
    await f.whenStable();
    el.querySelector<HTMLButtonElement>('button[type=submit]')!.click();
    const req = http.expectOne('/api/v1/auth/providers/sso');
    expect(req.request.method).toBe('PATCH');
    expect(req.request.body.config.client_secret).toBe(SAVED);
    expect(req.request.body.config.client_id).toBe('crest2');
    req.flush(existing());
    await settle();
  });

  it('a provider from the environment is read-only, with no Save or Remove', async () => {
    const { el } = await setup('sso', existing({ origin: 'env' }));
    expect(el.textContent).toContain("Set by the server's environment");
    const controls = Array.from(el.querySelectorAll<HTMLInputElement>('input, [role=switch]'));
    expect(controls.every((c) => c.disabled)).toBe(true);
    const checkIt = Array.from(el.querySelectorAll('button')).find(
      (b) => b.textContent!.trim() === 'Check it',
    )!;
    expect(checkIt.disabled).toBe(false);
    expect(el.querySelector('button[type=submit]')).toBeNull();
    const labels = Array.from(el.querySelectorAll('button')).map((b) => b.textContent!.trim());
    expect(labels).not.toContain('Remove this provider');
  });

  it('the Check button reports what the provider says', async () => {
    const { f, http, el } = await setup();
    fill(field(el, 'Issuer'), 'https://auth.example.org');
    await f.whenStable();
    Array.from(el.querySelectorAll<HTMLButtonElement>('button'))
      .find((b) => b.textContent!.trim() === 'Check it')!
      .click();
    const req = http.expectOne('/api/v1/auth/providers/discover');
    expect(req.request.body).toEqual({ issuer: 'https://auth.example.org' });
    req.flush({ ok: true, pkce_s256: true });
    await settle();
    await f.whenStable();
    expect(el.textContent).toContain('Found it. It supports PKCE.');
  });

  it('removing asks first, then goes back to the list', async () => {
    const { f, http, el } = await setup('sso');
    Array.from(el.querySelectorAll<HTMLButtonElement>('button'))
      .find((b) => b.textContent!.includes('Remove this provider'))!
      .click();
    await f.whenStable();
    http.expectNone('/api/v1/auth/providers/sso');
    Array.from(el.querySelectorAll<HTMLButtonElement>('dialog button'))
      .find((b) => b.textContent!.trim() === 'Remove')!
      .click();
    http
      .expectOne('/api/v1/auth/providers/sso')
      .flush(null, { status: 204, statusText: 'No Content' });
    await settle();
    await settle();
    expect(TestBed.inject(Router).url).toBe('/integrations/authentication');
  });

  it('says so when the provider cannot be found', async () => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([errorInterceptor])),
        provideHttpClientTesting(),
        provideRouter([]),
      ],
    });
    const http = TestBed.inject(HttpTestingController);
    const f = TestBed.createComponent(ProviderFormPage);
    f.componentRef.setInput('id', 'gone');
    await settle();
    http
      .expectOne('/api/v1/auth/providers/gone')
      .flush({ code: 'not_found' }, { status: 404, statusText: 'x' });
    await settle();
    await f.whenStable();
    expect(f.nativeElement.textContent).toContain('removed');
  });
});
