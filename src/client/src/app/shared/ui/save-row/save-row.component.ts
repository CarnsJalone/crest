import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { ButtonComponent } from '../button/button.component';

/** The foot of a panel of fields. Put it inside a form: Save submits it. */
@Component({
  selector: 'crest-save-row',
  imports: [ButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex items-center justify-between gap-4 bg-raised p-4 lg:px-6 lg:py-3' },
  template: `<span class="min-w-0 text-sm text-muted" role="status">{{
      dirty() ? 'Not saved yet' : saved() ? 'Saved.' : 'Nothing to save'
    }}</span>
    <div class="flex shrink-0 gap-2">
      @if (dirty() && undoable()) {
        <button crest-button type="button" variant="ghost" size="compact" (click)="undo.emit()">
          Undo
        </button>
      }
      <button crest-button type="submit" size="compact" [disabled]="!dirty() || busy()">
        {{ label() }}
      </button>
    </div>`,
})
export class SaveRowComponent {
  readonly dirty = input.required<boolean>();
  readonly busy = input(false);
  readonly saved = input(false);
  readonly undoable = input(true);
  readonly label = input('Save');
  readonly undo = output<void>();
}
