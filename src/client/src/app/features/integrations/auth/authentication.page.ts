import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import type { AuthProvider } from '../../../core/api/models';
import { AuthApi } from '../../../core/auth/auth-api';
import { ApiError } from '../../../core/http/api-error';
import { useWideFooter } from '../../../layout/footer-wide';
import { INTEGRATION_ITEMS } from '../../../layout/nav';
import { useTabs } from '../../../layout/page-tabs';
import { PAGE_SETTINGS } from '../../../shared/page';
import { ButtonComponent } from '../../../shared/ui/button/button.component';
import { EmptyRowComponent } from '../../../shared/ui/empty-row/empty-row.component';
import { registerIcons } from '../../../shared/ui/icon/icon-registry';
import { NAV_ICONS } from '../../../shared/ui/icon/nav-icons';
import { NoticeComponent } from '../../../shared/ui/notice/notice.component';
import { PageHeaderComponent } from '../../../shared/ui/page-header/page-header.component';
import { PageTabsComponent } from '../../../shared/ui/page-tabs/page-tabs.component';
import { RowComponent } from '../../../shared/ui/row/row.component';
import { SectionComponent } from '../../../shared/ui/section/section.component';
import { ServiceRowComponent } from '../../../shared/ui/service-row/service-row.component';
import { SwitchComponent } from '../../../shared/ui/switch/switch.component';
import { ACCOUNT_ICONS } from '../../account/account-icons';

/** Integrations › Sign-in: how people sign in (password, and sign-in providers). */
@Component({
  selector: 'crest-authentication-page',
  imports: [
    ButtonComponent,
    EmptyRowComponent,
    NoticeComponent,
    PageHeaderComponent,
    PageTabsComponent,
    RouterLink,
    RowComponent,
    SectionComponent,
    ServiceRowComponent,
    SwitchComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: PAGE_SETTINGS },
  template: `<crest-page-tabs [items]="tabs()" label="Integrations" />
    <crest-page-header
      heading="Sign-in"
      sentence="People can sign in with a password, a provider, or both."
      [back]="{ to: '/integrations', label: 'Integrations' }"
      [inTabs]="true"
    >
      <a actions crest-button icon="plus" routerLink="new">Add a provider</a>
    </crest-page-header>
    @if (error()) {
      <crest-notice tone="problem">{{ error() }}</crest-notice>
    }
    <crest-section heading="Passwords" description="The way in that needs nothing else set up.">
      @if (localLogin() !== null) {
        <crest-row
          label="Sign in with a password"
          hint="Switch it off once a provider works, to use only that. You can always switch it back on from the machine that runs crest."
        >
          <crest-switch bare [checked]="localLogin() === true" (asked)="setLocal($event)" />
        </crest-row>
      }
    </crest-section>
    <crest-section
      heading="Providers"
      description="Authelia, Authentik, Keycloak or anything else that speaks OIDC."
    >
      @if (loaded() && !providers().length) {
        <crest-empty-row
          text="No provider yet. Add one and people will see a button for it on the sign-in page."
        />
      }
      @for (p of providers(); track p.id) {
        <crest-service-row
          icon="nav-oidc"
          [name]="p.name"
          [detail]="detail(p)"
          [problem]="p.last_error ? 'Last check failed: ' + p.last_error : ''"
          [message]="message(p.id)"
          [switchLabel]="p.origin === 'env' ? '' : 'Show on the sign-in page'"
          [checked]="p.enabled"
          [busy]="busy() === p.id"
          (toggled)="toggle(p, $event)"
        >
          <button
            crest-button
            variant="secondary"
            size="compact"
            [attr.aria-label]="'Check ' + p.name"
            [disabled]="busy() === p.id"
            (click)="test(p)"
          >
            Check it
          </button>
          <a
            crest-button
            variant="ghost"
            size="compact"
            [attr.aria-label]="(p.origin === 'env' ? 'View ' : 'Edit ') + p.name"
            [routerLink]="[p.id]"
            >{{ p.origin === 'env' ? 'View' : 'Edit' }}</a
          >
        </crest-service-row>
      }
    </crest-section>`,
})
export class AuthenticationPage {
  private readonly api = inject(AuthApi);
  protected readonly providers = signal<AuthProvider[]>([]);
  protected readonly localLogin = signal<boolean | null>(null);
  protected readonly loaded = signal(false);
  protected readonly error = signal('');
  protected readonly busy = signal('');
  protected readonly results = signal<Record<string, { ok: boolean; error?: string | null }>>({});

  protected readonly tabs = useTabs(INTEGRATION_ITEMS);

  constructor() {
    useWideFooter();
    registerIcons({ ...ACCOUNT_ICONS, ...NAV_ICONS });
    void this.load();
  }

  private async load(): Promise<void> {
    try {
      const [providers, settings] = await Promise.all([
        firstValueFrom(this.api.providers()),
        firstValueFrom(this.api.settings()),
      ]);
      this.providers.set(providers);
      this.localLogin.set(settings.local_login);
      this.loaded.set(true);
    } catch {
      this.error.set("Couldn't load the sign-in settings. Try again in a moment.");
    }
  }

  private fail(e: unknown): void {
    this.error.set(e instanceof ApiError ? e.message : 'Something went wrong. Please try again.');
  }

  protected detail(p: AuthProvider): string {
    if (p.origin === 'env') return "Set by the server's environment";
    return p.linked_users === 1
      ? '1 person signs in with it'
      : `${p.linked_users} people sign in with it`;
  }

  protected message(id: string): { text: string; ok: boolean } | null {
    const r = this.results()[id];
    return r
      ? { ok: r.ok, text: r.ok ? 'Reachable. The provider answered.' : (r.error ?? '') }
      : null;
  }

  protected async setLocal(on: boolean): Promise<void> {
    this.error.set('');
    const before = this.localLogin();
    this.localLogin.set(on);
    try {
      this.localLogin.set((await firstValueFrom(this.api.updateSettings(on))).local_login);
    } catch (e) {
      this.localLogin.set(before);
      this.fail(e);
    }
  }

  protected async toggle(p: AuthProvider, enabled: boolean): Promise<void> {
    this.error.set('');
    this.busy.set(p.id);
    try {
      const saved = await firstValueFrom(this.api.updateProvider(p.id, { enabled }));
      this.providers.update((all) => all.map((x) => (x.id === saved.id ? saved : x)));
      this.localLogin.set((await firstValueFrom(this.api.settings())).local_login);
    } catch (e) {
      this.fail(e); // the switch shows the server's value, which has not moved
    } finally {
      this.busy.set('');
    }
  }

  protected async test(p: AuthProvider): Promise<void> {
    this.busy.set(p.id);
    try {
      const r = await firstValueFrom(this.api.testProvider(p.id));
      this.results.update((all) => ({ ...all, [p.id]: r }));
    } catch (e) {
      this.fail(e);
    } finally {
      this.busy.set('');
    }
  }
}
