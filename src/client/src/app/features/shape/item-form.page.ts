import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { rxResource } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { of, switchMap, timer } from 'rxjs';
import { isReadOnly, lockText } from './origin';
import { ShapeApi } from './shape-api';
import type { GameId, ShapeIssue, ShapeKind } from '../../core/api/models';
import { GAMES } from '../../games/registry';
import { useWideFooter } from '../../layout/footer-wide';
import { PAGE_SETTINGS } from '../../shared/page';
import { AddRowComponent } from '../../shared/ui/add-row/add-row.component';
import { ButtonComponent } from '../../shared/ui/button/button.component';
import { CodeBlockComponent } from '../../shared/ui/code-block/code-block.component';
import { EmptyRowComponent } from '../../shared/ui/empty-row/empty-row.component';
import { FixBadgeComponent } from '../../shared/ui/fix-badge/fix-badge.component';
import { CHOICE_ICONS } from '../../shared/ui/icon/choice-icons';
import { IconComponent } from '../../shared/ui/icon/icon.component';
import { IconPickerComponent } from '../../shared/ui/icon-picker/icon-picker.component';
import {
  ItemChooserComponent,
  type ChooserGroup,
} from '../../shared/ui/item-chooser/item-chooser.component';
import { ItemRowComponent } from '../../shared/ui/item-row/item-row.component';
import { LockBadgeComponent } from '../../shared/ui/lock-badge/lock-badge.component';
import { NoticeComponent } from '../../shared/ui/notice/notice.component';
import { OpenRowComponent } from '../../shared/ui/open-row/open-row.component';
import { PageHeaderComponent } from '../../shared/ui/page-header/page-header.component';
import { RowControlDirective } from '../../shared/ui/row/row-control.directive';
import { RowComponent } from '../../shared/ui/row/row.component';
import { SaveRowComponent } from '../../shared/ui/save-row/save-row.component';
import { SectionComponent } from '../../shared/ui/section/section.component';
import { SheetComponent } from '../../shared/ui/sheet/sheet.component';
import { SwitchComponent } from '../../shared/ui/switch/switch.component';
import { TextFieldComponent } from '../../shared/ui/text-field/text-field.component';
import {
  BREAK_TYPES,
  REF_KEY,
  crestFromData,
  crestToData,
  emptyDraft,
  fromData,
  isKind,
  linkParts,
  prefilled,
  slugify,
  toData,
  type CrestDraft,
  type Draft,
} from './item-form';
import { AddLinkSheetComponent } from './add-link/add-link-sheet.component';
import { ShapeStore } from './shape.store';

const TITLES: Record<ShapeKind | 'crest', [string, string]> = {
  swell: ['New swell', 'Swell'],
  break: ['New break', 'Break'],
  principle: ['New principle', 'Principle'],
  crest: ['Name and greetings', 'Name and greetings'],
};
/** The list of what an item refers to: a swell's breaks, a break's principles. */
const REF_LABELS = {
  swell: {
    label: 'Breaks that help',
    description: 'In the order they are offered.',
    target: 'break',
    add: 'Add a break',
  },
  break: {
    label: 'Principles to show',
    description: 'Ideas to hold on to while it runs.',
    target: 'principle',
    add: 'Add a principle',
  },
} as const;
/** The list for the other end of a link: a break names swells, a principle names breaks. */
const JOIN_LABELS = {
  break: {
    label: 'Swells it helps with',
    description:
      'Where this break is offered. A swell from your files or built into crest stays as it is; this break joins it.',
    target: 'swell',
    add: 'Add a swell',
  },
  principle: {
    label: 'Where it shows',
    description:
      'A break from your files or built into crest stays as it is; this principle joins it.',
    target: 'break',
    add: 'Add a break',
  },
} as const;
/** On a locked swell or break: what it has, and what you can add to it from here. */
const ADD_HERE = {
  swell: {
    heading: 'Its breaks',
    description: 'You can add your own to a locked swell.',
    text: 'Add a break to this swell',
  },
  break: {
    heading: 'Its principles',
    description: 'You can add your own to a locked break.',
    text: 'Add a principle to this break',
  },
} as const;
const BADGES = { app: '', file: 'From your files', builtin: 'Built in' } as const;
const GROUPS = [
  { origin: 'app', label: 'Yours' },
  { origin: 'file', label: 'From your files' },
  { origin: 'builtin', label: 'Built in' },
] as const;
const ICONS = Object.keys(CHOICE_ICONS).sort();

/** Create or edit one swell, break or principle (or the settings). Locked when it comes from files. */
@Component({
  selector: 'crest-item-form-page',
  imports: [
    AddLinkSheetComponent,
    AddRowComponent,
    ButtonComponent,
    CodeBlockComponent,
    EmptyRowComponent,
    FixBadgeComponent,
    IconComponent,
    IconPickerComponent,
    ItemChooserComponent,
    ItemRowComponent,
    LockBadgeComponent,
    NgTemplateOutlet,
    NoticeComponent,
    OpenRowComponent,
    PageHeaderComponent,
    RouterLink,
    RowComponent,
    RowControlDirective,
    SaveRowComponent,
    SectionComponent,
    SheetComponent,
    SwitchComponent,
    TextFieldComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: PAGE_SETTINGS },
  template: `<crest-page-header
      [heading]="title()"
      [sentence]="sentence()"
      [back]="{ to: '/settings/shape', label: 'Shape' }"
    >
      @if (!missing() && !readonly() && !isNew() && which() !== 'crest') {
        <button
          actions
          type="button"
          crest-button
          variant="slip"
          size="compact"
          icon="trash-2"
          [disabled]="store.busy()"
          (click)="del.open()"
        >
          Delete
        </button>
      }
    </crest-page-header>

    @if (store.overview.value() && !missing()) {
      @if (readonly()) {
        @if (!store.writable()) {
          <crest-notice tone="problem">Saving is turned off on this server.</crest-notice>
        } @else if (builtIn()) {
          <crest-notice tone="locked">
            Built into crest. To change it, add a file with the same id to your config; yours will
            replace it.
          </crest-notice>
        } @else {
          <crest-notice tone="locked">
            This one comes from your config files. Change it in its YAML file; it will show up here
            after a restart.
          </crest-notice>
        }
      }
      @if (setAside()) {
        <crest-notice tone="problem">
          <crest-fix-badge />
          <p>This one can't be used until it's fixed, so it is left out of your waves for now.</p>
          <ul class="list-disc pl-5">
            @for (p of problems(); track $index) {
              <li>{{ p.field ? p.field + ': ' : '' }}{{ p.message }}</li>
            }
          </ul>
        </crest-notice>
      }
      @if (store.error(); as e) {
        @if (!store.issues().length) {
          <crest-notice tone="problem">{{ e.message }}</crest-notice>
        }
      }

      @if (readonly()) {
        @if (add(); as a) {
          <crest-section [heading]="a.heading" [description]="a.description">
            @if (linkList().length === 0) {
              <crest-empty-row text="None yet." />
            }
            <ul class="divide-y divide-line">
              @for (l of linkList(); track l.link) {
                <li>
                  <crest-item-row
                    [roomy]="true"
                    [title]="l.name"
                    [icon]="l.icon"
                    [link]="['/settings/shape', l.kind, l.id]"
                    [detail]="l.added ? 'Added by you' : ''"
                    [removable]="l.removable && store.writable()"
                    [removeLabel]="'Remove ' + l.name + ' from ' + title()"
                    (removed)="removeLink(l.link)"
                  >
                    @if (l.badge) {
                      <crest-lock-badge [quiet]="true" [text]="l.badge" />
                    }
                  </crest-item-row>
                </li>
              }
            </ul>
            @if (store.writable()) {
              <button crest-add-row type="button" (click)="openAdd()">{{ a.text }}</button>
            }
          </crest-section>
        }
      }

      <form class="contents" novalidate (submit)="submit($event)">
        <fieldset class="contents" [disabled]="readonly()">
          @if (which() === 'crest') {
            <crest-section heading="Greetings" description="What crest says when you open it.">
              <crest-row
                label="Greetings"
                hint="One per line. Use {name} for the signed-in person's name."
                [problem]="problem('')"
                [field]="true"
              >
                <textarea
                  crestRowControl
                  rows="4"
                  [value]="crest().greetings"
                  (input)="patchCrest({ greetings: $any($event.target).value })"
                ></textarea>
              </crest-row>
              @if (!readonly()) {
                <crest-save-row [dirty]="dirty()" [busy]="store.busy()" (undo)="undo()" />
              }
            </crest-section>
          } @else {
            <crest-section heading="The basics" description="What it is called and how it looks.">
              <crest-row label="Name" [problem]="problem('/name')" [field]="true">
                <crest-text-field bare [value]="draft().name" (valueChange)="setName($event)" />
              </crest-row>
              <crest-row
                label="Id"
                hint="Lowercase letters, digits and dashes. It can't change after you save."
                [problem]="problem('/id')"
                [field]="true"
              >
                <crest-text-field
                  bare
                  [disabled]="!isNew()"
                  [value]="draft().id"
                  (valueChange)="setId($event)"
                />
              </crest-row>
              <crest-row label="Description" hint="Optional." [field]="true">
                <crest-text-field
                  bare
                  [value]="draft().description"
                  (valueChange)="patch({ description: $event })"
                />
              </crest-row>
              <div class="flex items-center gap-4 p-4 @xl:px-6">
                <span
                  class="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-on-primary-soft"
                >
                  <crest-icon [name]="draft().icon || 'circle'" />
                </span>
                <div class="flex min-w-0 flex-1 flex-col">
                  <span class="font-semibold">Icon</span>
                  <span class="text-sm text-muted">Shows beside the name</span>
                </div>
                @if (!readonly()) {
                  <button
                    type="button"
                    crest-button
                    variant="ghost"
                    size="compact"
                    aria-label="Change the icon"
                    (click)="openIcons()"
                  >
                    Change
                  </button>
                }
              </div>
            </crest-section>

            @if (which() === 'swell') {
              <crest-section heading="While riding" description="What crest asks during the wave.">
                <crest-row label="Ask for a 1-10 rating" hint="At the start and the end of a wave.">
                  <crest-switch
                    bare
                    [checked]="draft().intensity"
                    (asked)="patch({ intensity: $event })"
                  />
                </crest-row>
              </crest-section>
            }
            @if (which() === 'break') {
              <crest-section
                heading="How it runs"
                description="What happens when someone picks this break."
              >
                @if (draft().type === 'trusted-contact') {
                  <crest-row label="How it's done">Text a trusted contact</crest-row>
                } @else {
                  <crest-row label="How it's done" [field]="true">
                    <select crestRowControl (change)="setType($any($event.target).value)">
                      @for (t of breakTypes; track t.id) {
                        <option [value]="t.id" [selected]="t.id === draft().type">
                          {{ t.label }}
                        </option>
                      }
                    </select>
                  </crest-row>
                }
                @if (draft().type === 'game') {
                  <div class="divide-y divide-line" role="group" aria-label="Which games">
                    @for (g of games; track g.id) {
                      <crest-row [label]="g.title" [hint]="g.goal">
                        <crest-switch
                          bare
                          [checked]="draft().games.includes(g.id)"
                          (asked)="toggleGame(g.id, $event)"
                        />
                      </crest-row>
                    }
                    <p class="p-4 text-muted @xl:px-6">
                      Leave all off to get a different game each time.
                    </p>
                    @if (problem('/games'); as m) {
                      <p class="p-4 text-sm text-on-coral-soft @xl:px-6">{{ m }}</p>
                    }
                  </div>
                }
                @if (draft().type === 'guided-instructions') {
                  <crest-row
                    label="Steps"
                    hint="Optional. One step per line. Add a timer in seconds after a bar, like: Breathe in | 4"
                    [problem]="problem('/steps')"
                    [field]="true"
                  >
                    <textarea
                      crestRowControl
                      rows="5"
                      [value]="draft().steps"
                      (input)="patch({ steps: $any($event.target).value })"
                    ></textarea>
                  </crest-row>
                }
                <crest-row
                  label="Timer"
                  [hint]="
                    'Minutes. Blank uses the default, now ' +
                    globalMinutes() +
                    ' (Settings › General).'
                  "
                  [problem]="problem('/minutes')"
                  [field]="true"
                >
                  <crest-text-field
                    bare
                    [value]="draft().minutes"
                    (valueChange)="patch({ minutes: $event })"
                  />
                </crest-row>
                <crest-row
                  label="Start button text"
                  [hint]="'Blank uses “' + defaults().start + '”.'"
                  [problem]="problem('/start_label')"
                  [field]="true"
                >
                  <crest-text-field
                    bare
                    [value]="draft().startLabel"
                    (valueChange)="patch({ startLabel: $event })"
                  />
                </crest-row>
                <crest-row
                  label="Done button text"
                  [hint]="
                    'Blank uses “' +
                    defaults().done +
                    '”. For example: I am back, or I sent the text.'
                  "
                  [problem]="problem('/done_label')"
                  [field]="true"
                >
                  <crest-text-field
                    bare
                    [value]="draft().doneLabel"
                    (valueChange)="patch({ doneLabel: $event })"
                  />
                </crest-row>
              </crest-section>
            }

            @if (which() === 'principle') {
              <crest-section
                heading="Where it shows"
                [description]="join() ? join()!.description : ''"
              >
                <crest-row
                  label="Show it everywhere"
                  hint="Otherwise it shows with the breaks that list it."
                >
                  <crest-switch
                    bare
                    [checked]="draft().scope === 'global'"
                    (asked)="patch({ scope: $event ? 'global' : 'break' })"
                  />
                </crest-row>
                @if (join()) {
                  <ng-container [ngTemplateOutlet]="joinRows" />
                }
              </crest-section>
            } @else if (join(); as j) {
              @if (!readonly() || draft().joins.length) {
                <crest-section [heading]="j.label" [description]="j.description">
                  <ng-container [ngTemplateOutlet]="joinRows" />
                </crest-section>
              }
            }

            @if (!readonly() && refs(); as r) {
              <crest-section [heading]="r.label" [description]="r.description">
                @if (draft().refs.length === 0) {
                  <crest-empty-row text="None yet." />
                }
                <ol class="divide-y divide-line">
                  @for (row of refRows(); track row.id; let i = $index; let last = $last) {
                    <li>
                      <crest-item-row
                        [roomy]="true"
                        [title]="row.name"
                        [icon]="row.icon"
                        [movable]="true"
                        [first]="i === 0"
                        [last]="last"
                        [removable]="true"
                        (moved)="patch({ refs: moved(draft().refs, i, $event) })"
                        (removed)="patch({ refs: without(draft().refs, row.id) })"
                      >
                        @if (row.badge) {
                          <crest-lock-badge [quiet]="true" [text]="row.badge" />
                        }
                      </crest-item-row>
                    </li>
                  }
                </ol>
                <button crest-add-row type="button" (click)="openAdd()">{{ r.add }}</button>
                @if (problem('/' + refKey()); as m) {
                  <p class="p-4 text-sm text-on-coral-soft @xl:px-6">{{ m }}</p>
                }
              </crest-section>
            }
          }
        </fieldset>

        <ng-template #joinRows>
          @if (join(); as j) {
            @if (draft().joins.length === 0) {
              <crest-empty-row text="None yet." />
            }
            <ol class="divide-y divide-line">
              @for (row of joinRowList(); track row.id; let i = $index; let last = $last) {
                <li>
                  <crest-item-row
                    [roomy]="true"
                    [title]="row.name"
                    [icon]="row.icon"
                    [movable]="!readonly()"
                    [first]="i === 0"
                    [last]="last"
                    [removable]="!readonly()"
                    (moved)="patch({ joins: moved(draft().joins, i, $event) })"
                    (removed)="patch({ joins: without(draft().joins, row.id) })"
                  >
                    @if (row.badge) {
                      <crest-lock-badge [quiet]="true" [text]="row.badge" />
                    }
                  </crest-item-row>
                </li>
              }
            </ol>
            @if (!readonly()) {
              <button crest-add-row type="button" (click)="joinSheet.open()">{{ j.add }}</button>
            }
            @if (problem('/' + joinKey()); as m) {
              <p class="p-4 text-sm text-on-coral-soft @xl:px-6">{{ m }}</p>
            }
          }
        </ng-template>

        @if (!readonly() && linkList().length) {
          <crest-section heading="Also here" [description]="alsoHint()">
            <ul class="divide-y divide-line">
              @for (l of linkList(); track l.link) {
                <li>
                  <crest-item-row
                    [roomy]="true"
                    [title]="l.name"
                    [icon]="l.icon"
                    [link]="['/settings/shape', l.kind, l.id]"
                  >
                    @if (l.badge) {
                      <crest-lock-badge [quiet]="true" [text]="l.badge" />
                    }
                  </crest-item-row>
                </li>
              }
            </ul>
          </crest-section>
        }

        <crest-section
          heading="As a file"
          [description]="
            readonly() ? 'What it looks like.' : 'What it would look like in your config.'
          "
        >
          <button
            crest-open-row
            type="button"
            label="Show the YAML"
            [hint]="preview.value()?.path ?? ''"
            [expanded]="showYaml()"
            [attr.aria-expanded]="showYaml()"
            (click)="showYaml.set(!showYaml())"
          ></button>
          @if (showYaml() && preview.value(); as p) {
            <div class="p-4 @xl:px-6">
              <crest-code-block [text]="p.yaml" label="YAML preview" />
            </div>
          }
        </crest-section>

        @if (!readonly() && which() !== 'crest') {
          <crest-save-row
            class="rounded-2xl"
            [dirty]="dirty()"
            [busy]="store.busy()"
            (undo)="undo()"
          />
        }
      </form>
    } @else if (store.overview.value()) {
      <crest-notice tone="problem">We couldn't find that.</crest-notice>
    } @else if (store.overview.error()) {
      <crest-notice tone="problem"
        >We couldn't load your config. Try again in a moment.</crest-notice
      >
    }

    @if (addTarget(); as target) {
      <crest-add-link-sheet
        #addLink
        [target]="target"
        [owner]="owner()"
        [mode]="readonly() ? 'link' : 'draft'"
        [have]="readonly() ? null : draft().refs"
        (picked)="added($event)"
      />
    }

    <crest-sheet #joinSheet [kit]="true" [foot]="false" [heading]="join()?.add ?? ''">
      <div class="border-t border-line">
        <crest-item-chooser
          [groups]="joinGroups()"
          [disabled]="draft().joins"
          (choose)="addJoin($event); joinSheet.close()"
        />
      </div>
    </crest-sheet>

    <crest-sheet #icons_ [kit]="true" heading="Pick an icon">
      <div class="border-t border-line">
        <crest-icon-picker label="Icon" [icons]="icons" [(value)]="iconPick" />
      </div>
      <button sheetFoot crest-button variant="ghost" size="compact" (click)="icons_.close()">
        Cancel
      </button>
      <button
        sheetFoot
        crest-button
        size="compact"
        (click)="patch({ icon: iconPick() }); icons_.close()"
      >
        Use it
      </button>
    </crest-sheet>

    <crest-sheet
      #confirm
      [kit]="true"
      heading="Save to this app?"
      description="This app is set up from config files. What you save here lives only in this app's database until you bring it ashore: download it, add it to your files and restart."
    >
      <button sheetFoot crest-button variant="ghost" size="compact" (click)="confirm.close()">
        Not yet
      </button>
      <button sheetFoot crest-button size="compact" (click)="confirmSave()">Save it</button>
    </crest-sheet>

    <crest-sheet #del [kit]="true" heading="Delete this?" [description]="deleteWarning()">
      <button sheetFoot crest-button variant="ghost" size="compact" (click)="del.close()">
        Keep it
      </button>
      <button sheetFoot crest-button variant="slip" size="compact" (click)="doDelete()">
        Delete
      </button>
    </crest-sheet>

    <crest-sheet
      #inUse
      [kit]="true"
      heading="Still in use"
      description="You can't delete it yet. Remove it from these first:"
    >
      <div class="divide-y divide-line border-t border-line">
        @for (r of referrers(); track r.ref) {
          <a
            crest-open-row
            [routerLink]="['/settings/shape', r.kind, r.id]"
            [label]="r.name"
            [hint]="r.ref"
            (click)="inUse.close()"
          ></a>
        }
      </div>
      <button sheetFoot crest-button size="compact" (click)="inUse.close()">OK</button>
    </crest-sheet>`,
})
export class ItemFormPage {
  protected readonly store = inject(ShapeStore);
  private readonly api = inject(ShapeApi);
  private readonly router = inject(Router);

  /** From the route: `/settings/shape/:kind/new` or `/settings/shape/:kind/:id`. */
  readonly kind = input.required<string>();
  readonly id = input<string | undefined>();
  /** `?swell=` / `?break=`: a new break or principle that starts out joined to that item. */
  readonly swell = input<string | undefined>();
  readonly break = input<string | undefined>();

  protected readonly icons = ICONS;
  /** What the icon pop-up has ticked, until "Use it". */
  protected readonly iconPick = signal('');
  protected readonly breakTypes = BREAK_TYPES;
  protected readonly games = (Object.keys(GAMES) as GameId[]).map((id) => ({ id, ...GAMES[id] }));

  protected setType(value: string | null): void {
    const type = BREAK_TYPES.find((t) => t.id === value)?.id ?? 'guided-instructions';
    this.patch({ type, ...(type === 'game' ? {} : { games: [] }) });
  }

  protected toggleGame(id: GameId, on: boolean): void {
    const rest = this.draft().games.filter((g) => g !== id);
    this.patch({ games: on ? [...rest, id] : rest });
  }
  protected readonly showYaml = signal(false);
  protected readonly draft = signal<Draft>(emptyDraft());
  protected readonly crest = signal<CrestDraft>({
    greetings: '',
    checkBack: 15,
    breakMinutes: 3,
  });
  private idTouched = false;
  /** `kind/id` of what is in the form: the page is reused when you follow a link to another item. */
  private readonly loaded = signal('');
  /** The form as loaded, for "Not saved yet" and Undo. */
  private readonly snapshot = signal<{ draft: Draft; crest: CrestDraft } | null>(null);

  protected readonly confirm = viewChild.required<SheetComponent>('confirm');
  protected readonly del = viewChild.required<SheetComponent>('del');
  protected readonly inUse = viewChild.required<SheetComponent>('inUse');
  private readonly addSheet = viewChild<AddLinkSheetComponent>('addLink');
  private readonly iconSheet = viewChild.required<SheetComponent>('icons_');
  /** A write held back until the once-per-visit "Save to this app?" is answered. */
  private pending: (() => Promise<void>) | null = null;

  protected readonly which = computed<ShapeKind | 'crest'>(() => {
    const k = this.kind();
    return k === 'crest' ? 'crest' : isKind(k) ? k : 'swell';
  });
  protected readonly isNew = computed(() => this.id() === undefined);
  protected readonly lock = computed(() => {
    const found = this.existing();
    return found ? lockText(found) : '';
  });
  protected readonly builtIn = computed(() => this.existing()?.origin === 'builtin');
  protected readonly missing = computed(
    () =>
      (this.kind() !== 'crest' && !isKind(this.kind())) ||
      (!this.isNew() && this.existing() === undefined),
  );
  private readonly existing = computed(() => this.store.item(this.which(), this.id() ?? 'crest'));
  protected readonly readonly = computed(() => {
    if (!this.store.writable()) return true;
    const found = this.existing();
    return !this.isNew() && found !== undefined && isReadOnly(found);
  });
  protected readonly title = computed(() => {
    const [fresh, name] = TITLES[this.which()];
    return this.isNew() ? fresh : this.which() === 'crest' ? name : this.draft().name || name;
  });
  /** The break type's own button texts (from the API), shown as hints. */
  protected readonly defaults = computed(() => {
    const info = this.store.overview.value()?.break_types.find((t) => t.type === this.draft().type);
    // Not in `break_types` (no form offers it), so its two texts are spelled out here.
    if (this.draft().type === 'trusted-contact') return { start: 'Text', done: 'I reached out' };
    return { start: info?.start_label ?? 'Start', done: info?.done_label ?? 'Done' };
  });
  protected readonly globalMinutes = computed(
    () => this.store.item('crest', 'crest')?.data['break_minutes'] ?? 3,
  );
  protected readonly sentence = computed(() => {
    const k = this.which();
    const found = this.existing();
    if (k === 'crest' || this.isNew() || !found) return '';
    const from = { app: 'you made', builtin: 'built into crest', file: 'from your config files' };
    return `A ${k} ${from[found.origin as keyof typeof from]}.`;
  });
  protected readonly dirty = computed(() => {
    const was = this.snapshot();
    if (!was) return false;
    const now = this.which() === 'crest' ? this.crest() : this.draft();
    const then = this.which() === 'crest' ? was.crest : was.draft;
    return JSON.stringify(now) !== JSON.stringify(then);
  });
  protected readonly refKey = computed(() => {
    const k = this.which();
    return k === 'crest' ? undefined : REF_KEY[k];
  });
  protected readonly refs = computed(() => {
    const k = this.which();
    return k === 'swell' || k === 'break' ? REF_LABELS[k] : null;
  });
  protected readonly join = computed(() => {
    const k = this.which();
    // Swells cannot offer a contact break, so there is nothing to join it to.
    if (k === 'break') return this.draft().type === 'trusted-contact' ? null : JOIN_LABELS.break;
    return k === 'principle' && this.draft().scope === 'break' ? JOIN_LABELS.principle : null;
  });
  protected readonly joinKey = computed(() => {
    const k = this.which();
    return k === 'break' ? 'swells' : k === 'principle' ? 'breaks' : undefined;
  });
  protected readonly joinGroups = computed<ChooserGroup[]>(() => {
    const j = this.join();
    if (!j) return [];
    const all = this.store
      .items(j.target)
      .filter((i) => i.id !== this.id() && i.data['type'] !== 'trusted-contact');
    return GROUPS.map((g) => ({
      label: g.label,
      items: all
        .filter((i) => i.origin === g.origin)
        .map((i) => ({
          id: i.id,
          name: this.store.nameOf(j.target, i.id),
          icon: i.data['icon'] ? String(i.data['icon']) : undefined,
        })),
    })).filter((g) => g.items.length > 0);
  });
  protected readonly joinRowList = computed(() => {
    const j = this.join();
    return j ? this.draft().joins.map((id) => this.row(j.target, id)) : [];
  });
  protected readonly refRows = computed(() => {
    const r = this.refs();
    return r ? this.draft().refs.map((id) => this.row(r.target, id)) : [];
  });
  protected readonly referrers = computed(() =>
    this.store.referrers().map((ref) => {
      const { kind, id } = linkParts(ref);
      return { ref, kind, id, name: this.store.nameOf(kind, id) };
    }),
  );
  private readonly joinParam = computed(() => {
    const k = this.which();
    return k === 'break' ? this.swell() : k === 'principle' ? this.break() : undefined;
  });
  protected readonly setAside = computed(() => this.existing()?.status === 'set_aside');
  protected readonly problems = computed(() => {
    const k = this.which();
    return k === 'crest' || this.isNew() ? [] : this.store.problems(k, this.id() ?? '');
  });
  /** The links an existing swell or break has: all of them when locked, the joined ones when not. */
  protected readonly linkList = computed(() => {
    const found = this.existing();
    if (!found || this.setAside() || this.isNew()) return [];
    const joined = new Set(found.joined ?? []);
    const all = this.readonly() ? (found.links ?? []) : (found.joined ?? []);
    const removable = new Set(found.removable ?? []);
    return all.map((link) => {
      const { kind, id } = linkParts(link);
      return {
        ...this.row(kind, id),
        link,
        kind,
        added: joined.has(link),
        removable: removable.has(link),
      };
    });
  });
  protected readonly add = computed(() => {
    const k = this.which();
    return !this.isNew() && (k === 'swell' || k === 'break') ? ADD_HERE[k] : null;
  });
  /** What the add sheet adds: a swell's breaks, a break's principles. */
  protected readonly addTarget = computed(() => {
    const k = this.which();
    return (k === 'swell' || k === 'break') && this.store.overview.value() && !this.missing()
      ? REF_LABELS[k].target
      : null;
  });
  /** The saved swell or break the sheet adds to (none while the form is still new). */
  protected readonly owner = computed(() => {
    const k = this.which();
    const id = this.id();
    return (k === 'swell' || k === 'break') && id !== undefined ? { kind: k, id } : null;
  });
  protected readonly linkHeading = computed(() =>
    this.which() === 'swell' ? 'Breaks on this swell' : 'Principles on this break',
  );
  protected readonly alsoHint = computed(() =>
    this.which() === 'swell'
      ? 'Breaks that name this swell, so they help here too.'
      : 'Principles that name this break, so they show with it.',
  );
  private readonly data = computed<Record<string, unknown>>(() => {
    const k = this.which();
    return k === 'crest' ? crestToData(this.crest()) : toData(k, this.draft());
  });

  /** The YAML and the problems for what's on screen, a moment after the last keystroke. */
  protected readonly preview = rxResource({
    params: () => ({
      kind: this.which(),
      data: this.data(),
      ready: this.loaded() !== '' && !this.missing(),
    }),
    stream: ({ params }) =>
      params.ready
        ? timer(400).pipe(switchMap(() => this.api.shapePreview(params.kind, params.data)))
        : of(undefined),
  });

  constructor() {
    useWideFooter();
    // Fill the form from the saved item once it is known (editing), or leave it empty (new).
    effect(() => {
      const ready = this.store.overview.value();
      const key = `${this.kind()}/${this.id() ?? 'new'}`;
      if (!ready || this.loaded() === key) return;
      const item = this.existing();
      const which = this.which();
      untracked(() => {
        let draft = emptyDraft();
        if (which === 'crest' && item) this.crest.set(crestFromData(item.data));
        else if (item && which !== 'crest') draft = fromData(which, item.data);
        else if (this.isNew() && isKind(this.kind()))
          draft = prefilled(which as ShapeKind, this.joinParam());
        this.draft.set(draft);
        this.snapshot.set({ draft, crest: this.crest() });
        this.idTouched = !this.isNew();
        this.showYaml.set(false);
        this.store.error.set(null);
        this.store.issues.set([]);
        this.loaded.set(key);
      });
    });
  }

  protected readonly deleteWarning = computed(
    () => `${this.draft().name} will stop showing. Waves you've already logged keep their history.`,
  );

  protected undo(): void {
    const was = this.snapshot();
    if (!was) return;
    this.draft.set(was.draft);
    this.crest.set(was.crest);
    this.idTouched = !this.isNew();
  }

  protected openIcons(): void {
    this.iconPick.set(this.draft().icon);
    this.iconSheet().open();
  }

  protected addJoin(id: string): void {
    if (!this.draft().joins.includes(id)) this.patch({ joins: [...this.draft().joins, id] });
  }

  protected moved(list: readonly string[], index: number, by: -1 | 1): string[] {
    const next = [...list];
    const [item] = next.splice(index, 1);
    if (item !== undefined) next.splice(index + by, 0, item);
    return next;
  }

  protected without(list: readonly string[], id: string): string[] {
    return list.filter((v) => v !== id);
  }

  private row(kind: ShapeKind, id: string) {
    const item = this.store.item(kind, id);
    return {
      id,
      name: this.store.nameOf(kind, id),
      icon: String(item?.data['icon'] ?? '') || 'circle',
      badge: item ? BADGES[item.origin as keyof typeof BADGES] : '',
    };
  }

  protected setName(name: string): void {
    this.patch({ name, ...(this.isNew() && !this.idTouched ? { id: slugify(name) } : {}) });
  }

  protected setId(id: string): void {
    this.idTouched = true;
    this.patch({ id });
  }

  protected patch(p: Partial<Draft>): void {
    this.draft.update((d) => ({ ...d, ...p }));
  }

  protected patchCrest(p: Partial<CrestDraft>): void {
    this.crest.update((c) => ({ ...c, ...p }));
  }

  protected problem(field: string): string {
    return this.messages(field).join(' ');
  }

  /** Messages for one field: live preview problems plus anything the last save refused. */
  protected messages(field: string): string[] {
    const mine = (i: ShapeIssue) =>
      i.severity === 'error' && (field === '' ? i.field === '' : i.field.startsWith(field));
    const live = this.preview.value()?.issues ?? [];
    const fromSave = this.store.issues();
    return [...new Set([...fromSave, ...live].filter(mine).map((i) => i.message))];
  }

  protected submit(event: Event): void {
    event.preventDefault();
    if (!this.readonly() && this.dirty() && !this.store.busy()) this.guarded(() => this.save());
  }

  protected confirmSave(): void {
    this.store.confirm();
    this.confirm().close();
    const run = this.pending;
    this.pending = null;
    if (run) void run();
  }

  private guarded(run: () => Promise<void>): void {
    if (this.store.mode() === 'files' && this.store.needsConfirm()) {
      this.pending = run;
      this.confirm().open();
    } else void run();
  }

  protected openAdd(): void {
    this.addSheet()?.open();
  }

  /** A pick from the sheet. A locked page is already joined and refreshed; a form adds it to its
   * unsaved list and saves with the rest. */
  protected added(id: string): void {
    if (this.readonly() || this.draft().refs.includes(id)) return;
    this.patch({ refs: [...this.draft().refs, id] });
  }

  protected removeLink(link: string): void {
    const owner = this.owner();
    if (owner && !this.store.busy())
      this.guarded(async () => void (await this.store.unlink(`${owner.kind}:${owner.id}`, link)));
  }

  private async save(): Promise<void> {
    const kind = this.which();
    const ok = await this.store.save(kind, this.isNew() ? null : (this.id() ?? null), this.data());
    if (!ok) return;
    const saved = kind === 'crest' ? 'settings' : this.draft().name;
    await this.router.navigate(['/settings/shape'], { queryParams: { saved } });
  }

  protected async doDelete(): Promise<void> {
    this.del().close();
    const kind = this.which();
    if (kind === 'crest') return;
    const ok = await this.store.remove(kind, this.id() ?? '');
    if (ok) await this.router.navigate(['/settings/shape']);
    else if (this.store.error()?.is('in_use')) this.inUse().open();
  }
}
