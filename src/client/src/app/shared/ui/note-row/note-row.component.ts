import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import type { Note } from '../../../core/api/models';
import { noteMeta } from '../../note-meta';
import { ButtonComponent } from '../button/button.component';

/** One note on the Returning Notes page. A hidden one is muted and says so. */
@Component({
  selector: 'crest-note-row',
  imports: [ButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `<div class="flex items-center gap-4 p-4 @xl:px-6">
    <div class="flex min-w-0 flex-1 flex-col gap-0.5 wrap-break-word">
      <p class="whitespace-pre-line" [class.text-muted]="note().hidden">{{ note().text }}</p>
      <span class="text-sm text-muted">{{ meta(note()) }}</span>
    </div>
    <button
      crest-button
      type="button"
      variant="ghost"
      size="compact"
      class="shrink-0"
      [attr.aria-label]="'Edit: ' + note().text"
      (click)="edit.emit()"
    >
      Edit
    </button>
  </div>`,
})
export class NoteRowComponent {
  readonly note = input.required<Note>();
  readonly edit = output<void>();
  protected readonly meta = noteMeta;
}
