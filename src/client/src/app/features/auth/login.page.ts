import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AuthApi } from '../../core/auth/auth-api';
import { safeNext } from '../../core/auth/auth.guard';
import { AuthStore } from '../../core/auth/auth.store';
import { AlertComponent } from '../../shared/ui/alert/alert.component';
import { ButtonComponent } from '../../shared/ui/button/button.component';
import { registerIcons } from '../../shared/ui/icon/icon-registry';
import { PasswordFieldComponent } from '../../shared/ui/password-field/password-field.component';
import { TextFieldComponent } from '../../shared/ui/text-field/text-field.component';
import { ACCOUNT_ICONS } from '../account/account-icons';
import { AuthHorizonComponent } from './auth-horizon.component';
import { authFailure, signInReason } from './auth-error';

/** `/login`: a username and password, and a button for each connected provider. */
@Component({
  selector: 'crest-login-page',
  imports: [
    AlertComponent,
    AuthHorizonComponent,
    ButtonComponent,
    PasswordFieldComponent,
    TextFieldComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'shell flex min-h-dvh flex-col justify-center gap-6 py-10' },
  template: `<main id="main" class="flex flex-col gap-6">
    <header class="flex flex-col gap-3">
      <p class="font-serif text-4xl font-semibold">crest</p>
      <crest-auth-horizon />
      <h1 class="font-serif text-2xl" tabindex="-1">Welcome back.</h1>
    </header>
    @if (message(); as m) {
      <crest-alert [message]="m" />
    }
    @if (status() === null) {
      <crest-alert message="Couldn't reach crest. Check your connection and reload the page." />
    } @else {
      @if (status()!.local_login) {
        <form class="flex flex-col gap-4" (submit)="$event.preventDefault(); submit()">
          <crest-text-field
            label="Username"
            autocomplete="username"
            [value]="username()"
            (valueChange)="username.set($event)"
          />
          <crest-password-field
            label="Password"
            autocomplete="current-password"
            [value]="password()"
            (valueChange)="password.set($event)"
          />
          <button crest-button type="submit" [full]="true" [disabled]="busy() || !canSubmit()">
            Sign in
          </button>
        </form>
      }
      @if (status()!.providers.length) {
        <div class="flex flex-col gap-3">
          @if (status()!.local_login) {
            <p class="text-center text-muted">or</p>
          }
          @for (p of status()!.providers; track p.id) {
            <a crest-button variant="secondary" [full]="true" [href]="providerHref(p.id)">{{
              p.button_label
            }}</a>
          }
        </div>
      }
      @if (!status()!.local_login && !status()!.providers.length) {
        <crest-alert
          message="No sign-in method is switched on. On the machine that runs crest, use: crest auth local-login on"
        />
      }
    }
  </main>`,
})
export class LoginPage {
  private readonly auth = inject(AuthStore);
  private readonly api = inject(AuthApi);
  private readonly router = inject(Router);

  protected readonly status = this.auth.status;
  protected readonly username = signal('');
  protected readonly password = signal('');
  protected readonly busy = signal(false);
  private readonly failure = signal('');
  private readonly query = new URLSearchParams(window.location.search);
  private readonly next = safeNext(this.query.get('next'));

  protected readonly canSubmit = computed(() => !!this.username().trim() && !!this.password());
  protected readonly message = computed(
    () => this.failure() || signInReason(this.query.get('error')) || '',
  );

  constructor() {
    registerIcons(ACCOUNT_ICONS);
    // A brand-new install has no accounts: the first visit is for making the admin.
    if (this.status()?.setup_required) void this.router.navigateByUrl('/setup');
  }

  protected providerHref(id: string): string {
    const next = this.next ? `?next=${encodeURIComponent(this.next)}` : '';
    return `/api/v1/auth/oidc/${id}/start${next}`;
  }

  protected async submit(): Promise<void> {
    if (this.busy() || !this.canSubmit()) return;
    this.busy.set(true);
    this.failure.set('');
    try {
      const me = await firstValueFrom(this.api.login(this.username().trim(), this.password()));
      this.auth.set(me);
      this.password.set('');
      await this.router.navigateByUrl(this.next ?? '/');
    } catch (e) {
      this.failure.set(authFailure(e));
      this.password.set('');
    } finally {
      this.busy.set(false);
    }
  }
}
