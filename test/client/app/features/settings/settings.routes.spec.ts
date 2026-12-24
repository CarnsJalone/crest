import { Router } from '@angular/router';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { routes } from '../../../../../src/client/src/app/app.routes';
import type { Me } from '../../../../../src/client/src/app/core/api/models';
import { AuthStore } from '../../../../../src/client/src/app/core/auth/auth.store';
import { SettingsPage } from '../../../../../src/client/src/app/features/settings/settings.page';

describe('settings routes', () => {
  const person = (role: 'admin' | 'member'): Me => ({
    id: 'u1',
    username: 'sam',
    display_name: 'Sam',
    role,
    timezone: 'UTC',
    has_password: true,
    identities: [],
  });

  async function setup(role: 'admin' | 'member' | null = 'admin') {
    TestBed.configureTestingModule({ providers: [provideRouter(routes)] });
    if (role) TestBed.inject(AuthStore).set(person(role));
    return TestBed.inject(Router);
  }

  it('sends someone who is signed out to /login, remembering where they were going', async () => {
    const router = await setup(null);
    await router.navigateByUrl('/settings/general');
    expect(router.url).toBe('/login?next=%2Fsettings%2Fgeneral');
  });

  it('sends a member home from the admin-only pages, but lets them into Account', async () => {
    const router = await setup('member');
    for (const path of [
      '/settings/users',
      '/settings/general',
      '/settings/shape',
      '/integrations/authentication',
    ]) {
      await router.navigateByUrl(path);
      expect(router.url, path).toBe('/');
    }
    await router.navigateByUrl('/settings/account');
    expect(router.url).toBe('/settings/account');
  });

  it('lets an admin into Users and Authentication', async () => {
    const router = await setup('admin');
    await router.navigateByUrl('/settings/users');
    expect(router.url).toBe('/settings/users');
    await router.navigateByUrl('/integrations/authentication');
    expect(router.url).toBe('/integrations/authentication');
  });

  it('sends a signed-in person away from /login', async () => {
    const router = await setup('member');
    await router.navigateByUrl('/login');
    expect(router.url).toBe('/');
  });

  it('sends a signed-out visitor to /setup on a brand-new install', async () => {
    const router = await setup(null);
    TestBed.inject(AuthStore).status.set({
      setup_required: true,
      local_login: true,
      providers: [],
    });
    await router.navigateByUrl('/settings');
    expect(router.url).toBe('/setup');
  });

  it('serves the hub at /settings', async () => {
    const router = await setup();
    await router.navigateByUrl('/settings');
    expect(router.url).toBe('/settings');
    expect(SettingsPage).toBeDefined();
  });

  it.each([
    ['/shape', '/settings/shape'],
    ['/shape/map', '/settings/shape/map'],
    ['/shape/swell/bored', '/settings/shape/swell/bored'],
    ['/shape/swell/new', '/settings/shape/swell/new'],
    ['/settings/integrations', '/integrations/notifications'],
    ['/settings/integrations/help', '/integrations/notifications/help'],
    ['/settings/integrations/new/apprise', '/integrations/notifications/new/apprise'],
    ['/settings/integrations/abc', '/integrations/notifications/abc'],
    ['/settings/integrations/authentication', '/integrations/authentication'],
    ['/settings/integrations/authentication/new', '/integrations/authentication/new'],
    ['/settings/integrations/authentication/sso', '/integrations/authentication/sso'],
  ])('redirects the old %s to %s', async (from, to) => {
    const router = await setup();
    await router.navigateByUrl(from);
    expect(router.url).toBe(to);
  });
});
