import { ChangeDetectionStrategy, Component, computed, inject, viewChild } from '@angular/core';
import type { Note } from '../../core/api/models';
import { useWideFooter } from '../../layout/footer-wide';
import { SUPPORT_ITEMS } from '../../layout/nav';
import { useTabs } from '../../layout/page-tabs';
import { PAGE_SETTINGS } from '../../shared/page';
import { EmptyRowComponent } from '../../shared/ui/empty-row/empty-row.component';
import { NoteRowComponent } from '../../shared/ui/note-row/note-row.component';
import { NoticeComponent } from '../../shared/ui/notice/notice.component';
import { PageHeaderComponent } from '../../shared/ui/page-header/page-header.component';
import { PageTabsComponent } from '../../shared/ui/page-tabs/page-tabs.component';
import { SectionComponent } from '../../shared/ui/section/section.component';
import { NoteSheetComponent } from './note-sheet.component';
import { NotesStore } from './notes.store';

interface Group {
  readonly key: string;
  readonly heading: string;
  readonly description: string;
  readonly notes: readonly Note[];
}

/** A section per swell, in the order of its newest note; notes with no swell go last. */
function groups(notes: readonly Note[]): Group[] {
  const bySwell = new Map<string, Note[]>();
  const loose: Note[] = [];
  for (const note of notes) {
    if (note.swell_id === null) loose.push(note);
    else bySwell.set(note.swell_id, [...(bySwell.get(note.swell_id) ?? []), note]);
  }
  const sections = [...bySwell].map(([key, list], i) => ({
    key,
    heading: list[0]!.swell_name ?? key,
    description: i === 0 ? 'The newest three show with this swell.' : 'Only you can see these.',
    notes: list,
  }));
  if (loose.length) {
    sections.push({ key: '', heading: 'No swell', description: 'Kept here only.', notes: loose });
  }
  return sections;
}

/** Support › Returning Notes: everything they told themselves to try. */
@Component({
  selector: 'crest-notes-page',
  imports: [
    EmptyRowComponent,
    NoteRowComponent,
    NoteSheetComponent,
    NoticeComponent,
    PageHeaderComponent,
    PageTabsComponent,
    SectionComponent,
  ],
  providers: [NotesStore],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: PAGE_SETTINGS },
  template: `<crest-page-tabs [items]="tabs()" label="Support" />
    <crest-page-header
      heading="Returning Notes"
      sentence="What you told yourself to try."
      [back]="{ to: '/support', label: 'Support' }"
      [inTabs]="true"
    />
    @if (store.error(); as e) {
      <crest-notice tone="problem">{{ e }}</crest-notice>
    }
    @if (store.notes(); as notes) {
      @if (!notes.length) {
        <crest-section heading="Your notes" layout="full" [hideHeading]="true">
          <crest-empty-row text="Nothing here yet. A note you leave after a wave shows up here." />
        </crest-section>
      }
      @for (group of sections(); track group.key) {
        <crest-section [heading]="group.heading" [description]="group.description">
          @for (note of group.notes; track note.id) {
            <crest-note-row [note]="note" (edit)="sheet().open(note)" />
          }
        </crest-section>
      }
    }
    <crest-note-sheet />`,
})
export class NotesPage {
  protected readonly store = inject(NotesStore);
  protected readonly tabs = useTabs(SUPPORT_ITEMS);
  protected readonly sheet = viewChild.required(NoteSheetComponent);
  protected readonly sections = computed(() => groups(this.store.notes() ?? []));

  constructor() {
    useWideFooter();
    void this.store.load();
  }
}
