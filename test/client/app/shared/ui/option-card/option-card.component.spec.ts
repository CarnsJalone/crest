import { TestBed } from '@angular/core/testing';
import { OptionCardComponent } from '../../../../../../src/client/src/app/shared/ui/option-card/option-card.component';

describe('option card (a tide row)', () => {
  async function render(inputs: Record<string, unknown> = {}): Promise<HTMLElement> {
    const f = TestBed.createComponent(OptionCardComponent);
    f.componentRef.setInput('heading', 'Take a short walk');
    for (const [k, v] of Object.entries(inputs)) f.componentRef.setInput(k, v);
    await f.whenStable();
    return f.nativeElement;
  }

  it('shows the tag only when one is set', async () => {
    expect((await render({ tag: 'Tried this wave' })).textContent).toContain('Tried this wave');
    expect((await render()).textContent).not.toContain('Tried');
  });

  it('is not the card kit: no chevron, and the icon sits bare, not in a tinted tile', async () => {
    const el = await render({ icon: 'footprints', detail: 'Step outside.' });
    expect(el.innerHTML).not.toContain('chevron');
    const icon = el.querySelector('crest-icon') as HTMLElement;
    expect(icon.parentElement).toBe(el);
    expect(el.querySelector('span.bg-primary-soft')).toBeNull();
    expect(el.className).not.toMatch(/\b(border|shadow-sm|rounded-2xl)\b/);
  });

  it('lit sets data-lit and shows the crest bar', async () => {
    const lit = await render({ lit: true });
    expect(lit.hasAttribute('data-lit')).toBe(true);
    expect(lit.querySelector('.tide-crest')).not.toBeNull();
    const plain = await render();
    expect(plain.hasAttribute('data-lit')).toBe(false);
    expect(plain.querySelector('.tide-crest')).toBeNull();
  });

  it('compact clamps the detail to one line', async () => {
    expect(
      (await render({ detail: 'x', compact: true })).querySelector('.line-clamp-1'),
    ).not.toBeNull();
    expect((await render({ detail: 'x' })).querySelector('.line-clamp-1')).toBeNull();
  });
});
