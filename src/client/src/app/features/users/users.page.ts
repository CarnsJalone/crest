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
import { PAGE } from '../../shared/page';
import { AlertComponent } from '../../shared/ui/alert/alert.component';
import { BackLinkComponent } from '../../shared/ui/back-link/back-link.component';
import { ButtonComponent } from '../../shared/ui/button/button.component';
import { EmptyStateComponent } from '../../shared/ui/empty-state/empty-state.component';
import { registerIcons } from '../../shared/ui/icon/icon-registry';
import { PageTitleComponent } from '../../shared/ui/page-title/page-title.component';
import { PasswordFieldComponent } from '../../shared/ui/password-field/password-field.component';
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
    AlertComponent,
    BackLinkComponent,
    ButtonComponent,
    DatePipe,
    EmptyStateComponent,
    PageTitleComponent,
    PasswordFieldComponent,
    SheetComponent,
    SwitchComponent,
    TextFieldComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: PAGE },
  template: `<crest-back-link to="/settings" label="Settings" />
    <crest-page-title>Users</crest-page-title>
    <p class="text-muted">
      Everyone gets their own private journal. Admins can also change the swells, breaks and
      principles that everyone shares.
    </p>
    @if (error()) {
      <crest-alert [message]="error()" />
    }
    @if (loaded() && !users().length) {
      <crest-empty-state heading="No one here yet." detail="Add the first person." icon="users" />
    }
    <ul class="flex flex-col divide-y divide-line rounded-2xl border border-line bg-surface">
      @for (u of users(); track u.id) {
        <li>
          <button
            type="button"
            class="tap flex w-full flex-col items-start gap-1 p-4 text-left"
            (click)="edit(u)"
          >
            <span class="flex flex-wrap items-center gap-2">
              <span class="text-lg font-semibold wrap-break-word">{{ u.display_name }}</span>
              @if (u.role === 'admin') {
                <span
                  class="rounded-full bg-primary-soft px-2.5 py-0.5 text-sm font-medium text-on-primary-soft"
                  >Admin</span
                >
              }
              @if (u.disabled) {
                <span
                  class="rounded-full bg-coral-soft px-2.5 py-0.5 text-sm font-medium text-on-coral-soft"
                  >Switched off</span
                >
              }
            </span>
            <span class="text-sm text-muted wrap-break-word"
              >{{ u.username }} · {{ methods(u) }}</span
            >
            <span class="text-sm text-muted">
              {{
                u.last_login_at
                  ? 'Last here ' + (u.last_login_at | date: 'MMM d')
                  : 'Has not signed in yet'
              }}
            </span>
          </button>
        </li>
      }
    </ul>
    <button crest-button icon="plus" class="self-start" (click)="add()">Add a user</button>

    <crest-sheet
      [heading]="mode() === 'new' ? 'Add a user' : form().display_name || 'Edit user'"
      #sheet
    >
      <form class="flex flex-col gap-4" (submit)="$event.preventDefault(); save()">
        @if (sheetError()) {
          <crest-alert [message]="sheetError()" />
        }
        @if (mode() === 'new') {
          <crest-text-field
            label="Username"
            hint="What they type to sign in."
            autocomplete="off"
            [value]="form().username"
            (valueChange)="patch({ username: $event })"
          />
        }
        <crest-text-field
          label="Name"
          hint="What crest calls them."
          [value]="form().display_name"
          (valueChange)="patch({ display_name: $event })"
        />
        <crest-text-field
          label="Email"
          type="email"
          hint="Optional. Lets a connected provider match this person to their account."
          [value]="form().email"
          (valueChange)="patch({ email: $event })"
        />
        <crest-switch
          label="Admin"
          hint="Can add people and change shared settings."
          [checked]="form().admin"
          (checkedChange)="patch({ admin: $event })"
        />
        @if (mode() === 'edit') {
          <crest-switch
            label="Switched off"
            hint="They can't sign in, and anywhere they're signed in ends."
            [checked]="form().disabled"
            (checkedChange)="patch({ disabled: $event })"
          />
        } @else {
          <crest-password-field
            label="Password"
            [hint]="
              'Optional, at least ' +
              min +
              ' characters. Leave it empty if they will sign in through a provider.'
            "
            autocomplete="new-password"
            [value]="form().password"
            (valueChange)="patch({ password: $event })"
          />
        }
        <button
          crest-button
          type="submit"
          [full]="true"
          [disabled]="busy() === 'save' || !canSave()"
        >
          {{ mode() === 'new' ? 'Add user' : 'Save' }}
        </button>
      </form>

      @if (mode() === 'edit' && selected(); as u) {
        <section class="flex flex-col gap-3 border-t border-line pt-4" aria-label="More">
          <crest-password-field
            label="New password"
            [hint]="'Sets it now and signs them out everywhere. At least ' + min + ' characters.'"
            autocomplete="new-password"
            [value]="reset()"
            (valueChange)="reset.set($event)"
          />
          <button
            crest-button
            variant="secondary"
            class="self-start"
            [disabled]="busy() === 'reset' || reset().length < min"
            (click)="resetPassword(u)"
          >
            Set password
          </button>
          <button
            crest-button
            variant="ghost"
            class="self-start"
            [disabled]="busy() === 'out'"
            (click)="signOut(u)"
          >
            Sign out everywhere
          </button>
          @if (u.id !== me()?.id) {
            @if (!confirming()) {
              <button crest-button variant="slip" class="self-start" (click)="confirming.set(true)">
                Delete this user
              </button>
            } @else {
              <p class="rounded-2xl bg-coral-soft p-4 text-on-coral-soft" role="alert">
                This deletes {{ u.display_name }} and every wave they logged. It can't be undone.
              </p>
              <div class="flex flex-wrap gap-2">
                <button
                  crest-button
                  variant="slip"
                  [disabled]="busy() === 'delete'"
                  (click)="remove(u)"
                >
                  Delete for good
                </button>
                <button crest-button variant="ghost" (click)="confirming.set(false)">Keep</button>
              </div>
            }
          }
        </section>
      }
    </crest-sheet>`,
})
export class UsersPage {
  private readonly api = inject(AuthApi);
  private readonly auth = inject(AuthStore);
  private readonly sheet = viewChild.required<SheetComponent>('sheet');

  protected readonly min = MIN_PASSWORD;
  protected readonly me = this.auth.me;
  protected readonly users = signal<User[]>([]);
  protected readonly loaded = signal(false);
  protected readonly error = signal('');
  protected readonly sheetError = signal('');
  protected readonly busy = signal('');
  protected readonly mode = signal<Mode>('new');
  protected readonly selected = signal<User | null>(null);
  protected readonly confirming = signal(false);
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

  protected methods = (u: User): string => u.sign_in_methods.join(', ') || 'No way to sign in';

  protected patch(p: Partial<ReturnType<typeof blank>>): void {
    this.form.update((f) => ({ ...f, ...p }));
  }

  private show(mode: Mode, user: User | null): void {
    this.mode.set(mode);
    this.selected.set(user);
    this.confirming.set(false);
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

  private async act(key: string, work: () => Promise<void>, close = false): Promise<void> {
    this.busy.set(key);
    this.sheetError.set('');
    try {
      await work();
      if (close) this.sheet().close();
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
      true,
    );
  }

  /** Reload the list; if the admin edited their own row, keep the signed-in details current too. */
  private async refresh(editedId?: string): Promise<void> {
    this.users.set(await firstValueFrom(this.api.users()));
    if (editedId && editedId === this.me()?.id) this.auth.set(await firstValueFrom(this.api.me()));
  }

  protected async resetPassword(u: User): Promise<void> {
    await this.act('reset', async () => {
      await firstValueFrom(this.api.setUserPassword(u.id, this.reset()));
      this.reset.set('');
      await this.refresh();
    });
  }

  protected async signOut(u: User): Promise<void> {
    await this.act('out', () => firstValueFrom(this.api.signUserOut(u.id)));
  }

  protected async remove(u: User): Promise<void> {
    await this.act(
      'delete',
      async () => {
        await firstValueFrom(this.api.deleteUser(u.id));
        await this.refresh();
      },
      true,
    );
  }
}

function blank() {
  return { username: '', display_name: '', email: '', admin: false, disabled: false, password: '' };
}
