import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { PREFERS_REDUCED_MOTION, RANDOM } from '../../../core/tokens';
import { ButtonComponent } from '../button/button.component';

export interface RandomItem {
  id: string;
  title: string;
}
export interface Picked {
  id: string;
  candidates: number;
}

const SPIN_MS = 1500;
const MIN_LAPS_STEPS = 12;

/** "I can't decide": a short shuffle that slows and lands on one option. */
@Component({
  selector: 'crest-randomizer',
  imports: [ButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-3' },
  template: `<button
      crest-button
      variant="secondary"
      icon="shuffle"
      [full]="true"
      [disabled]="spinning()"
      (click)="spin()"
    >
      I can't decide
    </button>
    @if (spinning() || picked()) {
      <ul class="flex flex-col gap-2" aria-live="polite">
        @for (item of items(); track item.id; let i = $index) {
          <li
            class="rounded-xl border px-4 py-3 transition-colors duration-100"
            [class]="
              active() === i
                ? 'border-primary bg-primary-soft font-semibold text-on-primary-soft'
                : 'border-line bg-surface'
            "
          >
            {{ item.title }}
          </li>
        }
      </ul>
    }
    <p class="sr-only" aria-live="assertive">
      {{ picked() ? 'Picked: ' + picked()!.title : '' }}
    </p>`,
})
export class RandomizerComponent {
  readonly items = input.required<readonly RandomItem[]>();
  readonly chosen = output<Picked>();

  protected readonly active = signal<number | null>(null);
  protected readonly picked = signal<RandomItem | null>(null);
  protected readonly spinning = signal(false);

  private readonly random = inject(RANDOM);
  private readonly reduced = inject(PREFERS_REDUCED_MOTION);
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.timer));
  }

  spin(): void {
    const items = this.items();
    const n = items.length;
    if (this.spinning() || n === 0) return;
    const target = Math.floor(this.random() * n);
    if (this.reduced()) return this.land(target);

    // ~1.5s whatever the list size: a fixed run of steps that ends on the target, easing out.
    this.spinning.set(true);
    const steps = MIN_LAPS_STEPS + ((((target - MIN_LAPS_STEPS) % n) + n) % n);
    const weights = Array.from({ length: steps }, (_, i) => 1 + 3.5 * (i / steps) ** 2);
    const unit = SPIN_MS / weights.reduce((a, b) => a + b, 0);
    let step = 0;
    const tick = () => {
      this.active.set(step % n);
      if (step === steps) return this.land(target);
      this.timer = setTimeout(tick, (weights[step++] ?? 1) * unit);
    };
    tick();
  }

  private land(target: number): void {
    const item = this.items()[target];
    if (!item) return;
    this.active.set(target);
    this.picked.set(item);
    this.spinning.set(false);
    navigator.vibrate?.(30);
    this.chosen.emit({ id: item.id, candidates: this.items().length });
  }
}
