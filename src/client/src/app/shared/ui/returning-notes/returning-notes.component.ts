import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { Note } from '../../../core/api/models';
import { noteMeta } from '../../note-meta';

/** "From last time": what they told themselves about this swell, above the breaks. */
@Component({
  selector: 'crest-returning-notes',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block rounded-2xl border border-line bg-surface p-4' },
  template: `<h2 class="text-lg font-semibold">From last time</h2>
    <ul class="mt-3 flex flex-col gap-3">
      @for (note of notes(); track note.id) {
        <li class="flex flex-col gap-0.5">
          <p class="whitespace-pre-line wrap-break-word">{{ note.text }}</p>
          <div class="flex min-h-8 items-center justify-between gap-4">
            <span class="text-[0.8125rem] text-muted">{{ meta(note) }}</span>
            <button
              type="button"
              class="-my-1.5 -mr-2 min-h-11 min-w-12 shrink-0 rounded-lg px-2 text-right text-[0.8125rem] font-medium text-primary"
              [attr.aria-label]="'Hide: ' + note.text"
              (click)="hide.emit(note.id)"
            >
              Hide
            </button>
          </div>
        </li>
      }
    </ul>
    <a
      routerLink="/support/notes"
      class="mt-1 -mb-2.5 inline-flex min-h-11 min-w-12 items-center rounded-lg text-sm font-medium text-primary"
      >All notes</a
    >`,
})
export class ReturningNotesComponent {
  readonly notes = input.required<readonly Note[]>();
  readonly hide = output<string>();
  protected readonly meta = noteMeta;
}
