import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { HeaderComponent } from '../../../../../src/client/src/app/layout/header/header.component';

describe('HeaderComponent', () => {
  it('leads to your account and home, and toggles the theme', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const f = TestBed.createComponent(HeaderComponent);
    f.componentRef.setInput('name', 'Robin Shore');
    await f.whenStable();
    const el = f.nativeElement as HTMLElement;
    const account = el.querySelector('a[href="/settings/account"]')!;
    expect(account.getAttribute('aria-label')).toBe('Account, Robin Shore');
    expect(account.querySelector('crest-avatar')!.textContent).toBe('RS');
    expect(el.querySelector('a[href="/"]')!.textContent!.trim()).toBe('crest');
    expect(el.querySelector('button[aria-label="Dark theme"]')).not.toBeNull();
  });
});
