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
    <crest-icon [name]="theme.isDark() ? 'sun' : 'moon'" />
    @if (labelled()) {
      <span class="rail-label overflow-hidden whitespace-nowrap">Dark theme</span>
    }
  </button>`,
})
export class ThemeToggleComponent {
  /** Icon plus visible text, for rows. Used in the desktop rail, which fades the text in (`rail-label`). */
  readonly labelled = input(false);
  protected readonly classes = computed(() =>
    this.labelled()
      ? 'tap flex w-full items-center gap-3 rounded-xl px-3 font-medium text-muted'
      : 'tap flex items-center justify-center rounded-full text-muted',
  );
  protected readonly theme = inject(ThemeService);
}
