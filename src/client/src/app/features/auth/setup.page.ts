import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AuthApi } from '../../core/auth/auth-api';
import { AuthStore } from '../../core/auth/auth.store';
import { ApiError } from '../../core/http/api-error';
import { ButtonComponent } from '../../shared/ui/button/button.component';
import { registerIcons } from '../../shared/ui/icon/icon-registry';
import { NoticeComponent } from '../../shared/ui/notice/notice.component';
import { PasswordFieldComponent } from '../../shared/ui/password-field/password-field.component';
import { RowComponent } from '../../shared/ui/row/row.component';
import { TextFieldComponent } from '../../shared/ui/text-field/text-field.component';
import { ACCOUNT_ICONS } from '../account/account-icons';
import { AuthShellComponent } from './auth-shell.component';
import { authFailure } from './auth-error';

export const MIN_PASSWORD = 8;

/** `/setup`: the first run. Makes the admin account; everything already in the app becomes theirs. */
/** `/setup`: the first run. Makes the admin account; everything already in the app becomes theirs. */
@Component({
  selector: 'crest-setup-page',
  imports: [
    AuthShellComponent,
    ButtonComponent,
    NoticeComponent,
    PasswordFieldComponent,
    RowComponent,
    TextFieldComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<crest-auth-shell>
    <header class="flex flex-col gap-1">
      <h1 class="font-serif text-2xl font-semibold" tabindex="-1">Let's set up your account.</h1>
      <p class="text-muted">
        This first account is the admin: it can add people and change how everyone signs in.
      </p>
    </header>
    @if (error()) {
      <crest-notice tone="problem">{{ error() }}</crest-notice>
    }
    <form class="flex flex-col gap-6" (submit)="$event.preventDefault(); submit()">
      <div
        class="kit-panel @container divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface"
      >
        <crest-row
          label="Username"
          hint="What you type to sign in. Letters, numbers, dots and dashes."
          [field]="true"
        >
          <crest-text-field
            bare
            autocomplete="username"
            [value]="username()"
            (valueChange)="username.set($event)"
          />
        </crest-row>
        <crest-row
          label="Your name"
          hint="What crest calls you. You can change it later."
          [field]="true"
        >
          <crest-text-field
            bare
            autocomplete="name"
            [value]="displayName()"
            (valueChange)="displayName.set($event)"
          />
        </crest-row>
        <crest-row
          label="Password"
          [hint]="'At least ' + min + ' characters. A few words strung together works well.'"
          [field]="true"
        >
          <crest-password-field
            bare
            autocomplete="new-password"
            [value]="password()"
            (valueChange)="password.set($event)"
          />
        </crest-row>
        <crest-row label="Password again" [problem]="mismatchProblem()" [field]="true">
          <crest-password-field
            bare
            autocomplete="new-password"
            [value]="again()"
            (valueChange)="again.set($event)"
          />
        </crest-row>
      </div>
      <button crest-button type="submit" [full]="true" [disabled]="busy() || !ready()">
        Create account
      </button>
    </form>
  </crest-auth-shell>`,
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
  protected readonly mismatchProblem = computed(() =>
    this.mismatch() ? "Those two passwords don't match." : '',
  );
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
