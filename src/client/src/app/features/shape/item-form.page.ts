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
import { Router } from '@angular/router';
import { of, switchMap, timer } from 'rxjs';
import { isReadOnly, lockText } from './origin';
import { ShapeApi } from './shape-api';
import type { ShapeIssue, ShapeKind } from '../../core/api/models';
import { CHOICE_ICONS } from '../../shared/ui/icon/choice-icons';
import { PAGE } from '../../shared/page';
import { AlertComponent } from '../../shared/ui/alert/alert.component';
import { BackLinkComponent } from '../../shared/ui/back-link/back-link.component';
import { ButtonComponent } from '../../shared/ui/button/button.component';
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
  slugify,
  toData,
  type CrestDraft,
  type Draft,
} from './item-form';
import { ShapeStore } from './shape.store';

const TITLES: Record<ShapeKind | 'crest', [string, string]> = {
  swell: ['New swell', 'Swell'],
  break: ['New break', 'Break'],
  principle: ['New principle', 'Principle'],
  crest: ['Settings', 'Settings'],
};
const REF_LABELS = {
  swell: { label: 'Breaks that help with this swell', target: 'break', add: 'Add a break…' },
  break: {
    label: 'Principles to show with this break',
    target: 'principle',
    add: 'Add a principle…',
  },
} as const;
const ICONS = Object.keys(CHOICE_ICONS).sort();

/** Create or edit one swell, break or principle (or the settings). Locked when it comes from files. */
@Component({
  selector: 'crest-item-form-page',
  imports: [
    AlertComponent,
    BackLinkComponent,
    ButtonComponent,
    ChoiceListComponent,
    CodeBlockComponent,
    IconPickerComponent,
    LockBadgeComponent,
    OrderedPickerComponent,
    PageTitleComponent,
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
              (valueChange)="
                patch({
                  type: $event === 'background-task' ? 'background-task' : 'guided-instructions',
                })
              "
            />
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
          @if (refs(); as r) {
            <div class="flex flex-col gap-1">
              <crest-ordered-picker
                [label]="r.label"
                [addLabel]="r.add"
                [options]="options()"
                [value]="draft().refs"
                (valueChange)="patch({ refs: $event })"
              />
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

  protected readonly icons = ICONS;
  protected readonly breakTypes = BREAK_TYPES;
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
    if (this.store.mode() === 'files' && this.store.needsConfirm()) this.confirm().open();
    else void this.save();
  }

  protected confirmSave(): void {
    this.store.confirm();
    this.confirm().close();
    void this.save();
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
