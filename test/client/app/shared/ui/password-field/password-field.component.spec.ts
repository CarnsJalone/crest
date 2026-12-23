import { TestBed } from '@angular/core/testing';
import { registerIcons } from '../../../../../../src/client/src/app/shared/ui/icon/icon-registry';
import { PasswordFieldComponent } from '../../../../../../src/client/src/app/shared/ui/password-field/password-field.component';

registerIcons({ eye: '<circle r="1"/>', 'eye-off': '<circle r="2"/>' });

describe('PasswordFieldComponent', () => {
  function make(autocomplete: 'current-password' | 'new-password' = 'current-password') {
    const f = TestBed.createComponent(PasswordFieldComponent);
    f.componentRef.setInput('label', 'Password');
    f.componentRef.setInput('autocomplete', autocomplete);
    return f;
  }

  it('hides the password until asked, and the toggle says which state it is in', async () => {
    const f = make();
    await f.whenStable();
    const el: HTMLElement = f.nativeElement;
    const input = el.querySelector('input')!;
    const toggle = el.querySelector('button')!;
    expect(input.type).toBe('password');
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    toggle.click();
    await f.whenStable();
    expect(input.type).toBe('text');
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
  });

  it('tells the browser what the field is for, so a password manager can help', async () => {
    const f = make('new-password');
    await f.whenStable();
    expect(f.nativeElement.querySelector('input').getAttribute('autocomplete')).toBe(
      'new-password',
    );
  });

  it('labels the input and reports typing', async () => {
    const f = make();
    await f.whenStable();
    const input: HTMLInputElement = f.nativeElement.querySelector('input');
    expect(f.nativeElement.querySelector('label').getAttribute('for')).toBe(input.id);
    input.value = 'tide pool';
    input.dispatchEvent(new Event('input'));
    expect(f.componentInstance.value()).toBe('tide pool');
  });
});
