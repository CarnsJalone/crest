import { TestBed } from '@angular/core/testing';
import { IntensityChipsComponent } from '../../../../../../src/client/src/app/shared/ui/intensity-chips/intensity-chips.component';

describe('intensity chips', () => {
  async function render(value: number | null, clear?: 'none') {
    const f = TestBed.createComponent(IntensityChipsComponent);
    f.componentRef.setInput('value', value);
    if (clear) f.componentRef.setInput('clear', clear);
    await f.whenStable();
    return f;
  }

  it('Clear is reserved but inert with no value, and clears a value', async () => {
    const empty = await render(null);
    const off = empty.nativeElement.querySelector('crest-clear-button button') as HTMLButtonElement;
    expect(off.disabled).toBe(true);
    const f = await render(8);
    const on = f.nativeElement.querySelector('crest-clear-button button') as HTMLButtonElement;
    expect(on.disabled).toBe(false);
    expect(on.getAttribute('aria-label')).toBe('Clear rating');
    on.click();
    expect(f.componentInstance.value()).toBeNull();
  });

  it('draws no Clear when the page places its own', async () => {
    const f = await render(5, 'none');
    expect(f.nativeElement.querySelector('crest-clear-button')).toBeNull();
  });
});
