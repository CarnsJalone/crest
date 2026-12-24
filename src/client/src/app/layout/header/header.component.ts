import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AvatarComponent } from '../../shared/ui/avatar/avatar.component';
import { ThemeToggleComponent } from '../../shared/ui/theme-toggle/theme-toggle.component';

/** The phone's top bar: your account, the way home, and the theme. */
@Component({
  selector: 'crest-header',
  imports: [RouterLink, AvatarComponent, ThemeToggleComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block h-14 border-b border-line bg-bg lg:hidden' },
  template: `<div class="gutter flex h-full items-center gap-3">
    <a
      routerLink="/settings/account"
      [attr.aria-label]="'Account, ' + name()"
      class="tap -m-1 flex items-center justify-center rounded-full"
    >
      <crest-avatar [name]="name()" />
    </a>
    <a routerLink="/" class="tap flex items-center rounded-xl font-serif text-xl font-semibold"
      >crest</a
    >
    <crest-theme-toggle class="-mr-3 ml-auto flex" />
  </div>`,
})
export class HeaderComponent {
  readonly name = input.required<string>();
}
