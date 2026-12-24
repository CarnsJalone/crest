import { TestBed } from '@angular/core/testing';
import { AvatarComponent } from '../../../../../../src/client/src/app/shared/ui/avatar/avatar.component';

describe('AvatarComponent', () => {
  it('shows initials and leaves the name to whatever wraps it', async () => {
    const f = TestBed.createComponent(AvatarComponent);
    f.componentRef.setInput('name', 'Robin Shore');
    await f.whenStable();
    const el = f.nativeElement as HTMLElement;
    expect(el.textContent).toBe('RS');
    expect(el.getAttribute('aria-hidden')).toBe('true');
  });
});
