import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** One numbered step of setup help. */
@Component({
  selector: 'crest-step-row',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex gap-4 p-4 @xl:px-6' },
  template: `<span
      class="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary-soft text-sm font-semibold text-on-primary-soft"
      aria-hidden="true"
      >{{ number() }}</span
    >
    <div class="flex min-w-0 flex-1 flex-col gap-2 wrap-break-word">
      <h3 class="font-sans font-semibold">{{ heading() }}</h3>
      <ng-content />
    </div>`,
})
export class StepRowComponent {
  readonly number = input.required<number>();
  readonly heading = input.required<string>();
}
