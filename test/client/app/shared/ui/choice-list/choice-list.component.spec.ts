import { TestBed } from '@angular/core/testing';
import { ChoiceListComponent } from '../../../../../../src/client/src/app/shared/ui/choice-list/choice-list.component';

const OPTIONS = [
  { id: 'a', label: 'Bored' },
  { id: 'b', label: 'Late' },
];

async function render(value: string | null, clear?: 'none') {
  const f = TestBed.createComponent(ChoiceListComponent);
  f.componentRef.setInput('legend', 'What stirred it up?');
  f.componentRef.setInput('options', OPTIONS);
  f.componentRef.setInput('value', value);
  if (clear) f.componentRef.setInput('clear', clear);
  await f.whenStable();
  return f;
}

describe('choice list', () => {
  it('lights only the checked row', async () => {
    const f = await render('b');
    const rows = Array.from(f.nativeElement.querySelectorAll('label')) as HTMLElement[];
    expect(rows.map((r) => r.hasAttribute('data-lit'))).toEqual([false, true]);
  });

  it('keeps Clear in the layout, inert until there is a choice', async () => {
    const f = await render(null);
    const btn = f.nativeElement.querySelector('crest-clear-button button') as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
    expect(btn.getAttribute('aria-label')).toBe('Clear choice');
    const picked = await render('a');
    const on = picked.nativeElement.querySelector('crest-clear-button button') as HTMLButtonElement;
    on.click();
    expect(picked.componentInstance.value()).toBeNull();
  });

  it('draws no Clear when the page places its own', async () => {
    const f = await render('a', 'none');
    expect(f.nativeElement.querySelector('crest-clear-button')).toBeNull();
  });
});
