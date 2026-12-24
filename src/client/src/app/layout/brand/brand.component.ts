import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IconComponent } from '../../shared/ui/icon/icon.component';

/** The crest mark as a link home: waves icon plus the name in the serif. */
@Component({
  selector: 'crest-brand',
  imports: [IconComponent, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `<a
    routerLink="/"
    aria-label="crest, home"
    class="tap flex items-center gap-3 rounded-xl px-3 font-serif text-xl font-semibold"
  >
    <crest-icon name="waves" class="text-primary" />
    <span>crest</span>
  </a>`,
})
export class BrandComponent {}
