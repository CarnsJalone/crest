import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AuthApi } from '../../core/auth/auth-api';
import { AuthStore } from '../../core/auth/auth.store';
import { ApiError } from '../../core/http/api-error';
import { AlertComponent } from '../../shared/ui/alert/alert.component';
import { ButtonComponent } from '../../shared/ui/button/button.component';
import { registerIcons } from '../../shared/ui/icon/icon-registry';
import { PasswordFieldComponent } from '../../shared/ui/password-field/password-field.component';
import { TextFieldComponent } from '../../shared/ui/text-field/text-field.component';
import { ACCOUNT_ICONS } from '../account/account-icons';
import { AuthHorizonComponent } from './auth-horizon.component';
import { authFailure } from './auth-error';

export const MIN_PASSWORD = 8;

/** `/setup`: the first run. Makes the admin account; everything already in the app becomes theirs. */
@Component({
  selector: 'crest-setup-page',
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
      <h1 class="font-serif text-2xl" tabindex="-1">Let's set up your account.</h1>
      <p class="text-muted">
        This first account is the admin: it can add people and change how everyone signs in.
      </p>
    </header>
    @if (error()) {
      <crest-alert [message]="error()" />
    }
    <form class="flex flex-col gap-4" (submit)="$event.preventDefault(); submit()">
      <crest-text-field
        label="Username"
        hint="What you type to sign in. Letters, numbers, dots and dashes."
        autocomplete="username"
        [value]="username()"
        (valueChange)="username.set($event)"
      />
      <crest-text-field
        label="Your name"
        hint="What crest calls you. You can change it later."
        autocomplete="name"
        [value]="displayName()"
        (valueChange)="displayName.set($event)"
      />
      <crest-password-field
        label="Password"
        [hint]="'At least ' + min + ' characters. A few words strung together works well.'"
        autocomplete="new-password"
        [value]="password()"
        (valueChange)="password.set($event)"
      />
      <crest-password-field
        label="Password again"
        autocomplete="new-password"
        [value]="again()"
        (valueChange)="again.set($event)"
      />
      @if (mismatch()) {
        <p class="text-sm text-on-coral-soft" role="status">Those two passwords don't match.</p>
      }
      <button crest-button type="submit" [full]="true" [disabled]="busy() || !ready()">
        Create account
      </button>
    </form>
  </main>`,
})
export class SetupPage {
  private readonly auth = inject(AuthStore);
  private readonly api = inject(AuthApi);
  private readonly router = inject(Router);

  protected readonly min = MIN_PASSWORD;
  protected readonly username = signal('');
  protected readonly displayName = signal('');
  protected readonly password = signal('');
  protected readonly again = signal('');
  protected readonly busy = signal(false);
  protected readonly error = signal('');

  protected readonly mismatch = computed(() => !!this.again() && this.password() !== this.again());
  protected readonly ready = computed(
    () =>
      !!this.username().trim() &&
      this.password().length >= MIN_PASSWORD &&
      this.password() === this.again(),
  );

  constructor() {
    registerIcons(ACCOUNT_ICONS);
    // Setup is a one-time door: once an account exists, this page just sends people to sign in.
    if (this.auth.status() && !this.auth.status()!.setup_required) {
      void this.router.navigateByUrl('/login');
    }
  }

  protected async submit(): Promise<void> {
    if (this.busy() || !this.ready()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      const me = await firstValueFrom(
        this.api.setup({
          username: this.username().trim(),
          password: this.password(),
          display_name: this.displayName().trim() || undefined,
          timezone: deviceTimezone(),
        }),
      );
      this.auth.set(me);
      await this.router.navigateByUrl('/');
    } catch (e) {
      if (e instanceof ApiError && e.code === 'setup_done') {
        await this.auth.loadStatus();
        await this.router.navigateByUrl('/login');
        return;
      }
      this.error.set(authFailure(e));
    } finally {
      this.busy.set(false);
    }
  }
}

/** The device's time zone, if it says (used as the new account's starting point). */
export function deviceTimezone(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
  } catch {
    return undefined;
  }
}
