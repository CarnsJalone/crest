import { TestBed } from '@angular/core/testing';
import { SelectFieldComponent } from '../../../../../../src/client/src/app/shared/ui/select-field/select-field.component';

async function render(value: string | null) {
  const f = TestBed.createComponent(SelectFieldComponent);
  f.componentRef.setInput('label', 'What stirred it up?');
  f.componentRef.setInput('placeholder', 'Choose a swell');
  f.componentRef.setInput('options', [{ id: 'bored', label: 'Bored' }]);
  f.componentRef.setInput('value', value);
  await f.whenStable();
  const el = f.nativeElement as HTMLElement;
  return { f, el, select: el.querySelector('select') as HTMLSelectElement };
}

function choose(select: HTMLSelectElement, value: string): void {
  select.value = value;
  select.dispatchEvent(new Event('change'));
}

describe('select field', () => {
  it('is a labelled native select that starts on what it was given', async () => {
    const { el, select } = await render('bored');
    expect(el.querySelector('label')?.htmlFor).toBe(select.id);
    expect(select.value).toBe('bored');
  });

  it('the placeholder is the first option, and choosing it clears the answer', async () => {
    const { f, select } = await render('bored');
    expect(select.options[0]?.textContent?.trim()).toBe('Choose a swell');
    choose(select, '');
    expect(f.componentInstance.value()).toBeNull();
    choose(select, 'bored');
    expect(f.componentInstance.value()).toBe('bored');
  });
});
