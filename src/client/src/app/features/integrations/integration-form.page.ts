import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { Router } from '@angular/router';
import { NgTemplateOutlet } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import type { Integration, IntegrationKind } from '../../core/api/models';
import { useWideFooter } from '../../layout/footer-wide';
import { PAGE_SETTINGS } from '../../shared/page';
import { ButtonComponent } from '../../shared/ui/button/button.component';
import { NoticeComponent } from '../../shared/ui/notice/notice.component';
import { PageHeaderComponent } from '../../shared/ui/page-header/page-header.component';
import { RowControlDirective } from '../../shared/ui/row/row-control.directive';
import { RowComponent } from '../../shared/ui/row/row.component';
import { SaveRowComponent } from '../../shared/ui/save-row/save-row.component';
import { SectionComponent } from '../../shared/ui/section/section.component';
import { SwitchComponent } from '../../shared/ui/switch/switch.component';
import { TextFieldComponent } from '../../shared/ui/text-field/text-field.component';
import { fieldsOf, isSaved, toConfig, toValues, type Field, type Values } from './form-fields';
import { IntegrationsApi } from './integrations-api';

const BACK = '/integrations/notifications';
/** Which section a field sits in; one the map doesn't know goes in Connection, so a new kind works. */
const SECTION_OF: Record<string, 'service' | 'reach'> = {
  base_url: 'service',
  key: 'reach',
  urls: 'reach',
  tag: 'reach',
};

/** Add a service (`new/:kind`) or change one (`:id`). The fields come from the kind's own schema. */
@Component({
  selector: 'crest-integration-form-page',
  imports: [
    ButtonComponent,
    NgTemplateOutlet,
    NoticeComponent,
    PageHeaderComponent,
    RowComponent,
    RowControlDirective,
    SaveRowComponent,
    SectionComponent,
    SwitchComponent,
    TextFieldComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: PAGE_SETTINGS },
  template: `<crest-page-header
      [heading]="existing() ? existing()!.name : 'Add ' + (chosen()?.label ?? '')"
      [sentence]="existing() ? (chosen()?.label ?? '') : ''"
      [back]="{ to: back, label: 'Notifications' }"
    >
      @if (existing()) {
        <button actions crest-button variant="slip" [disabled]="busy()" (click)="remove()">
          Remove this service
        </button>
      }
    </crest-page-header>
    @if (error()) {
      <crest-notice tone="problem">{{ error() }}</crest-notice>
    }
    @if (chosen(); as kind) {
      <form class="flex flex-col gap-7 lg:gap-8" (submit)="$event.preventDefault(); save()">
        <crest-section
          heading="The service"
          [description]="'Where ' + kind.label + ' runs, and what you call it.'"
        >
          <crest-row label="Name" hint="Just for you, like “My phone”" [field]="true">
            <crest-text-field bare [value]="name()" (valueChange)="name.set($event)" />
          </crest-row>
          @for (f of inSection('service'); track f.key) {
            <ng-container *ngTemplateOutlet="row; context: { $implicit: f }" />
          }
          <crest-row label="Send check-backs here">
            <crest-switch bare [checked]="enabled()" (asked)="enabled.set($event)" />
          </crest-row>
        </crest-section>
        @if (inSection('reach').length) {
          <crest-section
            heading="Who it reaches"
            description="Give a saved config key or the service URLs, not both."
          >
            @for (f of inSection('reach'); track f.key) {
              <ng-container *ngTemplateOutlet="row; context: { $implicit: f }" />
            }
          </crest-section>
        }
        @if (inSection('connection').length) {
          <crest-section heading="Connection" description="Only if the server needs it.">
            @for (f of inSection('connection'); track f.key) {
              <ng-container *ngTemplateOutlet="row; context: { $implicit: f }" />
            }
          </crest-section>
        }
        <crest-save-row
          class="rounded-2xl border border-line"
          [dirty]="!existing() || changed()"
          [undoable]="changed()"
          [busy]="busy()"
          (undo)="undo()"
        />
      </form>
    }

    <ng-template #row let-f>
      @if (f.type === 'switch') {
        <crest-row [label]="f.label" [hint]="f.hint">
          <crest-switch bare [checked]="values()[f.key] === true" (asked)="set(f.key, $event)" />
        </crest-row>
      } @else {
        <crest-row [label]="f.label" [hint]="f.hint" [field]="true">
          @if (f.type === 'lines') {
            <textarea
              crestRowControl
              rows="3"
              [placeholder]="saved(f) ? 'Saved. Type here to replace it.' : ''"
              [value]="text(f.key)"
              (input)="set(f.key, $any($event.target).value)"
            ></textarea>
          } @else if (f.secret) {
            <input
              crestRowControl
              type="password"
              autocomplete="off"
              [placeholder]="saved(f) ? 'Saved. Type to replace it.' : ''"
              [value]="text(f.key)"
              (input)="set(f.key, $any($event.target).value)"
            />
          } @else {
            <crest-text-field bare [value]="text(f.key)" (valueChange)="set(f.key, $event)" />
          }
        </crest-row>
      }
    </ng-template>`,
})
export class IntegrationFormPage {
  /** Route inputs: `kind` on the add page, `id` on the edit page. */
  readonly kind = input<string>('');
  readonly id = input<string>('');

  private readonly api = inject(IntegrationsApi);
  private readonly router = inject(Router);
  protected readonly back = BACK;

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

  private readonly start = signal('');
  protected readonly changed = computed(() => this.snapshot() !== this.start());

  constructor() {
    useWideFooter();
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
      this.start.set(this.snapshot());
    } catch {
      this.error.set("Couldn't find that service.");
    }
  }

  private snapshot(): string {
    return JSON.stringify([this.name(), this.enabled(), this.values()]);
  }

  protected undo(): void {
    const [name, enabled, values] = JSON.parse(this.start()) as [string, boolean, Values];
    this.name.set(name);
    this.enabled.set(enabled);
    this.values.set(values);
  }

  protected inSection(section: 'service' | 'reach' | 'connection'): Field[] {
    return this.fields().filter((f) => (SECTION_OF[f.key] ?? 'connection') === section);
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
