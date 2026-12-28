import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ButtonComponent } from '../../../shared/ui/button/button.component';
import { count } from '../words';
import { CARD } from './card';

/** The notes left for next time: how many, and the way to them. */
@Component({
  selector: 'crest-notes-card',
  imports: [ButtonComponent, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: CARD },
  template: `<h2 class="text-xl font-semibold">Returning Notes</h2>
    @if (notes()) {
      <p>You left yourself {{ many(notes()) }} for next time.</p>
      <a crest-button variant="ghost" [strong]="true" class="lg:w-fit" routerLink="/support/notes">
        Read my notes
      </a>
    } @else {
      <p>A note you leave after a wave is kept for next time.</p>
    }`,
})
export class NotesCardComponent {
  readonly notes = input.required<number>();
  protected readonly many = (n: number) => count(n, 'note');
}
