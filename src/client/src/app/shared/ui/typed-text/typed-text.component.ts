import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { PREFERS_REDUCED_MOTION } from '../../../core/tokens';

const START_MS = 250;
const STEP_MS = 38;

/** Types text out once. An invisible copy reserves the final size so nothing shifts (CLS). */
@Component({
  selector: 'crest-typed-text',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'relative inline-block', '[attr.aria-label]': 'text()' },
  template: `<span class="invisible" aria-hidden="true">{{ text() }}</span
    ><span class="absolute inset-0" aria-hidden="true">{{ shown() }}</span>`,
})
export class TypedTextComponent {
  readonly text = input.required<string>();
  protected readonly shown = signal('');

  private readonly reduced = inject(PREFERS_REDUCED_MOTION);
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.timer));
    effect(() => this.start(this.text()));
  }

  private start(text: string): void {
    clearTimeout(this.timer);
    if (this.reduced()) {
      this.shown.set(text);
      return;
    }
    this.shown.set('');
    let i = 0;
    const tick = () => {
      this.shown.set(text.slice(0, ++i));
      if (i < text.length) this.timer = setTimeout(tick, STEP_MS);
    };
    this.timer = setTimeout(tick, START_MS);
  }
}
