import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ThemeToggleComponent } from '../../shared/ui/theme-toggle/theme-toggle.component';

@Component({
  selector: 'crest-header',
  imports: [RouterLink, ThemeToggleComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block border-b border-line bg-bg lg:hidden' },
  template: `<div class="gutter flex h-14 items-center justify-between">
    <a
      routerLink="/"
      class="tap flex items-center gap-2 rounded-xl font-serif text-xl font-semibold"
      >crest</a
    >
    <crest-theme-toggle />
  </div>`,
})
export class HeaderComponent {}
