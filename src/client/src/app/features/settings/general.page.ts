import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { useWideFooter } from '../../layout/footer-wide';
import { SETTINGS_ITEMS } from '../../layout/nav';
import { useTabs } from '../../layout/page-tabs';
import { PAGE_SETTINGS } from '../../shared/page';
import { NoticeComponent } from '../../shared/ui/notice/notice.component';
import { PageHeaderComponent } from '../../shared/ui/page-header/page-header.component';
import { PageTabsComponent } from '../../shared/ui/page-tabs/page-tabs.component';
import { RowComponent } from '../../shared/ui/row/row.component';
import { SaveRowComponent } from '../../shared/ui/save-row/save-row.component';
import { SectionComponent } from '../../shared/ui/section/section.component';
import { TextFieldComponent } from '../../shared/ui/text-field/text-field.component';
import { BREAK_MINUTES, CHECK_BACK_MINUTES, GeneralStore } from './general.store';

/** `/settings/general`: the default break timer and when crest checks back in. */
@Component({
  selector: 'crest-general-page',
  imports: [
    NoticeComponent,
    PageHeaderComponent,
    PageTabsComponent,
    RowComponent,
    SaveRowComponent,
    SectionComponent,
    TextFieldComponent,
  ],
  providers: [GeneralStore],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: PAGE_SETTINGS },
  template: `<crest-page-tabs [items]="tabs()" label="Settings" />
    <crest-page-header
      heading="General"
      sentence="The defaults every wave starts with."
      [back]="{ to: '/settings', label: 'Settings' }"
      [inTabs]="true"
    />
    @if (store.overview.value()) {
      @if (store.savingOff()) {
        <crest-notice tone="locked">Saving is turned off on this server.</crest-notice>
      } @else if (store.locked()) {
        <crest-notice tone="locked">
          <p>
            These come from <code>crest.yaml</code> in your config files. Change them there; they
            show up here after a restart.
          </p>
        </crest-notice>
      }
      @if (store.error(); as e) {
        @if (!store.issues().length) {
          <crest-notice tone="problem">{{ e.message }}</crest-notice>
        }
      }
      <form (submit)="$event.preventDefault(); save()">
        <crest-section
          heading="Timing"
          description="How long a break runs, and when crest checks back in. Everyone here shares these."
        >
          <crest-row
            label="Default break timer"
            hint="Minutes. A break can set its own, and you can add time while it runs."
            [problem]="store.messages('/break_minutes').join(' ')"
            [field]="true"
          >
            <crest-text-field
              bare
              [disabled]="store.locked()"
              [value]="breakMinutes()"
              (valueChange)="breakMinutes.set($event)"
            />
          </crest-row>
          <crest-row
            label="Check back after"
            hint="Minutes a wave can sit open before crest asks how it's going."
            [problem]="store.messages('/check_back_minutes').join(' ')"
            [field]="true"
          >
            <crest-text-field
              bare
              [disabled]="store.locked()"
              [value]="checkBack()"
              (valueChange)="checkBack.set($event)"
            />
          </crest-row>
          @if (!store.locked()) {
            <crest-save-row
              [dirty]="dirty()"
              [busy]="store.busy()"
              [saved]="store.saved()"
              (undo)="undo()"
            />
          }
        </crest-section>
      </form>
    }`,
})
export class GeneralPage {
  protected readonly store = inject(GeneralStore);
  protected readonly breakMinutes = signal('');
  protected readonly checkBack = signal('');
  private loaded = false;
  protected readonly tabs = useTabs(SETTINGS_ITEMS);
  protected readonly dirty = computed(
    () =>
      this.breakMinutes() !== String(this.store.breakMinutes()) ||
      this.checkBack() !== String(this.store.checkBackMinutes()),
  );

  constructor() {
    useWideFooter();
    effect(() => {
      if (!this.store.overview.value() || this.loaded) return;
      const b = this.store.breakMinutes();
      const c = this.store.checkBackMinutes();
      untracked(() => {
        this.breakMinutes.set(String(b));
        this.checkBack.set(String(c));
        this.loaded = true;
      });
    });
  }

  protected undo(): void {
    this.breakMinutes.set(String(this.store.breakMinutes()));
    this.checkBack.set(String(this.store.checkBackMinutes()));
  }

  protected save(): void {
    // A blank or nonsense entry falls back to the default; the server still has the last word.
    const num = (v: string, fallback: number) => {
      const n = Math.trunc(Number(v));
      return Number.isFinite(n) && v.trim() !== '' ? n : fallback;
    };
    void this.store.save(
      num(this.breakMinutes(), BREAK_MINUTES.fallback),
      num(this.checkBack(), CHECK_BACK_MINUTES.fallback),
    );
  }
}
