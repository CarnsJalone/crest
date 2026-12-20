import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ThemeToggleComponent } from '../../shared/ui/theme-toggle/theme-toggle.component';

@Component({
  selector: 'crest-header',
  imports: [RouterLink, ThemeToggleComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block border-b border-line bg-bg' },
  template: `<div class="mx-auto flex w-full max-w-5xl items-center justify-between px-4 py-1">
    <a
      routerLink="/"
      class="tap flex items-center gap-2 rounded-xl font-serif text-xl font-semibold"
      >crest</a
    >
    <crest-theme-toggle />
  </div>`,
})
export class HeaderComponent {}
