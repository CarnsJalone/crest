import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { MoreSheetComponent } from '../../../../../src/client/src/app/layout/more-sheet/more-sheet.component';
import { NAV_GROUPS, visibleGroups } from '../../../../../src/client/src/app/layout/nav';

async function setup(url = '/', admin = true) {
  TestBed.configureTestingModule({ providers: [provideRouter([{ path: '**', children: [] }])] });
  const f = TestBed.createComponent(MoreSheetComponent);
  f.componentRef.setInput('groups', visibleGroups(NAV_GROUPS, admin).slice(1));
  await TestBed.inject(Router).navigateByUrl(url);
  await f.whenStable();
  return f.nativeElement as HTMLElement;
}
const rows = (el: HTMLElement): string[] =>
  Array.from(el.querySelectorAll('dialog a')).map((a) => a.textContent!.trim());
const marked = (el: HTMLElement): string[] =>
  Array.from(el.querySelectorAll('dialog a.menu-active')).map((a) => a.textContent!.trim());

describe('MoreSheetComponent', () => {
  it('lists the rest of the menu with one line between the groups', async () => {
    const el = await setup();
    expect(rows(el)).toEqual([
      'Support',
      'Trusted Contacts',
      'Returning Notes',
      'Integrations',
      'Notifications',
      'Sign-in',
      'Settings',
      'Account',
      'General',
      'Users',
      'Shape',
    ]);
    expect(el.querySelectorAll('[data-divider]').length).toBe(2);
    expect(el.querySelector('dialog')!.getAttribute('aria-label')).toBe('More');
  });

  it('shows a member only their own rows', async () => {
    const el = await setup('/', false);
    expect(rows(el)).toEqual([
      'Support',
      'Trusted Contacts',
      'Returning Notes',
      'Integrations',
      'Notifications',
      'Settings',
      'Account',
    ]);
  });

  it('marks one row: the sub-page, or the hub on the hub', async () => {
    expect(marked(await setup('/settings/users'))).toEqual(['Users']);
    TestBed.resetTestingModule();
    expect(marked(await setup('/settings'))).toEqual(['Settings']);
  });
});
