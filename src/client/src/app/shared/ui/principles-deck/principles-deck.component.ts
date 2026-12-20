import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  input,
  output,
  signal,
} from '@angular/core';
import { ButtonComponent } from '../button/button.component';
import type { Principle } from '../../../core/api/models';

/**
 * Principles, one card at a time. Presentational: it emits `seen` for each card shown, once per
 * principle, only while `active` is true (e.g. while its sheet is open); the parent logs it.
 */
@Component({
  selector: 'crest-principles-deck',
  imports: [ButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-4' },
  template: `@if (current(); as p) {
      <div
        aria-live="polite"
        class="flex min-h-32 flex-col gap-2 rounded-2xl bg-sand p-5 text-on-sand"
      >
        <p class="font-serif text-xl leading-snug">{{ p.name }}</p>
        @if (p.description) {
          <p>{{ p.description }}</p>
        }
      </div>
    }
    @if (principles().length > 1) {
      <div class="flex items-center justify-between gap-3">
        <span class="text-sm text-muted">{{ index() + 1 }} of {{ principles().length }}</span>
        <button crest-button variant="ghost" icon="chevron-right" (click)="next()">Next</button>
      </div>
    }`,
})
export class PrinciplesDeckComponent {
  readonly principles = input.required<readonly Principle[]>();
  readonly active = input(true);
  readonly seen = output<string>();

  protected readonly index = signal(0);
  protected readonly current = computed(() => this.principles()[this.index()]);
  private readonly logged = new Set<string>();

  constructor() {
    effect(() => {
      const p = this.current();
      if (!p || !this.active() || this.logged.has(p.id)) return;
      this.logged.add(p.id);
      this.seen.emit(p.id);
    });
  }

  protected next(): void {
    this.index.update((i) => (i + 1) % this.principles().length);
  }
}
