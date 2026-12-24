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
import type { User } from '../../core/api/models';
import { AuthApi } from '../../core/auth/auth-api';
import { AuthStore } from '../../core/auth/auth.store';
import { ApiError } from '../../core/http/api-error';
import { useWideFooter } from '../../layout/footer-wide';
import { SETTINGS_ITEMS } from '../../layout/nav';
import { useTabs } from '../../layout/page-tabs';
import { PAGE_SETTINGS } from '../../shared/page';
import { ButtonComponent } from '../../shared/ui/button/button.component';
import { EmptyRowComponent } from '../../shared/ui/empty-row/empty-row.component';
import { registerIcons } from '../../shared/ui/icon/icon-registry';
import { ListRowComponent, type RowBadge } from '../../shared/ui/list-row/list-row.component';
import { NoticeComponent } from '../../shared/ui/notice/notice.component';
import { PageHeaderComponent } from '../../shared/ui/page-header/page-header.component';
import { PageTabsComponent } from '../../shared/ui/page-tabs/page-tabs.component';
import { PasswordFieldComponent } from '../../shared/ui/password-field/password-field.component';
import { RowComponent } from '../../shared/ui/row/row.component';
import { SectionComponent } from '../../shared/ui/section/section.component';
import { SheetComponent } from '../../shared/ui/sheet/sheet.component';
import { SwitchComponent } from '../../shared/ui/switch/switch.component';
import { TextFieldComponent } from '../../shared/ui/text-field/text-field.component';
import { ACCOUNT_ICONS } from '../account/account-icons';
import { MIN_PASSWORD } from '../auth/setup.page';

type Mode = 'new' | 'edit';

/** Settings › Users: who can sign in. Admins add people, switch accounts off, and reset passwords. */
@Component({
  selector: 'crest-users-page',
  imports: [
    ButtonComponent,
    EmptyRowComponent,
    ListRowComponent,
    NoticeComponent,
    PageHeaderComponent,
    PageTabsComponent,
    PasswordFieldComponent,
    RowComponent,
    SectionComponent,
    SheetComponent,
    SwitchComponent,
    TextFieldComponent,
  ],
  providers: [DatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: PAGE_SETTINGS },
  template: `<crest-page-tabs [items]="tabs()" label="Settings" />
    <crest-page-header
      heading="Users"
      sentence="Everyone gets their own private journal."
      [back]="{ to: '/settings', label: 'Settings' }"
      [inTabs]="true"
    >
      <button actions crest-button icon="plus" (click)="add()">Add a user</button>
    </crest-page-header>
    @if (error()) {
      <crest-notice tone="problem">{{ error() }}</crest-notice>
    }
    <crest-section
      heading="Everyone here"
      layout="full"
      description="Admins can also change the swells, breaks and principles that everyone shares."
    >
      @if (loaded() && !users().length) {
        <crest-empty-row text="No one here yet. Add the first person." />
      }
      <ul class="divide-y divide-line">
        @for (u of users(); track u.id) {
          <li>
            <crest-list-row
              [avatar]="u.display_name"
              [title]="u.display_name"
              [detail]="u.username"
              [badges]="badges(u)"
              [facts]="[methods(u), lastHere(u)]"
              [openLabel]="'Edit ' + u.display_name"
              (opened)="edit(u)"
            />
          </li>
        }
      </ul>
    </crest-section>

    <crest-sheet
      [kit]="true"
      [heading]="mode() === 'new' ? 'Add a user' : selected()?.display_name || 'Edit user'"
      [description]="mode() === 'edit' ? (selected()?.username ?? '') : ''"
      #sheet
    >
      <form
        id="user-form"
        class="divide-y divide-line border-t border-line"
        (submit)="$event.preventDefault(); save()"
      >
        @if (sheetError()) {
          <crest-notice tone="problem" class="m-4">{{ sheetError() }}</crest-notice>
        }
        @if (mode() === 'new') {
          <crest-row label="Username" hint="What they type to sign in." [field]="true">
            <crest-text-field
              bare
              [value]="form().username"
              (valueChange)="patch({ username: $event })"
            />
          </crest-row>
        }
        <crest-row label="Name" hint="What crest calls them." [field]="true">
          <crest-text-field
            bare
            [value]="form().display_name"
            (valueChange)="patch({ display_name: $event })"
          />
        </crest-row>
        <crest-row
          label="Email"
          hint="Optional. Lets a connected provider match this person to their account."
          [field]="true"
        >
          <crest-text-field
            bare
            type="email"
            [value]="form().email"
            (valueChange)="patch({ email: $event })"
          />
        </crest-row>
        <crest-row label="Admin" hint="Can add people and change shared settings.">
          <crest-switch bare [checked]="form().admin" (asked)="patch({ admin: $event })" />
        </crest-row>
        @if (mode() === 'edit') {
          <crest-row
            label="Switched off"
            hint="They can't sign in, and anywhere they're signed in ends."
          >
            <crest-switch bare [checked]="form().disabled" (asked)="patch({ disabled: $event })" />
          </crest-row>
        } @else {
          <crest-row
            label="Password"
            [hint]="
              'Optional, at least ' +
              min +
              ' characters. Leave it empty if they will sign in through a provider.'
            "
            [field]="true"
          >
            <crest-password-field
              bare
              autocomplete="new-password"
              [value]="form().password"
              (valueChange)="patch({ password: $event })"
            />
          </crest-row>
        }
      </form>
      @if (mode() === 'edit' && selected(); as u) {
        <section class="divide-y divide-line border-t border-line" aria-label="More">
          <crest-row label="New password" hint="Signs them out everywhere.">
            <button crest-button variant="ghost" size="compact" (click)="askPassword()">
              Set password
            </button>
          </crest-row>
          <crest-row label="Every device">
            <button
              crest-button
              variant="ghost"
              size="compact"
              [disabled]="busy() === 'out'"
              (click)="signOut(u)"
            >
              Sign out everywhere
            </button>
          </crest-row>
          @if (u.id !== me()?.id) {
            <crest-row label="Delete this user">
              <button
                crest-button
                variant="slip"
                size="compact"
                aria-label="Delete this user"
                (click)="askDelete()"
              >
                Delete
              </button>
            </crest-row>
          }
        </section>
      }
      <button sheetFoot crest-button variant="ghost" size="compact" (click)="sheet.close()">
        Cancel
      </button>
      <button
        sheetFoot
        crest-button
        size="compact"
        type="submit"
        form="user-form"
        [disabled]="busy() === 'save' || !canSave()"
      >
        {{ mode() === 'new' ? 'Add user' : 'Save' }}
      </button>
    </crest-sheet>

    <crest-sheet
      [kit]="true"
      heading="Set a new password"
      [description]="
        (selected()?.display_name ?? '') +
        ' will be signed out everywhere. Tell them the new one yourself.'
      "
      #password
    >
      <form
        id="reset-form"
        class="border-t border-line"
        (submit)="$event.preventDefault(); resetPassword()"
      >
        @if (sheetError()) {
          <crest-notice tone="problem" class="m-4">{{ sheetError() }}</crest-notice>
        }
        <crest-row label="New password" [hint]="'At least ' + min + ' characters.'" [field]="true">
          <crest-password-field
            bare
            autocomplete="new-password"
            [value]="reset()"
            (valueChange)="reset.set($event)"
          />
        </crest-row>
      </form>
      <button sheetFoot crest-button variant="ghost" size="compact" (click)="password.close()">
        Cancel
      </button>
      <button
        sheetFoot
        crest-button
        size="compact"
        type="submit"
        form="reset-form"
        [disabled]="busy() === 'reset' || reset().length < min"
      >
        Set password
      </button>
    </crest-sheet>

    <crest-sheet
      [kit]="true"
      [heading]="'Delete ' + (selected()?.display_name ?? '') + '?'"
      [description]="deleteWarning()"
      #confirm
    >
      @if (sheetError()) {
        <crest-notice tone="problem" class="m-4">{{ sheetError() }}</crest-notice>
      }
      <button sheetFoot crest-button variant="ghost" size="compact" (click)="confirm.close()">
        Keep
      </button>
      <button
        sheetFoot
        crest-button
        variant="slip"
        size="compact"
        [disabled]="busy() === 'delete'"
        (click)="remove()"
      >
        Delete for good
      </button>
    </crest-sheet>`,
})
export class UsersPage {
  private readonly api = inject(AuthApi);
  private readonly auth = inject(AuthStore);
  private readonly sheet = viewChild.required<SheetComponent>('sheet');
  private readonly password = viewChild.required<SheetComponent>('password');
  private readonly confirm = viewChild.required<SheetComponent>('confirm');
  private readonly date = inject(DatePipe);
  protected readonly tabs = useTabs(SETTINGS_ITEMS);

  protected readonly min = MIN_PASSWORD;
  protected readonly me = this.auth.me;
  protected readonly users = signal<User[]>([]);
  protected readonly loaded = signal(false);
  protected readonly error = signal('');
  protected readonly sheetError = signal('');
  protected readonly busy = signal('');
  protected readonly mode = signal<Mode>('new');
  protected readonly selected = signal<User | null>(null);
  protected readonly reset = signal('');
  protected readonly form = signal(blank());
  protected readonly canSave = computed(
    () =>
      !!this.form().display_name.trim() &&
      (this.mode() === 'edit' ||
        (!!this.form().username.trim() &&
          (!this.form().password || this.form().password.length >= MIN_PASSWORD))),
  );

  constructor() {
    useWideFooter();
    registerIcons(ACCOUNT_ICONS);
    void this.load();
  }

  private async load(): Promise<void> {
    try {
      this.users.set(await firstValueFrom(this.api.users()));
      this.loaded.set(true);
    } catch {
      this.error.set("Couldn't load the users. Try again in a moment.");
    }
  }

  protected deleteWarning(): string {
    const name = this.selected()?.display_name ?? '';
    return `This deletes ${name} and every wave they logged. It can't be undone.`;
  }

  protected methods(u: User): string {
    const names = u.sign_in_methods.map((m) => (m === 'password' ? 'Password' : m));
    return names.join(', ') || 'No way to sign in';
  }

  protected lastHere(u: User): string {
    return u.last_login_at
      ? `Last here ${this.date.transform(u.last_login_at, 'MMM d')}`
      : 'Has not signed in yet';
  }

  protected badges(u: User): readonly RowBadge[] {
    return [
      ...(u.role === 'admin' ? [{ text: 'Admin' }] : []),
      ...(u.disabled ? [{ text: 'Switched off', problem: true }] : []),
    ];
  }

  protected patch(p: Partial<ReturnType<typeof blank>>): void {
    this.form.update((f) => ({ ...f, ...p }));
  }

  private show(mode: Mode, user: User | null): void {
    this.mode.set(mode);
    this.selected.set(user);
    this.reset.set('');
    this.sheetError.set('');
    this.form.set(
      user
        ? {
            username: user.username,
            display_name: user.display_name,
            email: user.email ?? '',
            admin: user.role === 'admin',
            disabled: user.disabled,
            password: '',
          }
        : blank(),
    );
    this.sheet().open();
  }

  protected add(): void {
    this.show('new', null);
  }

  protected edit(u: User): void {
    this.show('edit', u);
  }

  /** One pop-up at a time: the edit one closes before the next opens. */
  protected askPassword(): void {
    this.reset.set('');
    this.sheetError.set('');
    this.sheet().close();
    this.password().open();
  }

  protected askDelete(): void {
    this.sheetError.set('');
    this.sheet().close();
    this.confirm().open();
  }

  private async act(key: string, work: () => Promise<void>, close?: SheetComponent): Promise<void> {
    this.busy.set(key);
    this.sheetError.set('');
    try {
      await work();
      close?.close();
    } catch (e) {
      this.sheetError.set(
        e instanceof ApiError ? e.message : 'Something went wrong. Please try again.',
      );
    } finally {
      this.busy.set('');
    }
  }

  protected async save(): Promise<void> {
    if (!this.canSave()) return;
    const f = this.form();
    const u = this.selected();
    await this.act(
      'save',
      async () => {
        if (this.mode() === 'new') {
          await firstValueFrom(
            this.api.createUser({
              username: f.username.trim(),
              display_name: f.display_name.trim(),
              email: f.email.trim() || undefined,
              role: f.admin ? 'admin' : 'member',
              password: f.password || undefined,
            }),
          );
        } else if (u) {
          await firstValueFrom(
            this.api.updateUser(u.id, {
              display_name: f.display_name.trim(),
              email: f.email.trim() || undefined,
              role: f.admin ? 'admin' : 'member',
              disabled: f.disabled,
            }),
          );
        }
        await this.refresh(u?.id);
      },
      this.sheet(),
    );
  }

  /** Reload the list; if the admin edited their own row, keep the signed-in details current too. */
  private async refresh(editedId?: string): Promise<void> {
    this.users.set(await firstValueFrom(this.api.users()));
    if (editedId && editedId === this.me()?.id) this.auth.set(await firstValueFrom(this.api.me()));
  }

  protected async resetPassword(): Promise<void> {
    const u = this.selected();
    if (!u || this.reset().length < MIN_PASSWORD) return;
    await this.act(
      'reset',
      async () => {
        await firstValueFrom(this.api.setUserPassword(u.id, this.reset()));
        this.reset.set('');
        await this.refresh();
      },
      this.password(),
    );
  }

  protected async signOut(u: User): Promise<void> {
    await this.act('out', () => firstValueFrom(this.api.signUserOut(u.id)));
  }

  protected async remove(): Promise<void> {
    const u = this.selected();
    if (!u) return;
    await this.act(
      'delete',
      async () => {
        await firstValueFrom(this.api.deleteUser(u.id));
        await this.refresh();
      },
      this.confirm(),
    );
  }
}

function blank() {
  return { username: '', display_name: '', email: '', admin: false, disabled: false, password: '' };
}
