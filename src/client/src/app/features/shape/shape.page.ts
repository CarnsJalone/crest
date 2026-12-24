import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { ShapeApi } from './shape-api';
import type { ShapeItem, ShapeKind } from '../../core/api/models';
import { useWideFooter } from '../../layout/footer-wide';
import { SETTINGS_ITEMS } from '../../layout/nav';
import { useTabs } from '../../layout/page-tabs';
import { PAGE_SETTINGS } from '../../shared/page';
import { AddRowComponent } from '../../shared/ui/add-row/add-row.component';
import { ButtonComponent } from '../../shared/ui/button/button.component';
import { CodeBlockComponent } from '../../shared/ui/code-block/code-block.component';
import { EmptyRowComponent } from '../../shared/ui/empty-row/empty-row.component';
import { FixBadgeComponent } from '../../shared/ui/fix-badge/fix-badge.component';
import { registerIcons } from '../../shared/ui/icon/icon-registry';
import { NAV_ICONS } from '../../shared/ui/icon/nav-icons';
import { ItemRowComponent } from '../../shared/ui/item-row/item-row.component';
import { LockBadgeComponent } from '../../shared/ui/lock-badge/lock-badge.component';
import { NoticeComponent } from '../../shared/ui/notice/notice.component';
import { OpenRowComponent } from '../../shared/ui/open-row/open-row.component';
import { PageHeaderComponent } from '../../shared/ui/page-header/page-header.component';
import { PageTabsComponent } from '../../shared/ui/page-tabs/page-tabs.component';
import { RowControlDirective } from '../../shared/ui/row/row-control.directive';
import { RowComponent } from '../../shared/ui/row/row.component';
import { SectionComponent } from '../../shared/ui/section/section.component';
import { SheetComponent } from '../../shared/ui/sheet/sheet.component';
import { StepRowComponent } from '../../shared/ui/step-row/step-row.component';
import { AddLinkSheetComponent } from './add-link/add-link-sheet.component';
import { splitStep } from './directions';
import { isReadOnly } from './origin';
import { ShapeStore } from './shape.store';

interface Section {
  kind: ShapeKind;
  title: string;
  blurb: string;
  add: string;
  sub: (i: ShapeItem) => string;
}

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
const linkCount = (i: ShapeItem) => (i.links ?? []).length;

const SECTIONS: readonly Section[] = [
  {
    kind: 'swell',
    title: 'Swells',
    blurb: 'What makes a wave rise.',
    add: 'Add a swell',
    sub: (i) => count(linkCount(i), 'break'),
  },
  {
    kind: 'break',
    title: 'Breaks',
    blurb: 'What a wave breaks on. One thing that helps.',
    add: 'Add a break',
    sub: (i) => (linkCount(i) ? count(linkCount(i), 'principle') : ''),
  },
  {
    kind: 'principle',
    title: 'Principles',
    blurb: 'An idea to hold on to.',
    add: 'Add a principle',
    sub: (i) => (i.data['scope'] === 'global' ? 'Shows everywhere' : 'Shows with its breaks'),
  },
];

const SCOPES = [
  { id: 'all', label: 'Everything' },
  { id: 'app', label: 'Only what I made here' },
] as const;

@Component({
  selector: 'crest-shape-page',
  imports: [
    AddLinkSheetComponent,
    AddRowComponent,
    ButtonComponent,
    CodeBlockComponent,
    EmptyRowComponent,
    FixBadgeComponent,
    ItemRowComponent,
    LockBadgeComponent,
    NoticeComponent,
    OpenRowComponent,
    PageHeaderComponent,
    PageTabsComponent,
    RouterLink,
    RowComponent,
    RowControlDirective,
    SectionComponent,
    SheetComponent,
    StepRowComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: PAGE_SETTINGS },
  template: `<crest-page-tabs [items]="tabs()" label="Settings" />
    <crest-page-header
      heading="Shape"
      sentence="Make your own swells, breaks and principles."
      [back]="{ to: '/settings', label: 'Settings' }"
      [inTabs]="true"
    >
      @if (overview.value()) {
        <a actions crest-button variant="ghost" [strong]="true" icon="waves" routerLink="map"
          >See the map</a
        >
      }
      @if (overview.value()) {
        <button actions crest-button variant="secondary" icon="download" (click)="openExport()">
          Bring it ashore
        </button>
      }
    </crest-page-header>

    @if (overview.value(); as o) {
      @if (!o.writable) {
        <crest-notice tone="problem">
          Saving is turned off on this server. You can look, but not change.
        </crest-notice>
      } @else if (o.mode === 'files') {
        <crest-notice tone="locked">
          <p>
            This app is set up from config files.
            @if (o.using_examples) {
              It is using the example files that come with it.
            }
            Items from your config files and the ones built into crest are locked. You can still add
            your own here and link them to any swell or break. They live in this app's database
            until you bring them ashore.
          </p>
        </crest-notice>
      } @else {
        <crest-notice>
          There are no config files, so what you make here is kept in the app, next to the items
          built into crest. Download it any time to keep it in files.
        </crest-notice>
      }
      @if (saved(); as s) {
        <crest-notice status>Saved {{ s }}.</crest-notice>
      }

      <div class="grid grid-cols-1 gap-7 lg:grid-cols-3 lg:items-start lg:gap-6">
        @for (s of sections; track s.kind) {
          <crest-section layout="card" [heading]="s.title" [description]="s.blurb">
            @if (store.items(s.kind).length === 0) {
              <crest-empty-row text="None yet. Add one to get started." />
            }
            <ul class="divide-y divide-line">
              @for (i of store.items(s.kind); track i.id) {
                <li [class.ring-2]="saved() === name(i)" [class.ring-primary]="saved() === name(i)">
                  <crest-item-row
                    [title]="name(i)"
                    [icon]="str(i, 'icon') || 'circle'"
                    [detail]="i.status === 'set_aside' ? '' : s.sub(i)"
                    [link]="[s.kind, i.id]"
                    [movable]="i.origin === 'app' && o.writable"
                    [first]="isEnd(s.kind, i, -1)"
                    [last]="isEnd(s.kind, i, 1)"
                    (moved)="store.move(s.kind, i.id, $event)"
                  >
                    @if (readOnly(i)) {
                      <crest-lock-badge [quiet]="true" [text]="badge(i)" />
                    }
                    @if (i.status === 'set_aside') {
                      <crest-fix-badge />
                    }
                  </crest-item-row>
                </li>
              }
            </ul>
            @if (o.writable) {
              @if (s.kind === 'swell') {
                <a crest-add-row [routerLink]="[s.kind, 'new']">{{ s.add }}</a>
              } @else {
                <button crest-add-row type="button" (click)="openAdd(s.kind)">{{ s.add }}</button>
              }
            }
          </crest-section>
        }
      </div>

      <crest-section heading="Greetings" description="What crest says when you open it.">
        <a
          crest-open-row
          [routerLink]="['crest', 'crest']"
          label="Name and greetings"
          [hint]="greetingCount()"
        >
          @if (o.items.crest.origin === 'file') {
            <crest-lock-badge [quiet]="true" text="From your files" />
          }
        </a>
      </crest-section>
    }
    @if (overview.error()) {
      <crest-notice tone="problem"
        >We couldn't load your config. Try again in a moment.</crest-notice
      >
    }

    <crest-add-link-sheet #addBreak target="break" mode="browse" />
    <crest-add-link-sheet #addPrinciple target="principle" mode="browse" />

    <crest-sheet
      #sheet
      [kit]="true"
      heading="Bring it ashore"
      [description]="summary()"
      (opened)="wanted.set(true)"
      (closed)="wanted.set(false)"
    >
      <div class="divide-y divide-line border-t border-line">
        @if (overview.value()?.mode === 'files') {
          <crest-row label="What to bring" [field]="true">
            <select
              crestRowControl
              [value]="scope()"
              (change)="setScope($any($event.target).value)"
            >
              @for (c of scopes; track c.id) {
                <option [value]="c.id">{{ c.label }}</option>
              }
            </select>
          </crest-row>
        }
        @if (exported.value(); as e) {
          <ol class="divide-y divide-line">
            @for (step of e.directions; track $index) {
              <li>
                @let parts = split(step);
                <crest-step-row [number]="$index + 1" [heading]="parts.text">
                  @if (parts.command) {
                    <crest-code-block [inline]="true" [text]="parts.command" label="Command" />
                  }
                </crest-step-row>
              </li>
            }
          </ol>
        } @else if (exported.error()) {
          <crest-notice tone="problem" class="m-4">
            We couldn't prepare the download. Try again in a moment.
          </crest-notice>
        } @else {
          <p class="p-4 text-muted">One moment…</p>
        }
      </div>
      <button sheetFoot crest-button variant="ghost" size="compact" (click)="sheet.close()">
        Close
      </button>
      @if (exported.value(); as e) {
        <a
          sheetFoot
          crest-button
          size="compact"
          icon="download"
          [href]="e.zip_url"
          download="crest-config.zip"
          aria-label="Download crest-config.zip"
        >
          Download
        </a>
      }
    </crest-sheet>`,
})
export class ShapePage {
  protected readonly readOnly = isReadOnly;
  protected readonly store = inject(ShapeStore);
  private readonly api = inject(ShapeApi);
  protected readonly overview = this.store.overview;
  protected readonly sections = SECTIONS;
  protected readonly split = splitStep;

  protected readonly tabs = useTabs(SETTINGS_ITEMS);

  constructor() {
    useWideFooter();
    registerIcons(NAV_ICONS);
  }

  /** The name of what was just saved, from `?saved=`. */
  readonly saved = input<string | undefined>();

  protected readonly sheet = viewChild.required<SheetComponent>('sheet');
  private readonly addBreak = viewChild.required<AddLinkSheetComponent>('addBreak');
  private readonly addPrinciple = viewChild.required<AddLinkSheetComponent>('addPrinciple');
  protected readonly wanted = signal(false);
  protected readonly scopes = SCOPES;
  protected readonly scope = signal<'all' | 'app'>('all');
  protected readonly exported = rxResource({
    params: () => (this.wanted() ? this.scope() : undefined),
    stream: ({ params }) => this.api.shapeExport(params),
  });

  /** "Add a break" / "Add a principle": pick one you have, or make a new one. */
  protected openAdd(kind: ShapeKind): void {
    (kind === 'break' ? this.addBreak() : this.addPrinciple()).open();
  }

  protected openExport(): void {
    this.scope.set('all');
    this.sheet().open();
  }

  /** The select offers two; anything else means everything. */
  protected setScope(id: string): void {
    this.scope.set(id === 'app' ? 'app' : 'all');
  }

  protected readonly summary = computed(() => {
    const e = this.exported.value();
    if (!e) return '';
    const what = e.scope === 'app' ? 'What you made here' : 'Your whole config';
    const n = e.files.length;
    return `${what}, ready as files. ${n} ${n === 1 ? 'file' : 'files'} in one zip.`;
  });

  protected readonly greetingCount = computed(() => {
    const g = this.overview.value()?.items.crest.data['greetings'];
    const n = Array.isArray(g) ? g.length : 0;
    return `${n} ${n === 1 ? 'greeting' : 'greetings'}`;
  });

  protected badge(i: ShapeItem): string {
    return i.origin === 'builtin' ? 'Built in' : 'From your files';
  }

  /** Arrows move your own items among themselves, so the ends are the first and last of yours. */
  protected isEnd(kind: ShapeKind, i: ShapeItem, side: -1 | 1): boolean {
    const mine = this.store.items(kind).filter((x) => x.origin === 'app');
    return mine[side === -1 ? 0 : mine.length - 1]?.id === i.id;
  }

  protected name(i: ShapeItem): string {
    return String(i.data['name'] ?? i.id);
  }

  protected str(i: ShapeItem, key: string): string {
    return String(i.data[key] ?? '');
  }
}
