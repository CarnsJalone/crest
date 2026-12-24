import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import type { Integration, IntegrationKind } from '../../core/api/models';
import { useWideFooter } from '../../layout/footer-wide';
import { INTEGRATION_ITEMS } from '../../layout/nav';
import { useTabs } from '../../layout/page-tabs';
import { PAGE_SETTINGS } from '../../shared/page';
import { AddRowComponent } from '../../shared/ui/add-row/add-row.component';
import { ButtonComponent } from '../../shared/ui/button/button.component';
import { EmptyRowComponent } from '../../shared/ui/empty-row/empty-row.component';
import { registerIcons } from '../../shared/ui/icon/icon-registry';
import { KIT_ICONS } from '../../shared/ui/icon/kit-icons';
import { NoticeComponent } from '../../shared/ui/notice/notice.component';
import { PageHeaderComponent } from '../../shared/ui/page-header/page-header.component';
import { PageTabsComponent } from '../../shared/ui/page-tabs/page-tabs.component';
import { SectionComponent } from '../../shared/ui/section/section.component';
import { ServiceRowComponent } from '../../shared/ui/service-row/service-row.component';
import { BrowserPushCard } from './browser-push.card';
import { IntegrationsApi } from './integrations-api';

/** Integrations › Notifications: where "How's the water?" can be sent when the app is closed. */
@Component({
  selector: 'crest-notifications-page',
  imports: [
    AddRowComponent,
    BrowserPushCard,
    ButtonComponent,
    EmptyRowComponent,
    NoticeComponent,
    PageHeaderComponent,
    PageTabsComponent,
    RouterLink,
    SectionComponent,
    ServiceRowComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: PAGE_SETTINGS },
  template: `<crest-page-tabs [items]="tabs()" label="Integrations" />
    <crest-page-header
      heading="Notifications"
      sentence="A nudge when a wave has been open a while."
      [back]="{ to: '/integrations', label: 'Integrations' }"
      [inTabs]="true"
    >
      <a actions crest-button variant="ghost" [strong]="true" icon="circle-help" routerLink="help">
        Setup and troubleshooting
      </a>
    </crest-page-header>
    @if (failed()) {
      <crest-notice tone="problem"
        >Couldn't load your services. Try again in a moment.</crest-notice
      >
    }
    <crest-browser-push-card />
    <crest-section
      heading="Services"
      description="Send the same short, private line somewhere else too. It never says what the wave was about."
    >
      @if (loaded() && !items().length) {
        <crest-empty-row
          text="Nothing connected yet. Notifications show up inside crest, and nowhere else."
        >
          <div class="flex flex-wrap gap-2">
            @for (k of kinds(); track k.kind) {
              <a
                crest-button
                variant="secondary"
                size="compact"
                icon="plus"
                [routerLink]="['new', k.kind]"
                >Add {{ k.label }}</a
              >
            }
          </div>
        </crest-empty-row>
      }
      @for (it of items(); track it.id) {
        <crest-service-row
          icon="nav-notifications"
          [name]="it.name"
          [detail]="label(it.kind)"
          [problem]="it.last_error ? 'Last try failed: ' + it.last_error : ''"
          [message]="message(it.id)"
          switchLabel="Send check-backs here"
          [checked]="it.enabled"
          (toggled)="toggle(it, $event)"
        >
          <button
            crest-button
            variant="secondary"
            size="compact"
            [attr.aria-label]="'Send a test to ' + it.name"
            [disabled]="busy() === it.id"
            (click)="test(it)"
          >
            Send a test
          </button>
          <a
            crest-button
            variant="ghost"
            size="compact"
            [attr.aria-label]="'Edit ' + it.name"
            [routerLink]="[it.id]"
            >Edit</a
          >
        </crest-service-row>
      }
      @if (items().length) {
        @for (k of kinds(); track k.kind) {
          <a crest-add-row [routerLink]="['new', k.kind]">Add {{ k.label }}</a>
        }
      }
    </crest-section>`,
})
export class NotificationsPage {
  private readonly api = inject(IntegrationsApi);
  protected readonly items = signal<Integration[]>([]);
  protected readonly kinds = signal<IntegrationKind[]>([]);
  protected readonly loaded = signal(false);
  protected readonly failed = signal(false);
  protected readonly busy = signal('');
  protected readonly results = signal<Record<string, { ok: boolean; error?: string | null }>>({});

  protected readonly tabs = useTabs(INTEGRATION_ITEMS);

  constructor() {
    useWideFooter();
    registerIcons(KIT_ICONS);
    void this.load();
  }

  private async load(): Promise<void> {
    try {
      const [items, kinds] = await Promise.all([
        firstValueFrom(this.api.list()),
        firstValueFrom(this.api.catalog()),
      ]);
      this.items.set(items);
      this.kinds.set(kinds);
      this.loaded.set(true);
    } catch {
      this.failed.set(true);
    }
  }

  protected label = (kind: string): string =>
    this.kinds().find((k) => k.kind === kind)?.label ?? kind;

  protected message(id: string): { text: string; ok: boolean } | null {
    const r = this.results()[id];
    return r ? { ok: r.ok, text: r.ok ? 'Sent. Check your device.' : (r.error ?? '') } : null;
  }

  protected async toggle(it: Integration, enabled: boolean): Promise<void> {
    try {
      const saved = await firstValueFrom(this.api.update(it.id, { enabled }));
      this.items.update((all) => all.map((x) => (x.id === it.id ? saved : x)));
    } catch {
      this.failed.set(true);
    }
  }

  protected async test(it: Integration): Promise<void> {
    this.busy.set(it.id);
    try {
      const r = await firstValueFrom(this.api.test(it.id));
      this.results.update((all) => ({ ...all, [it.id]: r }));
    } catch {
      this.results.update((all) => ({
        ...all,
        [it.id]: { ok: false, error: "Couldn't try that." },
      }));
    } finally {
      this.busy.set('');
    }
  }
}
