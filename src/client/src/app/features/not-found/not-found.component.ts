import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PageTitleComponent } from '../../shared/ui/page-title/page-title.component';
import { ButtonComponent } from '../../shared/ui/button/button.component';

@Component({
  selector: 'crest-not-found',
  imports: [RouterLink, PageTitleComponent, ButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'shell flex min-h-dvh flex-col justify-center gap-6' },
  template: `<main id="main" class="flex flex-col gap-6">
    <crest-page-title>We couldn't find that page.</crest-page-title>
    <a crest-button routerLink="/" icon="house">Back home</a>
  </main>`,
})
export class NotFoundComponent {}
