import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/** A big number with a plain-language label (e.g. waves ridden). */
@Component({
  selector: 'crest-stat',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class]': 'classes()' },
  template: `<span class="font-serif text-4xl font-semibold tabular-nums">{{ value() }}</span>
    <span class="font-medium">{{ label() }}</span>`,
})
export class StatComponent {
  readonly value = input.required<string | number>();
  readonly label = input.required<string>();
  readonly tone = input<'sand' | 'plain'>('sand');

  protected readonly classes = computed(
    () =>
      'flex flex-col gap-1 rounded-2xl p-4 ' +
      (this.tone() === 'sand' ? 'bg-sand text-on-sand' : 'bg-surface border border-line'),
  );
}
