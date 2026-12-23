import { TestBed } from '@angular/core/testing';
import { PREFERS_REDUCED_MOTION } from '../../../../../../src/client/src/app/core/tokens';
import { WaveWashComponent } from '../../../../../../src/client/src/app/shared/ui/wave-wash/wave-wash.component';

function setup(reduced: boolean) {
  TestBed.configureTestingModule({
    providers: [{ provide: PREFERS_REDUCED_MOTION, useValue: () => reduced }],
  });
  const f = TestBed.createComponent(WaveWashComponent);
  let done = 0;
  f.componentInstance.done.subscribe(() => done++);
  return { f, count: () => done };
}

describe('WaveWashComponent', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('draws nothing until it plays, and is hidden from screen readers', () => {
    const { f } = setup(false);
    f.detectChanges();
    expect(f.nativeElement.querySelector('svg')).toBeNull();
    expect(f.nativeElement.getAttribute('aria-hidden')).toBe('true');
  });

  it('sweeps a wave up and says done when the animation ends', async () => {
    const { f, count } = setup(false);
    f.componentRef.setInput('play', true);
    f.detectChanges();
    const sweep = f.nativeElement.querySelector('.sweep') as HTMLElement;
    expect(sweep).not.toBeNull();
    expect(sweep.querySelector('svg')).not.toBeNull();
    sweep.dispatchEvent(new Event('animationend'));
    sweep.dispatchEvent(new Event('animationend'));
    vi.advanceTimersByTime(3000);
    expect(count()).toBe(1);
  });

  it('still says done, once, if the animation never ends (a hidden tab)', async () => {
    const { f, count } = setup(false);
    f.componentRef.setInput('play', true);
    f.detectChanges();
    vi.advanceTimersByTime(1900);
    expect(count()).toBe(0);
    vi.advanceTimersByTime(200);
    expect(count()).toBe(1);
  });

  it('fades instead of sweeping under reduced motion', async () => {
    const { f, count } = setup(true);
    f.componentRef.setInput('play', true);
    f.detectChanges();
    expect(f.nativeElement.querySelector('.sweep')).toBeNull();
    expect(f.nativeElement.querySelector('.fade')).not.toBeNull();
    vi.advanceTimersByTime(400);
    expect(count()).toBe(1);
  });
});
