import { TestBed } from '@angular/core/testing';
import { ExtendChipsComponent } from '../../../../../../src/client/src/app/shared/ui/extend-chips/extend-chips.component';

describe('extend chips', () => {
  it('offers +1, +3, +5 and +10 minutes and emits the one tapped', async () => {
    const f = TestBed.createComponent(ExtendChipsComponent);
    const picked: number[] = [];
    f.componentInstance.picked.subscribe((m) => picked.push(m));
    await f.whenStable();
    const buttons: HTMLButtonElement[] = Array.from(f.nativeElement.querySelectorAll('button'));
    expect(buttons.map((b) => b.textContent?.trim())).toEqual([
      '+1 min',
      '+3 min',
      '+5 min',
      '+10 min',
    ]);
    buttons[2]!.click();
    expect(picked).toEqual([5]);
  });

  it('can be disabled', async () => {
    const f = TestBed.createComponent(ExtendChipsComponent);
    f.componentRef.setInput('disabled', true);
    await f.whenStable();
    const buttons: HTMLButtonElement[] = Array.from(f.nativeElement.querySelectorAll('button'));
    expect(buttons.every((b) => b.disabled)).toBe(true);
  });
});
