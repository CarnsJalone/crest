import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import type { Note } from '../../core/api/models';
import { noteDate } from '../../shared/note-meta';
import { ButtonComponent } from '../../shared/ui/button/button.component';
import { NoticeComponent } from '../../shared/ui/notice/notice.component';
import { RowControlDirective } from '../../shared/ui/row/row-control.directive';
import { RowComponent } from '../../shared/ui/row/row.component';
import { SheetComponent } from '../../shared/ui/sheet/sheet.component';
import { SwitchComponent } from '../../shared/ui/switch/switch.component';
import { NotesStore } from './notes.store';

/** "Edit note". */
@Component({
  selector: 'crest-note-sheet',
  imports: [
    ButtonComponent,
    NoticeComponent,
    RowComponent,
    RowControlDirective,
    SheetComponent,
    SwitchComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<crest-sheet #sheet [kit]="true" heading="Edit note" (closed)="left()">
    <form id="note-form" class="divide-y divide-line border-t border-line" (submit)="save($event)">
      @if (problem(); as e) {
        <div class="p-4">
          <crest-notice tone="problem">{{ e }}</crest-notice>
        </div>
      }
      <crest-row label="Your note" [hint]="about()" [field]="true">
        <textarea
          crestRowControl
          rows="3"
          maxlength="2000"
          [value]="text()"
          (input)="text.set($any($event.target).value)"
        ></textarea>
      </crest-row>
      @if (note()?.swell_id) {
        <crest-row label="Show with this swell" hint="Off keeps it on this page only.">
          <crest-switch bare [checked]="shown()" (asked)="shown.set($event)" />
        </crest-row>
      }
      <crest-row label="Delete note" hint="It won't come back.">
        <button
          crest-button
          type="button"
          variant="ghost"
          size="compact"
          [disabled]="store.busy()"
          (click)="remove()"
        >
          Delete
        </button>
      </crest-row>
    </form>
    <button sheetFoot crest-button type="button" variant="ghost" size="compact" (click)="close()">
      Cancel
    </button>
    <button
      sheetFoot
      crest-button
      size="compact"
      type="submit"
      form="note-form"
      [disabled]="!text().trim() || store.busy()"
    >
      Save
    </button>
  </crest-sheet>`,
})
export class NoteSheetComponent {
  protected readonly store = inject(NotesStore);
  private readonly sheet = viewChild.required<SheetComponent>('sheet');

  protected readonly note = signal<Note | null>(null);
  protected readonly text = signal('');
  protected readonly shown = signal(true);
  protected readonly problem = signal('');
  /** Which opening of the sheet this is; a slow write must not act on a later one. */
  private opening = 0;

  protected readonly about = computed(() => {
    const note = this.note();
    if (!note) return '';
    const date = noteDate(note.created_at);
    return note.swell_name ? `${note.swell_name} · ${date}` : date;
  });

  open(note: Note): void {
    this.opening++;
    this.problem.set('');
    this.store.error.set('');
    this.note.set(note);
    this.text.set(note.text);
    this.shown.set(!note.hidden);
    this.sheet().open();
  }

  protected close(): void {
    this.left();
    this.sheet().close();
  }

  protected left(): void {
    this.opening++;
    this.problem.set('');
  }

  protected async save(event: Event): Promise<void> {
    event.preventDefault();
    const note = this.note();
    if (!note || !this.text().trim() || this.store.busy()) return;
    const body = { text: this.text(), hidden: !this.shown() };
    await this.finish(() => this.store.update(note.id, body));
  }

  protected async remove(): Promise<void> {
    const note = this.note();
    if (note) await this.finish(() => this.store.remove(note.id));
  }

  private async finish(write: () => Promise<string>): Promise<void> {
    const opening = this.opening;
    const problem = await write();
    if (opening !== this.opening) {
      // They have moved on: the page says it, not another note's sheet.
      if (problem) this.store.error.set(problem);
    } else if (problem) this.problem.set(problem);
    else this.close();
  }
}
