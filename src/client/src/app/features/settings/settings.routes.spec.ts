import { Router } from '@angular/router';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { routes } from '../../app.routes';
import { SettingsPage } from './settings.page';

describe('settings routes', () => {
  async function setup() {
    TestBed.configureTestingModule({ providers: [provideRouter(routes)] });
    return TestBed.inject(Router);
  }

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
    ['/shape?saved=1', '/settings/shape?saved=1'],
  ])('redirects the old %s to %s', async (from, to) => {
    const router = await setup();
    await router.navigateByUrl(from);
    expect(router.url).toBe(to);
  });
});
