import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AuthApi } from '../../core/auth/auth-api';
import { safeNext } from '../../core/auth/auth.guard';
import { AuthStore } from '../../core/auth/auth.store';
import { ButtonComponent } from '../../shared/ui/button/button.component';
import { registerIcons } from '../../shared/ui/icon/icon-registry';
import { NoticeComponent } from '../../shared/ui/notice/notice.component';
import { PasswordFieldComponent } from '../../shared/ui/password-field/password-field.component';
import { RowComponent } from '../../shared/ui/row/row.component';
import { TextFieldComponent } from '../../shared/ui/text-field/text-field.component';
import { ACCOUNT_ICONS } from '../account/account-icons';
import { AuthShellComponent } from './auth-shell.component';
import { authFailure, signInReason } from './auth-error';

/** `/login`: a username and password, and a button for each connected provider. */
/** `/login`: a username and password, and a button for each connected provider. */
@Component({
  selector: 'crest-login-page',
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
    <h1 class="font-serif text-2xl font-semibold" tabindex="-1">Welcome back.</h1>
    @if (message(); as m) {
      <crest-notice tone="problem">{{ m }}</crest-notice>
    }
    @if (status() === null) {
      <crest-notice tone="problem">
        Couldn't reach crest. Check your connection and reload the page.
      </crest-notice>
    } @else {
      @if (status()!.local_login) {
        <form class="flex flex-col gap-6" (submit)="$event.preventDefault(); submit()">
          <div
            class="kit-panel @container divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface"
          >
            <crest-row label="Username" [field]="true">
              <crest-text-field
                bare
                autocomplete="username"
                [value]="username()"
                (valueChange)="username.set($event)"
              />
            </crest-row>
            <crest-row label="Password" [field]="true">
              <crest-password-field
                bare
                autocomplete="current-password"
                [value]="password()"
                (valueChange)="password.set($event)"
              />
            </crest-row>
          </div>
          <button crest-button type="submit" [full]="true" [disabled]="busy() || !canSubmit()">
            Sign in
          </button>
        </form>
      }
      @if (status()!.providers.length) {
        <div class="flex flex-col gap-6">
          @if (status()!.local_login) {
            <p class="text-center text-muted">or</p>
          }
          <div class="flex flex-col gap-3">
            @for (p of status()!.providers; track p.id) {
              <a crest-button variant="secondary" [full]="true" [href]="providerHref(p.id)">{{
                p.button_label
              }}</a>
            }
          </div>
        </div>
      }
      @if (!status()!.local_login && !status()!.providers.length) {
        <crest-notice tone="problem">
          No sign-in method is switched on. On the machine that runs crest, use: crest auth
          local-login on
        </crest-notice>
      }
    }
  </crest-auth-shell>`,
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
