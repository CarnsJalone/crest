import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { DatePipe } from '@angular/common';
import { firstValueFrom } from 'rxjs';
import type { AuthStatus, Device } from '../../core/api/models';
import { AuthApi } from '../../core/auth/auth-api';
import { AuthStore } from '../../core/auth/auth.store';
import { ApiError } from '../../core/http/api-error';
import { PAGE } from '../../shared/page';
import { AlertComponent } from '../../shared/ui/alert/alert.component';
import { BackLinkComponent } from '../../shared/ui/back-link/back-link.component';
import { ButtonComponent } from '../../shared/ui/button/button.component';
import { IconComponent } from '../../shared/ui/icon/icon.component';
import { registerIcons } from '../../shared/ui/icon/icon-registry';
import { PageTitleComponent } from '../../shared/ui/page-title/page-title.component';
import { PasswordFieldComponent } from '../../shared/ui/password-field/password-field.component';
import { SheetComponent } from '../../shared/ui/sheet/sheet.component';
import { TextFieldComponent } from '../../shared/ui/text-field/text-field.component';
import { signInReason } from '../auth/auth-error';
import { deviceTimezone, MIN_PASSWORD } from '../auth/setup.page';
import { ACCOUNT_ICONS } from './account-icons';

const NEXT = '/settings/account';

/** Settings › Account: your own name, time zone, password, connected sign-ins and devices. */
@Component({
  selector: 'crest-account-page',
  imports: [
    AlertComponent,
    BackLinkComponent,
    ButtonComponent,
    DatePipe,
    IconComponent,
    PageTitleComponent,
    PasswordFieldComponent,
    SheetComponent,
    TextFieldComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: PAGE },
  template: `<crest-back-link to="/settings" label="Settings" />
    <crest-page-title>Account</crest-page-title>
    @if (notice(); as n) {
      <p class="rounded-2xl bg-primary-soft p-4 text-on-primary-soft" role="status">{{ n }}</p>
    }
    @if (error()) {
      <crest-alert [message]="error()" />
    }
    @if (me(); as m) {
      <p class="text-muted">
        Signed in as <span class="font-semibold text-ink">{{ m.username }}</span>
        @if (m.role === 'admin') {
          , an admin
        }
        .
      </p>

      <form class="flex flex-col gap-4" (submit)="$event.preventDefault(); saveProfile()">
        <h2 class="text-lg font-semibold">About you</h2>
        <crest-text-field
          label="Your name"
          hint="What crest calls you in its greetings."
          autocomplete="name"
          [value]="name()"
          (valueChange)="name.set($event)"
        />
        <crest-text-field
          label="Time zone"
          hint="For example America/New_York. Your days and reports follow it."
          [value]="timezone()"
          (valueChange)="timezone.set($event)"
        />
        @if (suggestion(); as tz) {
          <button
            type="button"
            class="tap -mt-2 w-fit rounded-xl px-1 text-left text-muted underline underline-offset-4"
            (click)="timezone.set(tz)"
          >
            This device says {{ tz }}. Use it
          </button>
        }
        <button
          crest-button
          type="submit"
          class="self-start"
          [disabled]="busy() === 'profile' || !profileChanged()"
        >
          Save
        </button>
      </form>

      <section class="flex flex-col gap-3" aria-labelledby="pw">
        <h2 id="pw" class="text-lg font-semibold">Password</h2>
        <p class="text-muted">
          {{
            m.has_password
              ? 'You can sign in with a password.'
              : 'No password yet. You sign in through a provider.'
          }}
        </p>
        <button
          crest-button
          variant="secondary"
          icon="key-round"
          class="self-start"
          (click)="openPassword()"
        >
          {{ m.has_password ? 'Change password' : 'Set a password' }}
        </button>
      </section>

      @if (m.identities.length || connectable().length) {
        <section class="flex flex-col gap-3" aria-labelledby="ids">
          <h2 id="ids" class="text-lg font-semibold">Connected sign-ins</h2>
          <ul class="flex flex-col gap-2">
            @for (i of m.identities; track i.id) {
              <li
                class="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-surface p-4"
              >
                <span class="flex min-w-0 flex-col">
                  <span class="font-semibold">{{ i.provider_name }}</span>
                  @if (i.email) {
                    <span class="text-sm text-muted wrap-break-word">{{ i.email }}</span>
                  }
                </span>
                <button
                  crest-button
                  variant="ghost"
                  (click)="disconnect(i.id)"
                  [disabled]="busy() === i.id"
                >
                  Disconnect
                </button>
              </li>
            }
          </ul>
          @for (p of connectable(); track p.id) {
            <a
              crest-button
              variant="secondary"
              icon="link"
              class="self-start"
              [href]="connectHref(p.id)"
            >
              Connect {{ p.name }}
            </a>
          }
        </section>
      }

      <section class="flex flex-col gap-3" aria-labelledby="dev">
        <h2 id="dev" class="text-lg font-semibold">Where you're signed in</h2>
        <ul class="flex flex-col gap-2">
          @for (d of devices(); track d.id) {
            <li
              class="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-surface p-4"
            >
              <span class="flex min-w-0 items-start gap-3">
                <crest-icon name="smartphone" class="mt-0.5 text-muted" />
                <span class="flex min-w-0 flex-col">
                  <span class="font-semibold wrap-break-word"
                    >{{ d.label }}
                    @if (d.current) {
                      <span
                        class="ml-2 rounded-full bg-primary-soft px-2.5 py-0.5 text-sm font-medium text-on-primary-soft"
                        >This device</span
                      >
                    }
                  </span>
                  <span class="text-sm text-muted"
                    >Last used {{ d.last_seen_at | date: 'MMM d, h:mm a' }}</span
                  >
                </span>
              </span>
              @if (!d.current) {
                <button
                  crest-button
                  variant="ghost"
                  (click)="revoke(d)"
                  [disabled]="busy() === d.id"
                >
                  Sign out
                </button>
              }
            </li>
          }
        </ul>
        @if (others()) {
          <button
            crest-button
            variant="ghost"
            class="self-start"
            (click)="signOutOthers()"
            [disabled]="busy() === 'others'"
          >
            Sign out everywhere else
          </button>
        }
      </section>

      <button
        crest-button
        variant="secondary"
        icon="log-out"
        class="self-start"
        (click)="signOut()"
      >
        Sign out
      </button>
    }

    <crest-sheet [heading]="me()?.has_password ? 'Change password' : 'Set a password'" #sheet>
      <form class="flex flex-col gap-4" (submit)="$event.preventDefault(); savePassword()">
        @if (sheetError()) {
          <crest-alert [message]="sheetError()" />
        }
        @if (me()?.has_password) {
          <crest-password-field
            label="Current password"
            autocomplete="current-password"
            [value]="current()"
            (valueChange)="current.set($event)"
          />
        }
        <crest-password-field
          label="New password"
          [hint]="'At least ' + min + ' characters.'"
          autocomplete="new-password"
          [value]="fresh()"
          (valueChange)="fresh.set($event)"
        />
        <button
          crest-button
          type="submit"
          [full]="true"
          [disabled]="busy() === 'password' || !passwordReady()"
        >
          Save password
        </button>
      </form>
    </crest-sheet>`,
})
export class AccountPage {
  private readonly auth = inject(AuthStore);
  private readonly api = inject(AuthApi);
  private readonly sheet = viewChild.required<SheetComponent>('sheet');

  protected readonly me = this.auth.me;
  protected readonly min = MIN_PASSWORD;
  protected readonly name = signal(this.auth.me()?.display_name ?? '');
  protected readonly timezone = signal(this.auth.me()?.timezone ?? 'UTC');
  protected readonly devices = signal<Device[]>([]);
  protected readonly providers = signal<AuthStatus['providers']>([]);
  protected readonly busy = signal('');
  protected readonly error = signal('');
  protected readonly sheetError = signal('');
  protected readonly notice = signal('');
  protected readonly current = signal('');
  protected readonly fresh = signal('');

  protected readonly others = computed(() => this.devices().some((d) => !d.current));
  protected readonly passwordReady = computed(
    () => this.fresh().length >= MIN_PASSWORD && (!this.me()?.has_password || !!this.current()),
  );
  protected readonly profileChanged = computed(
    () =>
      !!this.name().trim() &&
      (this.name().trim() !== this.me()?.display_name ||
        this.timezone().trim() !== this.me()?.timezone),
  );
  /** A time zone the device reports that differs from the saved one. */
  protected readonly suggestion = computed(() => {
    const tz = deviceTimezone();
    return tz && tz !== this.timezone() ? tz : null;
  });
  /** Providers not yet connected to this account. */
  protected readonly connectable = computed(() => {
    const have = new Set((this.me()?.identities ?? []).map((i) => i.provider_id));
    return this.providers().filter((p) => !have.has(p.id));
  });

  constructor() {
    registerIcons(ACCOUNT_ICONS);
    const query = new URLSearchParams(window.location.search);
    const reason = signInReason(query.get('error'));
    if (reason) this.error.set(reason);
    if (query.get('connected')) this.notice.set('Connected. You can use it to sign in now.');
    void this.load();
  }

  private async load(): Promise<void> {
    try {
      const [devices, status] = await Promise.all([
        firstValueFrom(this.api.devices()),
        firstValueFrom(this.api.status()),
      ]);
      this.devices.set(devices);
      this.providers.set(status.providers.map((p) => ({ ...p, name: p.name })));
    } catch {
      this.error.set("Couldn't load everything. Try again in a moment.");
    }
  }

  protected connectHref = (id: string): string =>
    `/api/v1/auth/oidc/${id}/link?next=${encodeURIComponent(NEXT)}`;

  private async run(key: string, work: () => Promise<void>): Promise<boolean> {
    this.busy.set(key);
    this.error.set('');
    this.notice.set('');
    try {
      await work();
      return true;
    } catch (e) {
      this.error.set(e instanceof ApiError ? e.message : 'Something went wrong. Please try again.');
      return false;
    } finally {
      this.busy.set('');
    }
  }

  protected async saveProfile(): Promise<void> {
    await this.run('profile', async () => {
      const me = await firstValueFrom(
        this.api.updateMe({ display_name: this.name().trim(), timezone: this.timezone().trim() }),
      );
      this.auth.set(me);
      this.notice.set('Saved.');
    });
  }

  protected openPassword(): void {
    this.current.set('');
    this.fresh.set('');
    this.sheetError.set('');
    this.sheet().open();
  }

  protected async savePassword(): Promise<void> {
    if (!this.passwordReady()) return;
    this.busy.set('password');
    this.sheetError.set('');
    try {
      await firstValueFrom(
        this.api.changePassword({
          current: this.me()?.has_password ? this.current() : null,
          new: this.fresh(),
        }),
      );
      const me = await firstValueFrom(this.api.me());
      this.auth.set(me);
      this.sheet().close();
      this.notice.set('Password saved. Your other devices were signed out.');
      this.devices.set(await firstValueFrom(this.api.devices()));
    } catch (e) {
      this.sheetError.set(
        e instanceof ApiError && e.code === 'bad_credentials'
          ? "That isn't your current password."
          : e instanceof ApiError
            ? e.message
            : 'Something went wrong. Please try again.',
      );
    } finally {
      this.busy.set('');
    }
  }

  protected async disconnect(id: string): Promise<void> {
    await this.run(id, async () => {
      await firstValueFrom(this.api.disconnect(id));
      this.auth.set(await firstValueFrom(this.api.me()));
      this.notice.set('Disconnected.');
    });
  }

  protected async revoke(d: Device): Promise<void> {
    await this.run(d.id, async () => {
      await firstValueFrom(this.api.revokeDevice(d.id));
      this.devices.update((all) => all.filter((x) => x.id !== d.id));
    });
  }

  protected async signOutOthers(): Promise<void> {
    await this.run('others', async () => {
      await firstValueFrom(this.api.signOutOthers());
      this.devices.update((all) => all.filter((x) => x.current));
    });
  }

  protected signOut(): Promise<void> {
    return this.auth.signOut();
  }
}
