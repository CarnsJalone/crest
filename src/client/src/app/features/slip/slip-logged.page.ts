import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { BottomBarComponent } from '../../shared/ui/bottom-bar/bottom-bar.component';
import { ButtonComponent } from '../../shared/ui/button/button.component';
import { PageTitleComponent } from '../../shared/ui/page-title/page-title.component';
import { PAGE } from '../../shared/page';

@Component({
  selector: 'crest-slip-logged-page',
  imports: [BottomBarComponent, ButtonComponent, PageTitleComponent, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: PAGE },
  template: `<div class="mt-10 flex flex-col gap-4">
      <crest-page-title>Logged.</crest-page-title>
      <p class="text-lg">You noticed, you were honest, and you're still here. That's the work.</p>
      <a href="tel:988" class="w-fit text-muted underline underline-offset-4">
        Need to talk to someone? Call or text 988
      </a>
    </div>
    <crest-bottom-bar>
      <a crest-button routerLink="/" [full]="true">Back home</a>
    </crest-bottom-bar>`,
})
export class SlipLoggedPage {}
