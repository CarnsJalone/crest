import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

export type SectionLayout = 'split' | 'full' | 'card';

let next = 0;

/** A heading and one panel of rows. `split` puts the heading beside the panel from `lg`. */
@Component({
  selector: 'crest-section',
  imports: [NgTemplateOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class]': 'host()' },
  template: `<ng-template #words>
      <div
        class="flex min-w-0 flex-col gap-1 wrap-break-word"
        [class]="layout() === 'card' ? 'border-b border-line p-4' : ''"
      >
        <h2 class="text-xl leading-7 font-semibold" [class.sr-only]="hideHeading()" [id]="id">
          {{ heading() }}
        </h2>
        @if (description()) {
          <p class="text-sm text-muted">{{ description() }}</p>
        }
      </div>
    </ng-template>
    @if (layout() !== 'card') {
      <ng-container *ngTemplateOutlet="words" />
    }
    <div
      class="@container min-w-0 overflow-hidden rounded-2xl border border-line bg-surface"
      [class.lg:self-start]="layout() === 'split'"
    >
      @if (layout() === 'card') {
        <ng-container *ngTemplateOutlet="words" />
      }
      <div class="kit-panel divide-y divide-line">
        <ng-content />
      </div>
    </div>`,
})
export class SectionComponent {
  readonly heading = input.required<string>();
  readonly description = input('');
  readonly layout = input<SectionLayout>('split');
  /** Keep the heading for screen readers only (a hub's single panel). */
  readonly hideHeading = input(false);

  protected readonly id = `crest-section-${next++}`;
  protected readonly host = computed(
    () =>
      ({
        split:
          'flex flex-col gap-3 lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-10 xl:grid-cols-[20rem_minmax(0,1fr)]',
        full: 'flex flex-col gap-3 lg:gap-4',
        card: 'flex flex-col',
      })[this.layout()],
  );
}
