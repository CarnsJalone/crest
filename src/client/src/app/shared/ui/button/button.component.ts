import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { IconComponent } from '../icon/icon.component';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'slip';

const TONES: Record<ButtonVariant, string> = {
  primary: 'bg-primary text-on-primary shadow-sm',
  secondary: 'bg-primary-soft text-on-primary-soft',
  ghost: 'bg-transparent text-ink border border-line',
  slip: 'bg-coral-soft text-on-coral-soft',
};

/**
 * At least 48px tall; `compact` (in a row or a pop-up's foot) is 40, still 48 to a finger. Use on a
 * native element: `<button crest-button>` or `<a crest-button>`.
 */
@Component({
  selector: 'button[crest-button], a[crest-button]',
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class]': 'classes()', '[attr.data-compact]': "size() === 'compact' ? '' : null" },
  template: `@if (icon()) {
      <crest-icon [name]="icon()" [size]="size() === 'compact' ? 18 : 20" />
    }
    <span><ng-content /></span>`,
})
export class ButtonComponent {
  readonly variant = input<ButtonVariant>('primary');
  readonly icon = input('');
  readonly full = input(false);

  readonly size = input<'regular' | 'compact'>('regular');
  /** A ghost with the darker line, for the settings pages. Compact ghosts always have it. */
  readonly strong = input(false);

  protected readonly classes = computed(() => {
    const compact = this.size() === 'compact';
    const strong = this.variant() === 'ghost' && (compact || this.strong());
    return (
      'inline-flex items-center justify-center gap-2 font-semibold select-none disabled:opacity-50 ' +
      (compact
        ? 'min-h-10 min-w-12 rounded-xl px-4 text-sm transition-transform duration-100 active:scale-[0.98] pointer-coarse:min-h-12 '
        : 'tap rounded-2xl px-5 py-3 text-base ') +
      (strong ? 'border border-line-strong bg-transparent text-ink' : TONES[this.variant()]) +
      (this.full() ? ' w-full' : '')
    );
  });
}
