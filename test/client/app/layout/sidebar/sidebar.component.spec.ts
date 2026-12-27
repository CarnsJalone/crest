import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { NAV_GROUPS, visibleGroups } from '../../../../../src/client/src/app/layout/nav';
import { SidebarComponent } from '../../../../../src/client/src/app/layout/sidebar/sidebar.component';

async function setup(url = '/', admin = true) {
  TestBed.configureTestingModule({ providers: [provideRouter([{ path: '**', children: [] }])] });
  const fixture = TestBed.createComponent(SidebarComponent);
  fixture.componentRef.setInput('groups', visibleGroups(NAV_GROUPS, admin));
  fixture.componentRef.setInput('name', 'Robin Shore');
  await TestBed.inject(Router).navigateByUrl(url);
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}
const current = (el: HTMLElement): [string, string | null][] =>
  Array.from(el.querySelectorAll('a[aria-current]')).map((a) => [
    a.textContent!.trim(),
    a.getAttribute('aria-current'),
  ]);

describe('SidebarComponent', () => {
  it('has the profile, every destination and the theme toggle, and no brand link', async () => {
    const el = await setup();
    const hrefs = Array.from(el.querySelectorAll('a')).map((a) => a.getAttribute('href'));
    expect(hrefs).toEqual([
      '/settings/account',
      '/',
      '/reports',
      '/support',
      '/support/trusted-contacts',
      '/support/notes',
      '/integrations',
      '/integrations/notifications',
      '/integrations/authentication',
      '/settings',
      '/settings/account',
      '/settings/general',
      '/settings/users',
      '/settings/shape',
    ]);
    const profile = el.querySelector('a')!;
    expect(profile.textContent).toContain('Robin Shore');
    expect(profile.textContent).toContain('Account');
    expect(profile.querySelector('crest-avatar')!.textContent).toBe('RS');
    expect(el.querySelector('crest-theme-toggle button[aria-pressed]')).not.toBeNull();
    expect(el.querySelector('a[aria-label="crest, home"]')).toBeNull();
  });

  it('draws a line under the profile and between groups', async () => {
    const el = await setup();
    expect(el.querySelectorAll('[data-divider]').length).toBe(NAV_GROUPS.length);
  });

  it('marks a sub-page as the page and its parent as current', async () => {
    const el = await setup('/settings/users');
    expect(current(el)).toEqual([
      ['Settings', 'true'],
      ['Users', 'page'],
    ]);
  });

  it('marks a hub as current', async () => {
    const el = await setup('/integrations');
    expect(current(el)).toEqual([['Integrations', 'true']]);
  });

  it('leaves a member without the admin pages', async () => {
    const el = await setup('/', false);
    for (const gone of ['Sign-in', 'General', 'Users', 'Shape'])
      expect(el.textContent).not.toContain(gone);
  });
});
