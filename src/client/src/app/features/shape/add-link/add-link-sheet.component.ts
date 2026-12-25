import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import type { ShapeItem } from '../../../core/api/models';
import { ButtonComponent } from '../../../shared/ui/button/button.component';
import {
  ItemChooserComponent,
  type ChooserGroup,
} from '../../../shared/ui/item-chooser/item-chooser.component';
import { NoticeComponent } from '../../../shared/ui/notice/notice.component';
import { RowControlDirective } from '../../../shared/ui/row/row-control.directive';
import { RowComponent } from '../../../shared/ui/row/row.component';
import { SheetComponent } from '../../../shared/ui/sheet/sheet.component';
import { TextFieldComponent } from '../../../shared/ui/text-field/text-field.component';
import { ToggleComponent } from '../../../shared/ui/toggle/toggle.component';
import { BREAK_TYPES, linkParts, slugify } from '../item-form';
import { ShapeStore } from '../shape.store';

/** What a pick does: `link` joins at once (a locked owner's page), `draft` hands the id to a form
 * that saves later, `browse` opens the item (the overview). */
export type AddLinkMode = 'link' | 'draft' | 'browse';
export interface LinkOwner {
  readonly kind: 'swell' | 'break';
  readonly id: string;
}

const COPY = {
  break: { heading: 'Add a break', noun: 'break' },
  principle: { heading: 'Add a principle', noun: 'principle' },
} as const;
const GROUPS = [
  { origin: 'app', label: 'Yours' },
  { origin: 'file', label: 'From your files' },
  { origin: 'builtin', label: 'Built in' },
] as const;
const SCOPES = [
  { id: 'break', label: 'With the breaks that list it' },
  { id: 'global', label: 'Everywhere' },
];

/**
 * One sheet for adding a break to a swell or a principle to a break: pick one you already have
 * (yours, from your files, or built in) or make a new one. The owner comes in as an input, never
 * from the route, so the same sheet serves the overview, a locked item's page and the forms.
 */
@Component({
  selector: 'crest-add-link-sheet',
  imports: [
    ButtonComponent,
    ItemChooserComponent,
    NoticeComponent,
    RouterLink,
    RowComponent,
    RowControlDirective,
    SheetComponent,
    TextFieldComponent,
    ToggleComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<crest-sheet
    #sheet
    [kit]="true"
    [foot]="!!waiting() || tab() === 'make'"
    [heading]="waiting() ? 'Save to this app?' : copy().heading"
    [description]="description()"
  >
    @if (!waiting()) {
      <div class="divide-y divide-line border-t border-line">
        <crest-toggle
          class="p-4 sm:px-6"
          legend="How to add it"
          [choices]="tabs"
          [value]="tab()"
          (valueChange)="tab.set($event === 'make' ? 'make' : 'pick')"
        />
        @if (failed() && store.error(); as e) {
          <crest-notice tone="problem" class="m-4">{{
            e.is('conflict') ? 'That is already here.' : e.message
          }}</crest-notice>
        }
        @if (tab() === 'pick') {
          <crest-row label="Search" [field]="true">
            <crest-text-field bare [value]="query()" (valueChange)="query.set($event)" />
          </crest-row>
          <crest-item-chooser
            [groups]="groups()"
            [disabled]="taken()"
            [query]="query()"
            (choose)="pick($event)"
          />
        } @else {
          <crest-row label="Name" [field]="true">
            <crest-text-field bare [value]="name()" (valueChange)="setName($event)" />
          </crest-row>
          <crest-row
            label="Id"
            hint="Lowercase letters, digits and dashes. It can't change after you save."
            [field]="true"
          >
            <crest-text-field bare [value]="id()" (valueChange)="setId($event)" />
          </crest-row>
          @if (target() === 'break') {
            <crest-row label="How it's done" [field]="true">
              <select crestRowControl (change)="type.set($any($event.target).value)">
                @for (t of breakTypes; track t.id) {
                  <option [value]="t.id" [selected]="t.id === type()">{{ t.label }}</option>
                }
              </select>
            </crest-row>
          } @else {
            <crest-row label="Where it shows" [field]="true">
              <select crestRowControl (change)="setScope($any($event.target).value)">
                @for (c of scopes; track c.id) {
                  <option [value]="c.id" [selected]="c.id === scope()">{{ c.label }}</option>
                }
              </select>
            </crest-row>
          }
        }
      </div>
    }
    @if (waiting()) {
      <button sheetFoot crest-button variant="ghost" size="compact" (click)="waiting.set(null)">
        Not yet
      </button>
    }
    @if (waiting()) {
      <button sheetFoot crest-button size="compact" (click)="confirmed()">Save it</button>
    }
    @if (!waiting() && tab() === 'make') {
      <a
        sheetFoot
        crest-button
        variant="ghost"
        size="compact"
        [routerLink]="['/settings/shape', target(), 'new']"
        [queryParams]="moreQuery()"
        (click)="close()"
        >More options</a
      >
    }
    @if (!waiting() && tab() === 'make') {
      <button
        sheetFoot
        crest-button
        size="compact"
        [disabled]="store.busy() || !name().trim() || !id()"
        (click)="make()"
      >
        Save
      </button>
    }
  </crest-sheet>`,
})
export class AddLinkSheetComponent {
  protected readonly store = inject(ShapeStore);
  private readonly router = inject(Router);

  readonly target = input.required<'break' | 'principle'>();
  /** The swell (for a break) or break (for a principle) being added to; null when none is saved. */
  readonly owner = input<LinkOwner | null>(null);
  readonly mode = input.required<AddLinkMode>();
  /** Ids already chosen, for a form that has not saved yet (`draft`); else read from the owner. */
  readonly have = input<readonly string[] | null>(null);
  /** The id of what was picked or made (`link` and `draft`). */
  readonly picked = output<string>();

  protected readonly sheet = viewChild.required<SheetComponent>('sheet');
  protected readonly tabs = [
    { id: 'pick', label: 'Pick one you have' },
    { id: 'make', label: 'Make a new one' },
  ] as const;
  protected readonly breakTypes = BREAK_TYPES;
  protected readonly scopes = SCOPES;
  protected readonly tab = signal<'pick' | 'make'>('pick');
  protected readonly query = signal('');
  protected readonly name = signal('');
  protected readonly id = signal('');
  protected readonly type = signal<string>('guided-instructions');
  protected readonly scope = signal<'break' | 'global'>('break');
  protected readonly failed = signal(false);
  /** A write held back until the once-per-visit "Save to this app?" is answered. */
  protected readonly waiting = signal<(() => Promise<void>) | null>(null);
  private idTouched = false;

  protected readonly copy = computed(() => COPY[this.target()]);
  protected readonly description = computed(() => {
    if (this.waiting())
      return "This app is set up from config files. What you save here lives only in this app's database until you bring it ashore: download it, add it to your files and restart.";
    return this.mode() === 'link'
      ? 'Your config files stay as they are. The link is kept in this app until you bring it ashore.'
      : '';
  });
  protected readonly groups = computed<ChooserGroup[]>(() => {
    // A contact break is offered per person, so linking it to a swell would do nothing.
    const all = this.store
      .items(this.target())
      .filter((i) => i.status !== 'set_aside' && i.data['type'] !== 'trusted-contact');
    return GROUPS.map((g) => ({
      label: g.label,
      items: all.filter((i) => i.origin === g.origin).map(chooserItem),
    })).filter((g) => g.items.length > 0);
  });
  protected readonly taken = computed(() => {
    const have = this.have();
    if (have) return have;
    const o = this.owner();
    const links = o ? (this.store.item(o.kind, o.id)?.links ?? []) : [];
    return links
      .map((l) => linkParts(l))
      .filter((l) => l.kind === this.target())
      .map((l) => l.id);
  });
  /** The full form is opened with the same prefill (`?swell=` / `?break=`). */
  protected readonly moreQuery = computed(() => {
    const o = this.owner();
    return o ? { [o.kind]: o.id } : {};
  });

  open(): void {
    this.tab.set('pick');
    this.query.set('');
    this.name.set('');
    this.id.set('');
    this.type.set('guided-instructions');
    this.scope.set('break');
    this.failed.set(false);
    this.waiting.set(null);
    this.idTouched = false;
    this.sheet().open();
  }

  close(): void {
    this.sheet().close();
  }

  protected setScope(value: string): void {
    this.scope.set(value === 'global' ? 'global' : 'break');
  }

  protected setName(name: string): void {
    this.name.set(name);
    if (!this.idTouched) this.id.set(slugify(name));
  }

  protected setId(id: string): void {
    this.idTouched = true;
    this.id.set(id);
  }

  protected pick(id: string): void {
    const mode = this.mode();
    if (mode === 'draft') {
      this.picked.emit(id);
      this.close();
    } else if (mode === 'browse') {
      this.close();
      void this.router.navigate(['/settings/shape', this.target(), id]);
    } else {
      this.guard(() => this.join(id));
    }
  }

  protected make(): void {
    this.guard(() => this.create());
  }

  protected confirmed(): void {
    const run = this.waiting();
    this.store.confirm();
    this.waiting.set(null);
    if (run) void run();
  }

  private guard(run: () => Promise<void>): void {
    if (this.store.mode() === 'files' && this.store.needsConfirm()) this.waiting.set(run);
    else void run();
  }

  private ref(): string {
    const o = this.owner();
    return o ? `${o.kind}:${o.id}` : '';
  }

  private async join(id: string): Promise<void> {
    const ok = await this.store.link(this.ref(), `${this.target()}:${id}`);
    this.failed.set(!ok);
    if (!ok) return;
    this.picked.emit(id);
    this.close();
  }

  private async create(): Promise<void> {
    const target = this.target();
    const o = this.owner();
    const joins = this.mode() === 'link' && o !== null;
    const data: Record<string, unknown> = { id: this.id(), name: this.name().trim() };
    if (target === 'break' && this.type() !== 'guided-instructions') data['type'] = this.type();
    if (target === 'principle') data['scope'] = this.scope();
    // One write: the new item already names the owner (a global principle cannot, so it is linked)
    const named = joins && !(target === 'principle' && this.scope() === 'global');
    if (named && o) data[o.kind === 'swell' ? 'swells' : 'breaks'] = [{ id: o.id }];
    let ok = await this.store.save(target, null, data);
    if (ok && joins && !named) ok = await this.store.link(this.ref(), `${target}:${this.id()}`);
    this.failed.set(!ok);
    if (!ok) return;
    const saved = this.id();
    const name = this.name().trim();
    this.close();
    if (this.mode() === 'browse') {
      await this.router.navigate(['/settings/shape'], { queryParams: { saved: name } });
    } else {
      this.picked.emit(saved);
    }
  }
}

function chooserItem(i: ShapeItem) {
  return {
    id: i.id,
    name: String(i.data['name'] ?? i.id),
    description: i.data['description'] ? String(i.data['description']) : undefined,
    icon: i.data['icon'] ? String(i.data['icon']) : undefined,
  };
}
