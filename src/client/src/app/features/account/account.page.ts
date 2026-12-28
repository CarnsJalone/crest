import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
  viewChild,
  type WritableSignal,
} from '@angular/core';
import { DatePipe } from '@angular/common';
import { firstValueFrom } from 'rxjs';
import type { AuthStatus, Device } from '../../core/api/models';
import { AuthApi } from '../../core/auth/auth-api';
import { AuthStore } from '../../core/auth/auth.store';
import { ApiError } from '../../core/http/api-error';
import { useWideFooter } from '../../layout/footer-wide';
import { SETTINGS_ITEMS } from '../../layout/nav';
import { useTabs } from '../../layout/page-tabs';
import { PAGE_SETTINGS } from '../../shared/page';
import { ButtonComponent } from '../../shared/ui/button/button.component';
import { registerIcons } from '../../shared/ui/icon/icon-registry';
import { ListRowComponent } from '../../shared/ui/list-row/list-row.component';
import { NoticeComponent } from '../../shared/ui/notice/notice.component';
import { PageHeaderComponent } from '../../shared/ui/page-header/page-header.component';
import { PageTabsComponent } from '../../shared/ui/page-tabs/page-tabs.component';
import { PasswordFieldComponent } from '../../shared/ui/password-field/password-field.component';
import { RowComponent } from '../../shared/ui/row/row.component';
import { SaveRowComponent } from '../../shared/ui/save-row/save-row.component';
import { SectionComponent } from '../../shared/ui/section/section.component';
import { SheetComponent } from '../../shared/ui/sheet/sheet.component';
import { SwitchComponent } from '../../shared/ui/switch/switch.component';
import { TextFieldComponent } from '../../shared/ui/text-field/text-field.component';
import { signInReason } from '../auth/auth-error';
import { ReportsApi } from '../reports/reports-api';
import { deviceTimezone, MIN_PASSWORD } from '../auth/setup.page';
import { ACCOUNT_ICONS } from './account-icons';

const NEXT = '/settings/account';

/** Settings › Account: your own name, time zone, password, connected sign-ins and devices. */
@Component({
  selector: 'crest-account-page',
  imports: [
    ButtonComponent,
    DatePipe,
    ListRowComponent,
    NoticeComponent,
    PageHeaderComponent,
    PageTabsComponent,
    PasswordFieldComponent,
    RowComponent,
    SaveRowComponent,
    SectionComponent,
    SheetComponent,
    SwitchComponent,
    TextFieldComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: PAGE_SETTINGS },
  template: `<crest-page-tabs [items]="tabs()" label="Settings" />
    <crest-page-header
      heading="Account"
      [sentence]="signedInAs()"
      [back]="{ to: '/settings', label: 'Settings' }"
      [inTabs]="true"
    >
      <button
        actions
        crest-button
        variant="ghost"
        [strong]="true"
        icon="log-out"
        (click)="signOut()"
      >
        Sign out
      </button>
    </crest-page-header>
    @if (notice(); as n) {
      <crest-notice status>{{ n }}</crest-notice>
    }
    @if (error()) {
      <crest-notice tone="problem">{{ error() }}</crest-notice>
    }
    @if (me(); as m) {
      <form (submit)="$event.preventDefault(); saveProfile()">
        <crest-section
          heading="About you"
          description="What crest calls you, and the clock your days follow."
        >
          <crest-row label="Your name" hint="What crest calls you in its greetings." [field]="true">
            <crest-text-field
              bare
              autocomplete="name"
              [value]="name()"
              (valueChange)="edit(name, $event)"
            />
          </crest-row>
          <crest-row
            label="Time zone"
            hint="For example America/New_York. Your days and reports follow it."
            [field]="true"
          >
            @if (suggestion(); as tz) {
              <button
                under
                type="button"
                class="min-h-11 w-fit text-left text-sm underline underline-offset-4"
                (click)="edit(timezone, tz)"
              >
                This device says {{ tz }}. Use it
              </button>
            }
            <crest-text-field bare [value]="timezone()" (valueChange)="edit(timezone, $event)" />
          </crest-row>
          <crest-save-row
            [dirty]="dirty()"
            [busy]="busy() === 'profile' || !profileChanged()"
            [saved]="saved()"
            (undo)="undo()"
          />
        </crest-section>
      </form>

      <crest-section
        heading="Signing in"
        description="Your password, and the providers connected to this account."
      >
        <crest-row
          label="Password"
          [hint]="
            m.has_password
              ? 'You can sign in with a password.'
              : 'No password yet. You sign in through a provider.'
          "
        >
          <button crest-button variant="ghost" size="compact" (click)="openPassword()">
            {{ m.has_password ? 'Change password' : 'Set a password' }}
          </button>
        </crest-row>
        @for (i of m.identities; track i.id) {
          <crest-row [label]="i.provider_name" [hint]="i.email ?? ''">
            <button
              crest-button
              variant="ghost"
              size="compact"
              [attr.aria-label]="'Disconnect ' + i.provider_name"
              (click)="disconnect(i.id)"
              [disabled]="busy() === i.id"
            >
              Disconnect
            </button>
          </crest-row>
        }
        @for (p of connectable(); track p.id) {
          <crest-row [label]="p.name" hint="Not connected. Use it to sign in here too.">
            <a
              crest-button
              variant="secondary"
              size="compact"
              [attr.aria-label]="'Connect ' + p.name"
              [href]="connectHref(p.id)"
            >
              Connect
            </a>
          </crest-row>
        }
      </crest-section>

      <crest-section
        heading="Where you're signed in"
        description="Sign out anything you don't recognise."
      >
        @for (d of devices(); track d.id) {
          <crest-list-row
            icon="smartphone"
            [title]="d.label"
            [badges]="d.current ? [{ text: 'This device' }] : []"
            [detail]="'Last used ' + (d.last_seen_at | date: 'MMM d, h:mm a')"
          >
            @if (!d.current) {
              <button
                crest-button
                variant="ghost"
                size="compact"
                [attr.aria-label]="'Sign out ' + d.label"
                (click)="revoke(d)"
                [disabled]="busy() === d.id"
              >
                Sign out
              </button>
            }
          </crest-list-row>
        }
        @if (others()) {
          <crest-row label="Every other device">
            <button
              crest-button
              variant="ghost"
              size="compact"
              (click)="signOutOthers()"
              [disabled]="busy() === 'others'"
            >
              Sign out everywhere else
            </button>
          </crest-row>
        }
      </crest-section>

      <crest-section heading="Reports" description="What your reports show.">
        <crest-row
          label="Days since my last slip"
          hint="Adds a count under Day by day. It starts over after a slip."
        >
          @if (countError()) {
            <span under role="alert" class="text-sm text-on-coral-soft">{{ countError() }}</span>
          }
          <crest-switch bare [checked]="countsDays()" (asked)="setCountsDays($event)" />
        </crest-row>
      </crest-section>
    }

    <crest-sheet
      [kit]="true"
      [heading]="me()?.has_password ? 'Change password' : 'Set a password'"
      description="Your other devices will be signed out."
      #sheet
    >
      <form
        id="password-form"
        class="divide-y divide-line border-t border-line"
        (submit)="$event.preventDefault(); savePassword()"
      >
        @if (sheetError()) {
          <crest-notice tone="problem" class="m-4">{{ sheetError() }}</crest-notice>
        }
        @if (me()?.has_password) {
          <crest-row label="Current password" [field]="true">
            <crest-password-field
              bare
              autocomplete="current-password"
              [value]="current()"
              (valueChange)="current.set($event)"
            />
          </crest-row>
        }
        <crest-row label="New password" [hint]="'At least ' + min + ' characters.'" [field]="true">
          <crest-password-field
            bare
            autocomplete="new-password"
            [value]="fresh()"
            (valueChange)="fresh.set($event)"
          />
        </crest-row>
      </form>
      <button sheetFoot crest-button variant="ghost" size="compact" (click)="sheet.close()">
        Cancel
      </button>
      <button
        sheetFoot
        crest-button
        size="compact"
        type="submit"
        form="password-form"
        [disabled]="busy() === 'password' || !passwordReady()"
      >
        Save password
      </button>
    </crest-sheet>`,
})
export class AccountPage {
  private readonly auth = inject(AuthStore);
  private readonly api = inject(AuthApi);
  private readonly reports = inject(ReportsApi);
  private readonly sheet = viewChild.required<SheetComponent>('sheet');

  protected readonly me = this.auth.me;
  protected readonly min = MIN_PASSWORD;
  protected readonly name = signal(this.auth.me()?.display_name ?? '');
  protected readonly timezone = signal(this.auth.me()?.timezone ?? 'UTC');
  protected readonly devices = signal<Device[]>([]);
  protected readonly providers = signal<AuthStatus['providers']>([]);
  protected readonly countsDays = signal(false);
  /** Said beside the switch: the page's own notice is a long way up on a phone. */
  protected readonly countError = signal('');
  protected readonly busy = signal('');
  protected readonly error = signal('');
  protected readonly sheetError = signal('');
  protected readonly notice = signal('');
  protected readonly current = signal('');
  protected readonly fresh = signal('');

  protected readonly tabs = useTabs(SETTINGS_ITEMS);
  protected readonly saved = signal(false);
  protected readonly signedInAs = computed(() => {
    const m = this.me();
    return m ? `Signed in as ${m.username}${m.role === 'admin' ? ', an admin' : ''}.` : '';
  });
  protected readonly dirty = computed(
    () => this.name() !== this.me()?.display_name || this.timezone() !== this.me()?.timezone,
  );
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
    useWideFooter();
    registerIcons(ACCOUNT_ICONS);
    const query = new URLSearchParams(window.location.search);
    const reason = signInReason(query.get('error'));
    if (reason) this.error.set(reason);
    if (query.get('connected')) this.notice.set('Connected. You can use it to sign in now.');
    void this.load();
    void this.loadReports();
  }

  private async loadReports(): Promise<void> {
    try {
      const chosen = await firstValueFrom(this.reports.settings());
      this.countsDays.set(chosen.show_days_since_slip);
    } catch {
      this.countError.set("Couldn't load this setting. Try again in a moment.");
    }
  }

  /** The switch shows what is saved: it moves once the server says so. */
  protected async setCountsDays(on: boolean): Promise<void> {
    this.countError.set('');
    try {
      const chosen = await firstValueFrom(
        this.reports.updateSettings({ show_days_since_slip: on }),
      );
      this.countsDays.set(chosen.show_days_since_slip);
    } catch {
      await this.loadReports();
      this.countError.set("Couldn't save that. Try again in a moment.");
    }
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

  protected edit(field: WritableSignal<string>, value: string): void {
    this.saved.set(false);
    field.set(value);
  }

  protected undo(): void {
    this.name.set(this.me()?.display_name ?? '');
    this.timezone.set(this.me()?.timezone ?? 'UTC');
  }

  protected async saveProfile(): Promise<void> {
    if (!this.profileChanged()) return;
    await this.run('profile', async () => {
      const me = await firstValueFrom(
        this.api.updateMe({ display_name: this.name().trim(), timezone: this.timezone().trim() }),
      );
      this.auth.set(me);
      this.name.set(me.display_name);
      this.timezone.set(me.timezone);
      this.saved.set(true);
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
