import { TestBed } from '@angular/core/testing';
import { FixBadgeComponent } from '../../../../../../src/client/src/app/shared/ui/fix-badge/fix-badge.component';

describe('FixBadgeComponent', () => {
  it('says "Needs a fix" and can say something else', () => {
    const f = TestBed.createComponent(FixBadgeComponent);
    f.detectChanges();
    expect(f.nativeElement.textContent).toContain('Needs a fix');
    f.componentRef.setInput('text', 'Fix me');
    f.detectChanges();
    expect(f.nativeElement.textContent).toContain('Fix me');
  });
});
