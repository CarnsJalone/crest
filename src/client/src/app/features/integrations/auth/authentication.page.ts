import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import type { AuthProvider } from '../../../core/api/models';
import { AuthApi } from '../../../core/auth/auth-api';
import { ApiError } from '../../../core/http/api-error';
import { PAGE } from '../../../shared/page';
import { AlertComponent } from '../../../shared/ui/alert/alert.component';
import { BackLinkComponent } from '../../../shared/ui/back-link/back-link.component';
import { ButtonComponent } from '../../../shared/ui/button/button.component';
import { registerIcons } from '../../../shared/ui/icon/icon-registry';
import { LockBadgeComponent } from '../../../shared/ui/lock-badge/lock-badge.component';
import { PageTitleComponent } from '../../../shared/ui/page-title/page-title.component';
import { SwitchComponent } from '../../../shared/ui/switch/switch.component';
import { ACCOUNT_ICONS } from '../../account/account-icons';

/** Settings › Integrations › Authentication: how people sign in (password, and sign-in providers). */
@Component({
  selector: 'crest-authentication-page',
  imports: [
    AlertComponent,
    BackLinkComponent,
    ButtonComponent,
    LockBadgeComponent,
    PageTitleComponent,
    RouterLink,
    SwitchComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: PAGE },
  template: `<crest-back-link to="/settings/integrations" label="Integrations" />
    <crest-page-title>Authentication</crest-page-title>
    <p class="text-muted">
      People can sign in with a username and password, with a provider such as Authelia, Authentik
      or Keycloak, or both.
    </p>
    @if (error()) {
      <crest-alert [message]="error()" />
    }
    @if (localLogin() !== null) {
      <crest-switch
        label="Sign in with a password"
        hint="Switch it off once a provider works, to use only that. You can always switch it back on from the machine that runs crest."
        [checked]="localLogin() === true"
        (checkedChange)="setLocal($event)"
      />
    }
    <h2 class="text-lg font-semibold">Providers</h2>
    @if (loaded() && !providers().length) {
      <p class="rounded-2xl border border-dashed border-line-strong bg-raised p-4 text-muted">
        No provider yet. Add one and people will see a button for it on the sign-in page.
      </p>
    }
    <ul class="flex flex-col gap-3">
      @for (p of providers(); track p.id) {
        <li class="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4">
          <div class="flex flex-wrap items-baseline justify-between gap-2">
            <a
              class="text-lg font-semibold underline-offset-4 hover:underline"
              [routerLink]="[p.id]"
              >{{ p.name }}</a
            >
            <span class="text-sm text-muted"
              >{{ p.linked_users }} {{ p.linked_users === 1 ? 'person' : 'people' }}</span
            >
          </div>
          @if (p.origin === 'env') {
            <crest-lock-badge text="Set by the server's environment" />
          }
          @if (results()[p.id]; as r) {
            <p class="text-sm" [class]="r.ok ? 'text-muted' : 'text-on-coral-soft'" role="status">
              {{ r.ok ? 'Reachable. The provider answered.' : r.error }}
            </p>
          } @else if (p.last_error) {
            <p class="text-sm text-on-coral-soft">Last check failed: {{ p.last_error }}</p>
          }
          <crest-switch
            label="Show on the sign-in page"
            [checked]="p.enabled"
            (checkedChange)="toggle(p, $event)"
          />
          <div class="flex flex-wrap gap-2">
            <button crest-button variant="secondary" [disabled]="busy() === p.id" (click)="test(p)">
              Check it
            </button>
            <a crest-button variant="ghost" [routerLink]="[p.id]">{{
              p.origin === 'env' ? 'View' : 'Edit'
            }}</a>
          </div>
        </li>
      }
    </ul>
    <a crest-button icon="plus" class="self-start" routerLink="new">Add a provider</a>`,
})
export class AuthenticationPage {
  private readonly api = inject(AuthApi);
  protected readonly providers = signal<AuthProvider[]>([]);
  protected readonly localLogin = signal<boolean | null>(null);
  protected readonly loaded = signal(false);
  protected readonly error = signal('');
  protected readonly busy = signal('');
  protected readonly results = signal<Record<string, { ok: boolean; error?: string | null }>>({});

  constructor() {
    registerIcons(ACCOUNT_ICONS);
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
      this.fail(e);
      this.providers.update((all) => [...all]); // put the switch back where the server has it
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
