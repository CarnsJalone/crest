import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ThemeService } from '../../../core/theme.service';
import { IconComponent } from '../icon/icon.component';

@Component({
  selector: 'crest-theme-toggle',
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<button
    type="button"
    class="tap flex items-center justify-center rounded-full text-muted"
    aria-label="Dark theme"
    [attr.aria-pressed]="theme.isDark()"
    (click)="theme.toggle()"
  >
    <crest-icon [name]="theme.isDark() ? 'sun' : 'moon'" />
  </button>`,
})
export class ThemeToggleComponent {
  protected readonly theme = inject(ThemeService);
}
