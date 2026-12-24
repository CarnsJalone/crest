import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { BottomNavComponent } from '../../../../../src/client/src/app/layout/bottom-nav/bottom-nav.component';
import { NAV_GROUPS, visibleGroups } from '../../../../../src/client/src/app/layout/nav';

async function setup(url = '/', admin = true) {
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.setAttribute('open', '');
  }; // jsdom has no modal dialogs
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.removeAttribute('open');
    this.dispatchEvent(new Event('close'));
  };
  TestBed.configureTestingModule({ providers: [provideRouter([{ path: '**', children: [] }])] });
  const f = TestBed.createComponent(BottomNavComponent);
  f.componentRef.setInput('groups', visibleGroups(NAV_GROUPS, admin));
  await TestBed.inject(Router).navigateByUrl(url);
  await f.whenStable();
  const el = f.nativeElement as HTMLElement;
  return { f, el, more: el.querySelector<HTMLButtonElement>('nav[aria-label="Main"] button')! };
}

describe('BottomNavComponent', () => {
  it('shows the first group and More', async () => {
    const { el, more } = await setup();
    const bar = el.querySelector('nav[aria-label="Main"]')!;
    expect(Array.from(bar.children).map((c) => c.textContent!.trim())).toEqual([
      'Home',
      'Reports',
      'More',
    ]);
    expect(more.getAttribute('aria-haspopup')).toBe('dialog');
    expect(more.getAttribute('aria-expanded')).toBe('false');
  });

  it.each(['/integrations', '/integrations/notifications', '/settings/users?x=1'])(
    'lights More on %s',
    async (url) => {
      const { more } = await setup(url);
      expect(more.classList).toContain('text-primary');
    },
  );

  it.each(['/', '/reports'])('leaves More unlit on %s', async (url) => {
    const { more } = await setup(url);
    expect(more.classList).not.toContain('text-primary');
  });

  it('opens the sheet, and a tap on a link closes it', async () => {
    const { f, el, more } = await setup();
    const dialog = el.querySelector('dialog')!;
    more.click();
    await f.whenStable();
    expect(dialog.hasAttribute('open')).toBe(true);
    expect(more.getAttribute('aria-expanded')).toBe('true');
    dialog.querySelector<HTMLAnchorElement>('a[href="/integrations/authentication"]')!.click();
    await f.whenStable();
    expect(dialog.hasAttribute('open')).toBe(false);
    expect(more.getAttribute('aria-expanded')).toBe('false');
  });
});
