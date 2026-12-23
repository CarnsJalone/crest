import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import type { Integration, IntegrationKind } from '../../core/api/models';
import { AuthStore } from '../../core/auth/auth.store';
import { PAGE } from '../../shared/page';
import { AlertComponent } from '../../shared/ui/alert/alert.component';
import { BackLinkComponent } from '../../shared/ui/back-link/back-link.component';
import { ButtonComponent } from '../../shared/ui/button/button.component';
import { PageTitleComponent } from '../../shared/ui/page-title/page-title.component';
import { SwitchComponent } from '../../shared/ui/switch/switch.component';
import { OptionCardComponent } from '../../shared/ui/option-card/option-card.component';
import { registerIcons } from '../../shared/ui/icon/icon-registry';
import { ACCOUNT_ICONS } from '../account/account-icons';
import { BrowserPushCard } from './browser-push.card';
import { IntegrationsApi } from './integrations-api';

/** Settings › Integrations: where "How's the water?" can be sent when the app is closed. */
@Component({
  selector: 'crest-integrations-page',
  imports: [
    AlertComponent,
    BackLinkComponent,
    BrowserPushCard,
    ButtonComponent,
    OptionCardComponent,
    PageTitleComponent,
    RouterLink,
    SwitchComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: PAGE },
  template: `<crest-back-link to="/settings" label="Settings" />
    <crest-page-title>Integrations</crest-page-title>
    <p class="text-muted">
      Services that can nudge you when a wave has been open a while. The message is always the same,
      short and private: it never says what the wave was about.
    </p>
    <a class="w-fit underline underline-offset-4" routerLink="help"
      >Setup and troubleshooting: what to configure, and what to check when nothing arrives</a
    >
    @if (isAdmin()) {
      <div class="tide-list">
        <a
          crest-option-card
          routerLink="authentication"
          heading="Authentication"
          detail="How people sign in: passwords, and providers like Authelia, Authentik or Keycloak."
          icon="shield-check"
        ></a>
      </div>
    }
    @if (failed()) {
      <crest-alert message="Couldn't load your services. Try again in a moment." />
    }
    <h2 class="text-lg font-semibold">Notifications</h2>
    <crest-browser-push-card />
    @if (loaded() && !items().length) {
      <p class="rounded-2xl border border-dashed border-line-strong bg-raised p-4 text-muted">
        Nothing connected yet. Notifications will show up inside crest, and nowhere else.
      </p>
    }
    <ul class="flex flex-col gap-3">
      @for (it of items(); track it.id) {
        <li class="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4">
          <div class="flex flex-wrap items-baseline justify-between gap-2">
            <a
              class="text-lg font-semibold underline-offset-4 hover:underline"
              [routerLink]="[it.id]"
              >{{ it.name }}</a
            >
            <span class="text-sm text-muted">{{ label(it.kind) }}</span>
          </div>
          @if (results()[it.id]; as r) {
            <p class="text-sm" [class]="r.ok ? 'text-muted' : 'text-on-coral-soft'" role="status">
              {{ r.ok ? 'Sent. Check your device.' : r.error }}
            </p>
          } @else if (it.last_error) {
            <p class="text-sm text-on-coral-soft">Last try failed: {{ it.last_error }}</p>
          }
          <crest-switch
            label="Send check-backs here"
            [checked]="it.enabled"
            (checkedChange)="toggle(it, $event)"
          />
          <div class="flex flex-wrap gap-2">
            <button
              crest-button
              variant="secondary"
              [disabled]="busy() === it.id"
              (click)="test(it)"
            >
              Send a test
            </button>
            <a crest-button variant="ghost" [routerLink]="[it.id]">Edit</a>
          </div>
        </li>
      }
    </ul>
    <div class="flex flex-wrap gap-2">
      @for (k of kinds(); track k.kind) {
        <a crest-button variant="ghost" [routerLink]="['new', k.kind]">Add {{ k.label }}</a>
      }
    </div>`,
})
export class IntegrationsPage {
  private readonly api = inject(IntegrationsApi);
  protected readonly isAdmin = inject(AuthStore).isAdmin;
  protected readonly items = signal<Integration[]>([]);
  protected readonly kinds = signal<IntegrationKind[]>([]);
  protected readonly loaded = signal(false);
  protected readonly failed = signal(false);
  protected readonly busy = signal('');
  protected readonly results = signal<Record<string, { ok: boolean; error?: string | null }>>({});

  constructor() {
    registerIcons(ACCOUNT_ICONS);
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
