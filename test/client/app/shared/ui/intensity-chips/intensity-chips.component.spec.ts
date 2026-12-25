import { TestBed } from '@angular/core/testing';
import { IntensityChipsComponent } from '../../../../../../src/client/src/app/shared/ui/intensity-chips/intensity-chips.component';

describe('intensity chips', () => {
  async function render(value: number | null, clear?: 'none' | 'legend') {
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

  it('a legend Clear is hidden and inert until there is a value, then clears it', async () => {
    const button = (f: { nativeElement: HTMLElement }) =>
      f.nativeElement.querySelector(':scope > button') as HTMLButtonElement;
    const empty = button(await render(null, 'legend'));
    expect(empty.disabled).toBe(true);
    expect(empty.classList.contains('invisible')).toBe(true);
    expect(empty.getAttribute('aria-hidden')).toBe('true');
    const f = await render(8, 'legend');
    expect(button(f).getAttribute('aria-label')).toBe('Clear: How strong is it?');
    button(f).click();
    expect(f.componentInstance.value()).toBeNull();
  });

  it('draws no Clear when the page places its own', async () => {
    const f = await render(5, 'none');
    expect(f.nativeElement.querySelector('crest-clear-button')).toBeNull();
  });
});
