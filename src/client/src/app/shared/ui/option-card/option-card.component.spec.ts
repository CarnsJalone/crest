import { TestBed } from '@angular/core/testing';
import { OptionCardComponent } from './option-card.component';

describe('option card', () => {
  async function render(tag?: string): Promise<HTMLElement> {
    const f = TestBed.createComponent(OptionCardComponent);
    f.componentRef.setInput('heading', 'Take a short walk');
    if (tag !== undefined) f.componentRef.setInput('tag', tag);
    await f.whenStable();
    return f.nativeElement;
  }

  it('shows the tag only when one is set', async () => {
    expect((await render('Tried this wave')).textContent).toContain('Tried this wave');
    expect((await render()).textContent).not.toContain('Tried');
  });
});
