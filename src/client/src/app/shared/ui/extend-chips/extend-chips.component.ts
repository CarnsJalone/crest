import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

/** The extra time a person can add to a running break (the API accepts exactly these). */
export type ExtendMinutes = 1 | 3 | 5 | 10;
export const EXTEND_CHOICES: readonly ExtendMinutes[] = [1, 3, 5, 10];

/** "+1 min", "+3 min", ...: small, thumb-sized buttons for adding time. */
@Component({
  selector: 'crest-extend-chips',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div role="group" [attr.aria-label]="label()" class="flex flex-col gap-2">
    <span class="text-sm font-medium text-muted">{{ label() }}</span>
    <div class="grid grid-cols-4 gap-2">
      @for (m of choices(); track m) {
        <button
          type="button"
          class="tap rounded-xl border border-line-strong bg-surface text-base font-semibold text-ink disabled:opacity-50"
          [disabled]="disabled()"
          [attr.aria-label]="'Add ' + m + (m === 1 ? ' minute' : ' minutes')"
          (click)="picked.emit(m)"
        >
          +{{ m }} min
        </button>
      }
    </div>
  </div>`,
})
export class ExtendChipsComponent {
  readonly choices = input<readonly ExtendMinutes[]>(EXTEND_CHOICES);
  readonly label = input('Need more time?');
  readonly disabled = input(false);
  readonly picked = output<ExtendMinutes>();
}
