import { ChangeDetectionStrategy, Component, inject, computed, input } from '@angular/core';
import { ThemeService } from '../../../core/theme.service';
import { IconComponent } from '../icon/icon.component';

@Component({
  selector: 'crest-theme-toggle',
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<button
    type="button"
    [class]="classes()"
    [attr.aria-label]="labelled() ? null : 'Dark theme'"
    [attr.aria-pressed]="theme.isDark()"
    (click)="theme.toggle()"
  >
    <crest-icon name="nav-theme" />
    @if (labelled()) {
      <span class="rail-label overflow-hidden whitespace-nowrap">Dark theme</span>
    }
  </button>`,
})
export class ThemeToggleComponent {
  /** Icon plus visible text, as a menu row. Used in the side menu, which fades the text in (`rail-label`). */
  readonly labelled = input(false);
  protected readonly classes = computed(() =>
    this.labelled()
      ? 'menu-row w-full'
      : 'tap flex items-center justify-center rounded-full text-ink',
  );
  protected readonly theme = inject(ThemeService);
}
