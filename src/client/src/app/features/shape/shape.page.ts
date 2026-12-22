import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { ShapeApi } from './shape-api';
import type { ShapeItem, ShapeKind } from '../../core/api/models';
import { PAGE_WIDE } from '../../shared/page';
import { AlertComponent } from '../../shared/ui/alert/alert.component';
import { ButtonComponent } from '../../shared/ui/button/button.component';
import { CodeBlockComponent } from '../../shared/ui/code-block/code-block.component';
import { ChoiceListComponent } from '../../shared/ui/choice-list/choice-list.component';
import { EmptyStateComponent } from '../../shared/ui/empty-state/empty-state.component';
import { FixBadgeComponent } from '../../shared/ui/fix-badge/fix-badge.component';
import { IconComponent } from '../../shared/ui/icon/icon.component';
import { LockBadgeComponent } from '../../shared/ui/lock-badge/lock-badge.component';
import { PageTitleComponent } from '../../shared/ui/page-title/page-title.component';
import { SheetComponent } from '../../shared/ui/sheet/sheet.component';
import { AddLinkSheetComponent } from './add-link/add-link-sheet.component';
import { splitStep } from './directions';
import { isReadOnly, lockText } from './origin';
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
    AlertComponent,
    ButtonComponent,
    ChoiceListComponent,
    CodeBlockComponent,
    EmptyStateComponent,
    FixBadgeComponent,
    IconComponent,
    LockBadgeComponent,
    PageTitleComponent,
    RouterLink,
    SheetComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: PAGE_WIDE },
  template: `<crest-page-title>Shape</crest-page-title>
    <p class="text-lg text-muted">Make your own swells, breaks and principles.</p>

    @if (overview.value(); as o) {
      @if (!o.writable) {
        <crest-alert message="Saving is turned off on this server. You can look, but not change." />
      } @else if (o.mode === 'files') {
        <p class="rounded-2xl bg-sand p-4 text-on-sand">
          This app is set up from config files.
          @if (o.using_examples) {
            It is using the example files that come with it.
          }
          Items from your config files and the ones built into crest are locked. You can still add
          your own here and link them to any swell or break. They live in this app's database until
          you bring them ashore.
        </p>
      } @else {
        <p class="rounded-2xl bg-primary-soft p-4 text-on-primary-soft">
          There are no config files, so what you make here is kept in the app, next to the items
          built into crest. Download it any time to keep it in files.
        </p>
      }
      @if (saved(); as s) {
        <p role="status" class="rounded-xl bg-primary-soft px-4 py-2 text-on-primary-soft">
          Saved {{ s }}.
        </p>
      }

      <div class="flex flex-wrap gap-3">
        <button crest-button variant="secondary" icon="download" (click)="openExport()">
          Bring it ashore
        </button>
        <a crest-button variant="ghost" icon="waves" routerLink="map">See the map</a>
      </div>

      <section class="flex flex-col gap-3" aria-labelledby="settings-h">
        <h2 id="settings-h" class="text-2xl">Settings</h2>
        <a
          [routerLink]="['crest', 'crest']"
          class="tap flex items-center gap-3 rounded-2xl border p-3"
          [class]="
            o.items.crest.origin === 'file'
              ? 'border-dashed border-line-strong bg-raised'
              : 'border-line bg-surface'
          "
        >
          <span
            class="flex size-10 items-center justify-center rounded-xl bg-primary-soft text-on-primary-soft"
          >
            <crest-icon name="shell" />
          </span>
          <span class="flex flex-1 flex-col">
            <span class="font-semibold">Name, greetings and check-ins</span>
            @if (o.items.crest.origin === 'file') {
              <crest-lock-badge />
            }
          </span>
          <crest-icon name="chevron-right" class="text-muted" />
        </a>
      </section>

      @for (s of sections; track s.kind) {
        <section class="flex flex-col gap-3" [attr.aria-labelledby]="s.kind + '-h'">
          <div>
            <h2 [id]="s.kind + '-h'" class="text-2xl">{{ s.title }}</h2>
            <p class="text-muted">{{ s.blurb }}</p>
          </div>
          @if (store.items(s.kind).length === 0) {
            <crest-empty-state heading="None yet." detail="Add one to get started." />
          }
          <ul class="flex flex-col gap-2">
            @for (i of store.items(s.kind); track i.id) {
              <li
                class="flex items-center gap-1 rounded-2xl border"
                [class]="
                  (readOnly(i)
                    ? 'border-dashed border-line-strong bg-raised'
                    : 'border-line bg-surface') +
                  (saved() === name(i) ? ' ring-2 ring-primary' : '')
                "
              >
                <a
                  [routerLink]="[s.kind, i.id]"
                  class="tap flex min-w-0 flex-1 items-center gap-3 p-3"
                >
                  <span
                    class="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-on-primary-soft"
                  >
                    <crest-icon [name]="str(i, 'icon') || 'circle'" />
                  </span>
                  <span class="flex min-w-0 flex-col gap-0.5">
                    <span class="font-semibold wrap-break-word">{{ name(i) }}</span>
                    @if (readOnly(i)) {
                      <crest-lock-badge [text]="lockText(i)" />
                    }
                    @if (i.status === 'set_aside') {
                      <crest-fix-badge />
                    } @else if (s.sub(i)) {
                      <span class="text-sm" [class]="readOnly(i) ? 'text-ink' : 'text-muted'">{{
                        s.sub(i)
                      }}</span>
                    }
                  </span>
                </a>
                @if (i.origin === 'app' && o.writable) {
                  <button
                    type="button"
                    class="tap flex items-center justify-center rounded-xl text-muted"
                    (click)="store.move(s.kind, i.id, -1)"
                  >
                    <crest-icon name="arrow-up" label="Move {{ name(i) }} up" />
                  </button>
                  <button
                    type="button"
                    class="tap mr-1 flex items-center justify-center rounded-xl text-muted"
                    (click)="store.move(s.kind, i.id, 1)"
                  >
                    <crest-icon name="arrow-down" label="Move {{ name(i) }} down" />
                  </button>
                }
              </li>
            }
          </ul>
          @if (o.writable) {
            @if (s.kind === 'swell') {
              <a crest-button variant="secondary" icon="plus" [routerLink]="[s.kind, 'new']">{{
                s.add
              }}</a>
            } @else {
              <button crest-button variant="secondary" icon="plus" (click)="openAdd(s.kind)">
                {{ s.add }}
              </button>
            }
          }
        </section>
      }
    }
    @if (overview.error()) {
      <crest-alert message="We couldn't load your config. Try again in a moment." />
    }

    <crest-add-link-sheet #addBreak target="break" mode="browse" />
    <crest-add-link-sheet #addPrinciple target="principle" mode="browse" />

    <crest-sheet
      #sheet
      heading="Bring it ashore"
      (opened)="wanted.set(true)"
      (closed)="wanted.set(false)"
    >
      @if (overview.value()?.mode === 'files') {
        <crest-choice-list
          legend="What to bring"
          [options]="scopes"
          [value]="scope()"
          (valueChange)="setScope($event)"
        />
      }
      @if (exported.value(); as e) {
        <p>
          {{ e.scope === 'app' ? 'What you made here' : 'Your whole config' }}, ready as files.
          {{ e.files.length }} {{ e.files.length === 1 ? 'file' : 'files' }} in one zip.
        </p>
        <a
          crest-button
          icon="download"
          [full]="true"
          [href]="e.zip_url"
          download="crest-config.zip"
        >
          Download crest-config.zip
        </a>
        <ol class="flex list-decimal flex-col gap-3 pl-5">
          @for (step of e.directions; track $index) {
            <li>
              @let parts = split(step);
              {{ parts.text }}
              @if (parts.command) {
                <crest-code-block class="mt-2" [text]="parts.command" label="Command" />
              }
            </li>
          }
        </ol>
      } @else if (exported.error()) {
        <crest-alert message="We couldn't prepare the download. Try again in a moment." />
      } @else {
        <p class="text-muted">One moment…</p>
      }
    </crest-sheet>`,
})
export class ShapePage {
  protected readonly readOnly = isReadOnly;
  protected readonly lockText = lockText;
  protected readonly store = inject(ShapeStore);
  private readonly api = inject(ShapeApi);
  protected readonly overview = this.store.overview;
  protected readonly sections = SECTIONS;
  protected readonly split = splitStep;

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

  /** The choice list can clear its value; "everything" is what no choice means. */
  protected setScope(id: string | null): void {
    this.scope.set(id === 'app' ? 'app' : 'all');
  }

  protected name(i: ShapeItem): string {
    return String(i.data['name'] ?? i.id);
  }

  protected str(i: ShapeItem, key: string): string {
    return String(i.data[key] ?? '');
  }
}
