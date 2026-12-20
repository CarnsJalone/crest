import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { IconComponent } from '../icon/icon.component';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'slip';

const TONES: Record<ButtonVariant, string> = {
  primary: 'bg-primary text-on-primary shadow-sm',
  secondary: 'bg-primary-soft text-on-primary-soft',
  ghost: 'bg-transparent text-ink border border-line',
  slip: 'bg-coral-soft text-on-coral-soft',
};

/** Always at least 48px tall. Use on a native element: `<button crest-button>` or `<a crest-button>`. */
@Component({
  selector: 'button[crest-button], a[crest-button]',
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class]': 'classes()' },
  template: `@if (icon()) {
      <crest-icon [name]="icon()" [size]="20" />
    }
    <span><ng-content /></span>`,
})
export class ButtonComponent {
  readonly variant = input<ButtonVariant>('primary');
  readonly icon = input('');
  readonly full = input(false);

  protected readonly classes = computed(
    () =>
      'tap inline-flex items-center justify-center gap-2 rounded-2xl px-5 py-3 text-base font-semibold disabled:opacity-50 ' +
      TONES[this.variant()] +
      (this.full() ? ' w-full' : ''),
  );
}
