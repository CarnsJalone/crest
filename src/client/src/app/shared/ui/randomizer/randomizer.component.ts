import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  input,
  model,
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

/**
 * "I can't decide": a short shuffle that slows and lands on one option. It draws no list of its
 * own: the page shows the options and lights the one named by `active` (an item id), so the
 * options on screen are the ones that spin. The shuffle starts at a random option, wraps past the
 * last one to the first, and lands on the pick.
 */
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
    <p class="sr-only" aria-live="assertive">
      {{ picked() ? 'Picked: ' + picked()!.title : '' }}
    </p>`,
})
export class RandomizerComponent {
  readonly items = input.required<readonly RandomItem[]>();
  readonly chosen = output<Picked>();

  /** The id of the item being lit: moves during the spin and stays on the pick. */
  readonly active = model<string | null>(null);
  readonly spinning = signal(false);
  protected readonly picked = signal<RandomItem | null>(null);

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

    // ~1.5s whatever the list size: a fixed run of steps from a random start that ends on the
    // target, easing out. The lit row wraps from the last item to the first.
    const start = Math.floor(this.random() * n);
    this.spinning.set(true);
    const steps = MIN_LAPS_STEPS + ((((target - start - MIN_LAPS_STEPS) % n) + n) % n);
    const weights = Array.from({ length: steps }, (_, i) => 1 + 3.5 * (i / steps) ** 2);
    const unit = SPIN_MS / weights.reduce((a, b) => a + b, 0);
    let step = 0;
    const tick = () => {
      this.active.set(items[(start + step) % n]?.id ?? null);
      if (step === steps) return this.land(target);
      this.timer = setTimeout(tick, (weights[step++] ?? 1) * unit);
    };
    tick();
  }

  private land(target: number): void {
    const item = this.items()[target];
    if (!item) return;
    this.active.set(item.id);
    this.picked.set(item);
    this.spinning.set(false);
    navigator.vibrate?.(30);
    this.chosen.emit({ id: item.id, candidates: this.items().length });
  }
}
