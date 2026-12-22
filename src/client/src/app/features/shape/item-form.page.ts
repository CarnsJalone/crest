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
import { rxResource } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { of, switchMap, timer } from 'rxjs';
import { isReadOnly, lockText } from './origin';
import { ShapeApi } from './shape-api';
import type { GameId, ShapeIssue, ShapeKind } from '../../core/api/models';
import { GAMES } from '../../games/registry';
import { IconComponent } from '../../shared/ui/icon/icon.component';
import { CHOICE_ICONS } from '../../shared/ui/icon/choice-icons';
import { PAGE } from '../../shared/page';
import { AlertComponent } from '../../shared/ui/alert/alert.component';
import { BackLinkComponent } from '../../shared/ui/back-link/back-link.component';
import { ButtonComponent } from '../../shared/ui/button/button.component';
import { FixBadgeComponent } from '../../shared/ui/fix-badge/fix-badge.component';
import { ChoiceListComponent } from '../../shared/ui/choice-list/choice-list.component';
import { CodeBlockComponent } from '../../shared/ui/code-block/code-block.component';
import { IconPickerComponent } from '../../shared/ui/icon-picker/icon-picker.component';
import { LockBadgeComponent } from '../../shared/ui/lock-badge/lock-badge.component';
import { OrderedPickerComponent } from '../../shared/ui/ordered-picker/ordered-picker.component';
import { PageTitleComponent } from '../../shared/ui/page-title/page-title.component';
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
  crest: ['Settings', 'Settings'],
};
const REF_LABELS = {
  swell: { label: 'Breaks that help with this swell', target: 'break', add: 'Add a break' },
  break: {
    label: 'Principles to show with this break',
    target: 'principle',
    add: 'Add a principle',
  },
} as const;
/** The picker for the other end of a link: a break names swells, a principle names breaks. */
const JOIN_LABELS = {
  break: {
    label: 'Swells it helps with',
    target: 'swell',
    add: 'Add a swell…',
    hint: 'A swell from your files or built into crest stays as it is; this break joins it.',
  },
  principle: {
    label: 'Breaks it shows with',
    target: 'break',
    add: 'Add a break…',
    hint: 'A break from your files or built into crest stays as it is; this principle joins it.',
  },
} as const;
/** On a locked swell or break, what you can add to it from here. */
const ADD_HERE = {
  swell: { text: 'Add a break to this swell', kind: 'break' },
  break: { text: 'Add a principle to this break', kind: 'principle' },
} as const;
const ICONS = Object.keys(CHOICE_ICONS).sort();

/** Create or edit one swell, break or principle (or the settings). Locked when it comes from files. */
@Component({
  selector: 'crest-item-form-page',
  imports: [
    AddLinkSheetComponent,
    AlertComponent,
    BackLinkComponent,
    ButtonComponent,
    ChoiceListComponent,
    CodeBlockComponent,
    FixBadgeComponent,
    IconComponent,
    IconPickerComponent,
    LockBadgeComponent,
    OrderedPickerComponent,
    PageTitleComponent,
    RouterLink,
    SheetComponent,
    SwitchComponent,
    TextFieldComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: PAGE },
  template: `<crest-back-link to="/settings/shape" label="Shape" />
    <crest-page-title>{{ title() }}</crest-page-title>

    @if (store.overview.value() && !missing()) {
      @if (readonly()) {
        @if (!store.writable()) {
          <crest-alert message="Saving is turned off on this server." />
        } @else {
          <div
            class="flex flex-col gap-2 rounded-2xl border border-dashed border-line-strong bg-raised p-4"
          >
            <crest-lock-badge [text]="lock()" />
            @if (builtIn()) {
              <p>
                Built into crest. To change it, add a file with the same id to your config; yours
                will replace it.
              </p>
            } @else {
              <p>
                This one comes from your config files. Change it in its YAML file; it will show up
                here after a restart.
              </p>
            }
          </div>
        }
      }
      @if (setAside()) {
        <div class="flex flex-col gap-2 rounded-2xl bg-coral-soft p-4 text-on-coral-soft">
          <crest-fix-badge />
          <p>This one can't be used until it's fixed, so it is left out of your waves for now.</p>
          <ul class="list-disc pl-5">
            @for (p of problems(); track $index) {
              <li>{{ p.field ? p.field + ': ' : '' }}{{ p.message }}</li>
            }
          </ul>
        </div>
      }
      @if (linkList().length || (readonly() && add())) {
        <section class="flex flex-col gap-2" aria-labelledby="links-h">
          <h2 id="links-h" class="text-xl">{{ readonly() ? linkHeading() : 'Also here' }}</h2>
          @if (!readonly()) {
            <p class="text-sm text-muted">{{ alsoHint() }}</p>
          }
          <ul class="flex flex-col gap-1">
            @for (l of linkList(); track l.link) {
              <li class="flex flex-wrap items-center gap-2">
                <a
                  [routerLink]="['/settings/shape', l.kind, l.id]"
                  class="tap flex items-center underline underline-offset-4"
                  >{{ l.name }}</a
                >
                @if (l.added && readonly()) {
                  <span class="text-sm text-muted">added by you</span>
                }
                @if (l.removable && readonly() && store.writable()) {
                  <button
                    type="button"
                    class="tap flex items-center justify-center rounded-xl text-muted"
                    [disabled]="store.busy()"
                    (click)="removeLink(l.link)"
                  >
                    <crest-icon name="x" label="Remove {{ l.name }} from {{ title() }}" />
                  </button>
                }
              </li>
            }
          </ul>
          @if (readonly() && add(); as a) {
            @if (store.writable()) {
              <button crest-button variant="secondary" icon="plus" (click)="openAdd()">
                {{ a.text }}
              </button>
            }
          }
        </section>
      }
      @if (store.error(); as e) {
        @if (!store.issues().length) {
          <crest-alert [message]="e.message" />
        }
      }

      <fieldset class="flex flex-col gap-5" [disabled]="readonly()">
        @if (which() === 'crest') {
          <crest-text-field
            label="Your name"
            [value]="crest().name"
            (valueChange)="patchCrest({ name: $event })"
          />
          <crest-text-field
            label="Time zone"
            hint="For example America/New_York"
            [value]="crest().timezone"
            (valueChange)="patchCrest({ timezone: $event })"
          />
          <div class="flex flex-col gap-2">
            <label class="font-semibold" for="greetings">Greetings (one per line)</label>
            <textarea
              id="greetings"
              rows="5"
              class="rounded-xl border border-line-strong bg-surface px-4 py-3 text-ink"
              [value]="crest().greetings"
              (input)="patchCrest({ greetings: $any($event.target).value })"
            ></textarea>
            <span class="text-sm text-muted">Use {{ '{name}' }} to include your name.</span>
          </div>
          @for (m of messages(''); track m) {
            <p class="rounded-lg bg-coral-soft px-3 py-2 text-on-coral-soft">{{ m }}</p>
          }
        } @else {
          <div class="flex flex-col gap-1">
            <crest-text-field label="Name" [value]="draft().name" (valueChange)="setName($event)" />
            @for (m of messages('/name'); track m) {
              <p class="rounded-lg bg-coral-soft px-3 py-2 text-on-coral-soft">{{ m }}</p>
            }
          </div>
          <div class="flex flex-col gap-1">
            @if (isNew()) {
              <crest-text-field
                label="Id"
                hint="Lowercase letters, digits and dashes. It can't change after you save."
                [value]="draft().id"
                (valueChange)="setId($event)"
              />
            } @else {
              <p>
                <span class="font-semibold">Id</span> <code>{{ draft().id }}</code>
              </p>
            }
            @for (m of messages('/id'); track m) {
              <p class="rounded-lg bg-coral-soft px-3 py-2 text-on-coral-soft">{{ m }}</p>
            }
          </div>
          <crest-text-field
            label="Description (optional)"
            [value]="draft().description"
            (valueChange)="patch({ description: $event })"
          />
          <crest-icon-picker
            [icons]="icons"
            [value]="draft().icon"
            (valueChange)="patch({ icon: $event })"
          />
          @if (which() === 'swell') {
            <crest-switch
              label="Ask for a 1-10 rating"
              hint="At the start and the end of a wave"
              [checked]="draft().intensity"
              (checkedChange)="patch({ intensity: $event })"
            />
          }
          @if (which() === 'break') {
            <crest-choice-list
              legend="How it's done"
              [options]="breakTypes"
              [value]="draft().type"
              (valueChange)="setType($event)"
            />
            @if (draft().type === 'game') {
              <fieldset class="flex flex-col gap-3">
                <legend class="font-semibold">Which games</legend>
                @for (g of games; track g.id) {
                  <crest-switch
                    [label]="g.title"
                    [hint]="g.howTo"
                    [checked]="draft().games.includes(g.id)"
                    (checkedChange)="toggleGame(g.id, $event)"
                  />
                }
                <span class="text-sm text-muted">
                  Leave all off to get a different game each time.
                </span>
                @for (m of messages('/games'); track m) {
                  <p class="rounded-lg bg-coral-soft px-3 py-2 text-on-coral-soft">{{ m }}</p>
                }
              </fieldset>
            }
            @if (draft().type === 'guided-instructions') {
              <div class="flex flex-col gap-2">
                <label class="font-semibold" for="steps">Steps (optional)</label>
                <textarea
                  id="steps"
                  rows="5"
                  class="rounded-xl border border-line-strong bg-surface px-4 py-3 text-ink"
                  [value]="draft().steps"
                  (input)="patch({ steps: $any($event.target).value })"
                ></textarea>
                <span class="text-sm text-muted">
                  One step per line. Add a timer in seconds after a bar, like: Breathe in | 4
                </span>
                @for (m of messages('/steps'); track m) {
                  <p class="rounded-lg bg-coral-soft px-3 py-2 text-on-coral-soft">{{ m }}</p>
                }
              </div>
            }
            <div class="flex flex-col gap-1">
              <crest-text-field
                label="Timer (minutes, optional)"
                [hint]="
                  'Blank uses the default, now ' +
                  globalMinutes() +
                  ' minutes (Settings › General).'
                "
                [value]="draft().minutes"
                (valueChange)="patch({ minutes: $event })"
              />
              @for (m of messages('/minutes'); track m) {
                <p class="rounded-lg bg-coral-soft px-3 py-2 text-on-coral-soft">{{ m }}</p>
              }
            </div>
            <div class="flex flex-col gap-1">
              <crest-text-field
                label="Start button text (optional)"
                [hint]="'Blank uses “' + defaults().start + '”.'"
                [value]="draft().startLabel"
                (valueChange)="patch({ startLabel: $event })"
              />
              @for (m of messages('/start_label'); track m) {
                <p class="rounded-lg bg-coral-soft px-3 py-2 text-on-coral-soft">{{ m }}</p>
              }
            </div>
            <div class="flex flex-col gap-1">
              <crest-text-field
                label="Done button text (optional)"
                [hint]="
                  'Blank uses “' +
                  defaults().done +
                  '”. For example: I am back, or I sent the text.'
                "
                [value]="draft().doneLabel"
                (valueChange)="patch({ doneLabel: $event })"
              />
              @for (m of messages('/done_label'); track m) {
                <p class="rounded-lg bg-coral-soft px-3 py-2 text-on-coral-soft">{{ m }}</p>
              }
            </div>
          }
          @if (which() === 'principle') {
            <div class="flex flex-col gap-2" role="radiogroup" aria-label="Where it shows">
              <span class="font-semibold">Where it shows</span>
              <crest-switch
                label="Show it everywhere"
                hint="Otherwise it shows with the breaks that list it"
                [checked]="draft().scope === 'global'"
                (checkedChange)="patch({ scope: $event ? 'global' : 'break' })"
              />
            </div>
          }
          @if (join(); as j) {
            <div class="flex flex-col gap-1">
              <crest-ordered-picker
                [label]="j.label"
                [addLabel]="j.add"
                [options]="joinOptions()"
                [value]="draft().joins"
                (valueChange)="patch({ joins: $event })"
              />
              <span class="text-sm text-muted">{{ j.hint }}</span>
              @for (m of messages('/' + joinKey()); track m) {
                <p class="rounded-lg bg-coral-soft px-3 py-2 text-on-coral-soft">{{ m }}</p>
              }
            </div>
          }
          @if (refs(); as r) {
            <div class="flex flex-col gap-1">
              <crest-ordered-picker
                [label]="r.label"
                [addLabel]="r.add"
                [options]="options()"
                [value]="draft().refs"
                [addable]="false"
                (valueChange)="patch({ refs: $event })"
              />
              <button
                type="button"
                crest-button
                variant="secondary"
                icon="plus"
                (click)="openAdd()"
              >
                {{ r.add }}
              </button>
              @for (m of messages('/' + refKey()); track m) {
                <p class="rounded-lg bg-coral-soft px-3 py-2 text-on-coral-soft">{{ m }}</p>
              }
            </div>
          }
        }
      </fieldset>

      <details
        class="rounded-2xl border border-line bg-surface p-4"
        [open]="showYaml()"
        (toggle)="showYaml.set($any($event.target).open)"
      >
        <summary class="tap cursor-pointer font-semibold">Show the YAML</summary>
        @if (preview.value(); as p) {
          <p class="mt-3 text-sm text-muted">
            This is the file it would become: <code>{{ p.path }}</code>
          </p>
          <crest-code-block class="mt-2" [text]="p.yaml" label="YAML preview" />
        }
      </details>

      @if (!readonly()) {
        <div class="flex flex-col gap-3">
          <button
            crest-button
            icon="check"
            [full]="true"
            [disabled]="store.busy()"
            (click)="onSave()"
          >
            Save
          </button>
          @if (!isNew() && which() !== 'crest') {
            <button
              crest-button
              variant="slip"
              icon="trash-2"
              [full]="true"
              [disabled]="store.busy()"
              (click)="askDelete()"
            >
              Delete
            </button>
          }
        </div>
      }
    } @else if (store.overview.value()) {
      <crest-alert message="We couldn't find that." />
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

    <crest-sheet #confirm heading="Save to this app?">
      <p>
        This app is set up from config files. What you save here lives only in this app's database
        until you bring it ashore: download it, add it to your files and restart.
      </p>
      <button crest-button [full]="true" (click)="confirmSave()">Save it</button>
      <button crest-button variant="ghost" [full]="true" (click)="confirm.close()">Not yet</button>
    </crest-sheet>

    <crest-sheet #del heading="Delete this?">
      <p>{{ draft().name }} will stop showing. Waves you've already logged keep their history.</p>
      <button crest-button variant="slip" [full]="true" (click)="doDelete()">Delete</button>
      <button crest-button variant="ghost" [full]="true" (click)="del.close()">Keep it</button>
    </crest-sheet>

    <crest-sheet #inUse heading="Still in use">
      <p>You can't delete it yet. Remove it from these first:</p>
      <ul class="list-disc pl-5">
        @for (r of store.referrers(); track r) {
          <li>{{ r }}</li>
        }
      </ul>
      <button crest-button [full]="true" (click)="inUse.close()">OK</button>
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
    name: '',
    timezone: 'UTC',
    greetings: '',
    checkBack: 15,
    breakMinutes: 3,
  });
  private idTouched = false;
  private loaded = false;

  protected readonly confirm = viewChild.required<SheetComponent>('confirm');
  protected readonly del = viewChild.required<SheetComponent>('del');
  protected readonly inUse = viewChild.required<SheetComponent>('inUse');
  private readonly addSheet = viewChild<AddLinkSheetComponent>('addLink');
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
    return { start: info?.start_label ?? 'Start', done: info?.done_label ?? 'Done' };
  });
  protected readonly globalMinutes = computed(
    () => this.store.item('crest', 'crest')?.data['break_minutes'] ?? 3,
  );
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
    if (k === 'break') return JOIN_LABELS.break;
    return k === 'principle' && this.draft().scope === 'break' ? JOIN_LABELS.principle : null;
  });
  protected readonly joinKey = computed(() => {
    const k = this.which();
    return k === 'break' ? 'swells' : k === 'principle' ? 'breaks' : undefined;
  });
  protected readonly joinOptions = computed(() => {
    const k = this.which();
    return k === 'break' || k === 'principle'
      ? this.store.options(JOIN_LABELS[k].target).filter((o) => o.id !== this.id())
      : [];
  });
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
        link,
        kind,
        id,
        name: this.store.nameOf(kind, id),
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
  protected readonly options = computed(() => {
    const k = this.which();
    return k === 'swell' || k === 'break' ? this.store.options(REF_LABELS[k].target) : [];
  });

  private readonly data = computed<Record<string, unknown>>(() => {
    const k = this.which();
    return k === 'crest' ? crestToData(this.crest()) : toData(k, this.draft());
  });

  /** The YAML and the problems for what's on screen, a moment after the last keystroke. */
  protected readonly preview = rxResource({
    params: () => ({
      kind: this.which(),
      data: this.data(),
      ready: this.loaded && !this.missing(),
    }),
    stream: ({ params }) =>
      params.ready
        ? timer(400).pipe(switchMap(() => this.api.shapePreview(params.kind, params.data)))
        : of(undefined),
  });

  constructor() {
    // Fill the form from the saved item once it is known (editing), or leave it empty (new).
    effect(() => {
      const ready = this.store.overview.value();
      if (!ready || this.loaded) return;
      const item = this.existing();
      untracked(() => {
        if (this.which() === 'crest' && item) this.crest.set(crestFromData(item.data));
        else if (item && this.which() !== 'crest')
          this.draft.set(fromData(this.which() as ShapeKind, item.data));
        else if (this.isNew() && isKind(this.kind()))
          this.draft.set(prefilled(this.which() as ShapeKind, this.joinParam()));
        this.idTouched = !this.isNew();
        this.loaded = true;
        this.preview.reload();
      });
    });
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

  /** Messages for one field: live preview problems plus anything the last save refused. */
  protected messages(field: string): string[] {
    const mine = (i: ShapeIssue) =>
      i.severity === 'error' && (field === '' ? i.field === '' : i.field.startsWith(field));
    const live = this.preview.value()?.issues ?? [];
    const fromSave = this.store.issues();
    return [...new Set([...fromSave, ...live].filter(mine).map((i) => i.message))];
  }

  protected onSave(): void {
    this.guarded(() => this.save());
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
    if (owner)
      this.guarded(async () => void (await this.store.unlink(`${owner.kind}:${owner.id}`, link)));
  }

  private async save(): Promise<void> {
    const kind = this.which();
    const ok = await this.store.save(kind, this.isNew() ? null : (this.id() ?? null), this.data());
    if (!ok) return;
    const saved = kind === 'crest' ? 'settings' : this.draft().name;
    await this.router.navigate(['/settings/shape'], { queryParams: { saved } });
  }

  protected askDelete(): void {
    this.del().open();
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
