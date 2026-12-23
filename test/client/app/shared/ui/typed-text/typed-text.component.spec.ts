import { TestBed } from '@angular/core/testing';
import { PREFERS_REDUCED_MOTION } from '../../../../../../src/client/src/app/core/tokens';
import { TypedTextComponent } from '../../../../../../src/client/src/app/shared/ui/typed-text/typed-text.component';

function render(reduced: boolean, text: string) {
  TestBed.configureTestingModule({
    providers: [{ provide: PREFERS_REDUCED_MOTION, useValue: () => reduced }],
  });
  const fixture = TestBed.createComponent(TypedTextComponent);
  fixture.componentRef.setInput('text', text);
  fixture.detectChanges();
  return fixture;
}

describe('TypedTextComponent', () => {
  afterEach(() => vi.useRealTimers());

  it('shows everything at once under reduced motion', () => {
    const f = render(true, 'Hello');
    expect(f.nativeElement.textContent).toContain('HelloHello');
  });

  it('types the text out and reserves the final size with an invisible copy', () => {
    vi.useFakeTimers();
    const f = render(false, 'Hi!');
    const shown = () => f.nativeElement.querySelector('.absolute').textContent;
    expect(f.nativeElement.querySelector('.invisible').textContent).toBe('Hi!');
    expect(shown()).toBe('');
    vi.advanceTimersByTime(250 + 38 * 3);
    f.detectChanges();
    expect(shown()).toBe('Hi!');
    expect(f.nativeElement.getAttribute('aria-label')).toBe('Hi!');
  });
});
