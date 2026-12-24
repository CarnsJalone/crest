import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthHorizonComponent } from '../auth/auth-horizon.component';
import { PageTitleComponent } from '../../shared/ui/page-title/page-title.component';
import { registerIcons } from '../../shared/ui/icon/icon-registry';
import { NAV_ICONS } from '../../shared/ui/icon/nav-icons';
import { ButtonComponent } from '../../shared/ui/button/button.component';

@Component({
  selector: 'crest-not-found',
  imports: [AuthHorizonComponent, RouterLink, PageTitleComponent, ButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex min-h-dvh flex-col justify-center px-4' },
  template: `<main id="main" class="mx-auto flex w-full max-w-140 flex-col items-start gap-8">
    <crest-auth-horizon class="w-full" />
    <crest-page-title>We couldn't find that page.</crest-page-title>
    <a crest-button routerLink="/" icon="nav-home">Back home</a>
  </main>`,
})
export class NotFoundComponent {
  constructor() {
    registerIcons(NAV_ICONS);
  }
}
