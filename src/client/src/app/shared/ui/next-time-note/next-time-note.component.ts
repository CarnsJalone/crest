import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';
import type { Choice } from '../choice-list/choice-list.component';
import { SelectFieldComponent } from '../select-field/select-field.component';

let next = 0;

/**
 * "What might help next time?": a note to self, with a swell picker when the wave has none.
 * Presentational only; the caption says where the note will come back.
 */
@Component({
  selector: 'crest-next-time-note',
  imports: [SelectFieldComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-4' },
  template: `@if (askSwell()) {
      <crest-select-field
        label="Which swell was it? (optional)"
        placeholder="Choose a swell"
        [options]="options()"
        [(value)]="swell"
      />
    }
    <div class="flex flex-col gap-2">
      <label class="font-semibold" [for]="id">What might help next time?</label>
      <span class="text-sm text-muted" [id]="id + '-hint'">{{ hint() }}</span>
      <textarea
        class="field h-24 w-full resize-y"
        maxlength="2000"
        [id]="id"
        [attr.aria-describedby]="id + '-hint ' + id + '-caption'"
        [value]="text()"
        (input)="text.set($any($event.target).value)"
      ></textarea>
      <p class="text-sm text-muted" [id]="id + '-caption'">
        {{
          known()
            ? 'Only you see this. It comes back with this swell.'
            : 'Without a swell, it is kept on your notes page only.'
        }}
      </p>
    </div>`,
})
export class NextTimeNoteComponent {
  readonly hint = input.required<string>();
  readonly text = model('');
  /** Ask which swell it was; otherwise `swellKnown` says whether there is one. */
  readonly askSwell = input(false);
  readonly options = input<readonly Choice[]>([]);
  readonly swell = model<string | null>(null);
  readonly swellKnown = input(false);

  protected readonly known = computed(() =>
    this.askSwell() ? this.swell() !== null : this.swellKnown(),
  );
  protected readonly id = `crest-note-${next++}`;
}
