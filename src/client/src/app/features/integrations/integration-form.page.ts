import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { Router } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import type { Integration, IntegrationKind } from '../../core/api/models';
import { PAGE } from '../../shared/page';
import { AlertComponent } from '../../shared/ui/alert/alert.component';
import { BackLinkComponent } from '../../shared/ui/back-link/back-link.component';
import { ButtonComponent } from '../../shared/ui/button/button.component';
import { PageTitleComponent } from '../../shared/ui/page-title/page-title.component';
import { SwitchComponent } from '../../shared/ui/switch/switch.component';
import { TextFieldComponent } from '../../shared/ui/text-field/text-field.component';
import { fieldsOf, isSaved, toConfig, toValues, type Field, type Values } from './form-fields';
import { IntegrationsApi } from './integrations-api';

const BACK = '/integrations/notifications';
const INPUT = 'min-h-12 rounded-xl border border-line-strong bg-surface px-4 py-3 text-ink';

/** Add a service (`new/:kind`) or change one (`:id`). The fields come from the kind's own schema. */
@Component({
  selector: 'crest-integration-form-page',
  imports: [
    AlertComponent,
    BackLinkComponent,
    ButtonComponent,
    PageTitleComponent,
    SwitchComponent,
    TextFieldComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: PAGE },
  template: `<crest-back-link [to]="back" label="Notifications" />
    <crest-page-title>{{
      existing() ? existing()!.name : 'Add ' + (chosen()?.label ?? '')
    }}</crest-page-title>
    @if (error()) {
      <crest-alert [message]="error()" />
    }
    @if (chosen()) {
      <form class="flex flex-col gap-5" (submit)="$event.preventDefault(); save()">
        <crest-text-field
          label="Name"
          hint="Just for you, like “My phone”"
          [value]="name()"
          (valueChange)="name.set($event)"
        />
        @for (f of fields(); track f.key) {
          @if (f.type === 'switch') {
            <crest-switch
              [label]="f.label"
              [hint]="f.hint"
              [checked]="values()[f.key] === true"
              (checkedChange)="set(f.key, $event)"
            />
          } @else if (f.type === 'lines') {
            <div class="flex flex-col gap-2">
              <label class="font-semibold" [for]="'f-' + f.key">{{ f.label }}</label>
              <textarea
                [id]="'f-' + f.key"
                rows="3"
                [class]="input"
                [placeholder]="saved(f) ? 'Saved. Type here to replace it.' : ''"
                [value]="text(f.key)"
                (input)="set(f.key, $any($event.target).value)"
              ></textarea>
              <span class="text-sm text-muted">{{ f.hint }}</span>
            </div>
          } @else if (f.secret) {
            <div class="flex flex-col gap-2">
              <label class="font-semibold" [for]="'f-' + f.key">{{ f.label }}</label>
              <input
                [id]="'f-' + f.key"
                type="password"
                autocomplete="off"
                [class]="input"
                [placeholder]="saved(f) ? 'Saved. Type to replace it.' : ''"
                [value]="text(f.key)"
                (input)="set(f.key, $any($event.target).value)"
              />
              <span class="text-sm text-muted">{{ f.hint }}</span>
            </div>
          } @else {
            <crest-text-field
              [label]="f.label"
              [hint]="f.hint"
              [value]="text(f.key)"
              (valueChange)="set(f.key, $event)"
            />
          }
        }
        <crest-switch
          label="Send check-backs here"
          [checked]="enabled()"
          (checkedChange)="enabled.set($event)"
        />
        <div class="flex flex-wrap gap-2">
          <button crest-button type="submit" [disabled]="busy()">Save</button>
          @if (existing()) {
            <button
              crest-button
              type="button"
              variant="slip"
              [disabled]="busy()"
              (click)="remove()"
            >
              Remove
            </button>
          }
        </div>
      </form>
    }`,
})
export class IntegrationFormPage {
  /** Route inputs: `kind` on the add page, `id` on the edit page. */
  readonly kind = input<string>('');
  readonly id = input<string>('');

  private readonly api = inject(IntegrationsApi);
  private readonly router = inject(Router);
  protected readonly back = BACK;
  protected readonly input = INPUT;

  protected readonly chosen = signal<IntegrationKind | null>(null);
  protected readonly existing = signal<Integration | null>(null);
  protected readonly name = signal('');
  protected readonly enabled = signal(true);
  protected readonly values = signal<Values>({});
  protected readonly error = signal('');
  protected readonly busy = signal(false);
  protected readonly fields = computed<Field[]>(() => {
    const k = this.chosen();
    return k ? fieldsOf(k.config_schema, k.secrets) : [];
  });

  constructor() {
    void this.load();
  }

  private async load(): Promise<void> {
    try {
      // Inputs are bound before the first microtask, so they are readable here.
      const catalog = await firstValueFrom(this.api.catalog());
      const found = this.id() ? await firstValueFrom(this.api.get(this.id())) : null;
      const kind = catalog.find((k) => k.kind === (found?.kind ?? this.kind()));
      if (!kind) throw new Error('unknown kind');
      this.chosen.set(kind);
      this.existing.set(found);
      this.name.set(found?.name ?? '');
      this.enabled.set(found?.enabled ?? true);
      this.values.set(toValues(fieldsOf(kind.config_schema, kind.secrets), found?.config ?? {}));
    } catch {
      this.error.set("Couldn't find that service.");
    }
  }

  protected text = (key: string): string => {
    const v = this.values()[key];
    return typeof v === 'string' ? v : '';
  };
  protected saved = (f: Field): boolean =>
    f.secret && isSaved(this.existing()?.config ?? {}, f.key);
  protected set(key: string, value: string | boolean): void {
    this.values.update((all) => ({ ...all, [key]: value }));
  }

  protected async save(): Promise<void> {
    const name = this.name().trim();
    if (!name) {
      this.error.set('Give it a name first.');
      return;
    }
    const config = toConfig(this.fields(), this.values(), this.existing()?.config ?? {});
    this.busy.set(true);
    this.error.set('');
    try {
      const ex = this.existing();
      await firstValueFrom(
        ex
          ? this.api.update(ex.id, { name, enabled: this.enabled(), config })
          : this.api.create({ kind: this.chosen()!.kind, name, enabled: this.enabled(), config }),
      );
      await this.router.navigateByUrl(BACK);
    } catch (e) {
      this.error.set(this.explain(e));
      this.busy.set(false);
    }
  }

  protected async remove(): Promise<void> {
    const ex = this.existing();
    if (!ex) return;
    this.busy.set(true);
    try {
      await firstValueFrom(this.api.remove(ex.id));
      await this.router.navigateByUrl(BACK);
    } catch (e) {
      this.error.set(this.explain(e));
      this.busy.set(false);
    }
  }

  private explain(e: unknown): string {
    const detail = e instanceof HttpErrorResponse ? e.error?.detail : null;
    return typeof detail === 'string'
      ? detail
      : "That didn't save. Check the fields and try again.";
  }
}
