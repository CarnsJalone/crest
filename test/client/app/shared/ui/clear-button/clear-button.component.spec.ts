import { TestBed } from '@angular/core/testing';
import { ClearButtonComponent } from '../../../../../../src/client/src/app/shared/ui/clear-button/clear-button.component';

async function render(active: boolean) {
  const f = TestBed.createComponent(ClearButtonComponent);
  f.componentRef.setInput('active', active);
  f.componentRef.setInput('label', 'Clear rating');
  await f.whenStable();
  const btn = f.nativeElement.querySelector('button') as HTMLButtonElement;
  return { f, btn };
}

describe('clear button', () => {
  it('always takes its space: present but hidden and disabled with nothing to clear', async () => {
    const { btn } = await render(false);
    expect(btn).not.toBeNull();
    expect(btn.disabled).toBe(true);
    expect(btn.classList.contains('invisible')).toBe(true);
    expect(btn.getAttribute('aria-hidden')).toBe('true');
  });

  it('is a real, named button once there is a value, and says it was clicked', async () => {
    const { f, btn } = await render(true);
    expect(btn.disabled).toBe(false);
    expect(btn.classList.contains('invisible')).toBe(false);
    expect(btn.getAttribute('aria-label')).toBe('Clear rating');
    expect(btn.querySelector('svg')).not.toBeNull();
    let n = 0;
    f.componentInstance.cleared.subscribe(() => n++);
    btn.click();
    expect(n).toBe(1);
  });
});
