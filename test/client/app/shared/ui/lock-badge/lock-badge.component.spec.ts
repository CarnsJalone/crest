import { TestBed } from '@angular/core/testing';
import { LockBadgeComponent } from '../../../../../../src/client/src/app/shared/ui/lock-badge/lock-badge.component';

describe('LockBadgeComponent', () => {
  it('says the files by default and can say what ships with crest', () => {
    const f = TestBed.createComponent(LockBadgeComponent);
    f.detectChanges();
    expect(f.nativeElement.textContent).toContain('From your config files');
    f.componentRef.setInput('text', 'Built into crest');
    f.detectChanges();
    expect(f.nativeElement.textContent).toContain('Built into crest');
  });
});
