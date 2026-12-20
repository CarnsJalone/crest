import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';

/** An on/off setting with its label; the whole row is the tap target. */
@Component({
  selector: 'crest-switch',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `<button
    type="button"
    role="switch"
    class="tap flex w-full items-center justify-between gap-4 rounded-xl border border-line-strong bg-surface px-4 py-2 text-left"
    [attr.aria-checked]="checked()"
    (click)="checked.set(!checked())"
  >
    <span class="flex flex-col">
      <span class="font-semibold">{{ label() }}</span>
      @if (hint()) {
        <span class="text-sm text-muted">{{ hint() }}</span>
      }
    </span>
    <span
      class="relative h-7 w-12 shrink-0 rounded-full border border-line-strong transition-colors"
      [class]="checked() ? 'bg-primary' : 'bg-raised'"
      aria-hidden="true"
    >
      <span
        class="absolute top-0.5 left-0.5 size-5 rounded-full transition-transform"
        [class]="checked() ? 'translate-x-5 bg-on-primary' : 'bg-ink'"
      ></span>
    </span>
  </button>`,
})
export class SwitchComponent {
  readonly label = input.required<string>();
  readonly hint = input('');
  readonly checked = model(false);
}
