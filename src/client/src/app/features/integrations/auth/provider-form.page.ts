import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  signal,
  viewChild,
  type WritableSignal,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import type { AuthProvider, ProviderDiscovery } from '../../../core/api/models';
import { AuthApi } from '../../../core/auth/auth-api';
import { ApiError } from '../../../core/http/api-error';
import { useWideFooter } from '../../../layout/footer-wide';
import { PAGE_SETTINGS } from '../../../shared/page';
import { ButtonComponent } from '../../../shared/ui/button/button.component';
import { CodeBlockComponent } from '../../../shared/ui/code-block/code-block.component';
import { registerIcons } from '../../../shared/ui/icon/icon-registry';
import { NoticeComponent } from '../../../shared/ui/notice/notice.component';
import { OpenRowComponent } from '../../../shared/ui/open-row/open-row.component';
import { PageHeaderComponent } from '../../../shared/ui/page-header/page-header.component';
import { PasswordFieldComponent } from '../../../shared/ui/password-field/password-field.component';
import { RowControlDirective } from '../../../shared/ui/row/row-control.directive';
import { RowComponent } from '../../../shared/ui/row/row.component';
import { SaveRowComponent } from '../../../shared/ui/save-row/save-row.component';
import { SectionComponent } from '../../../shared/ui/section/section.component';
import { SheetComponent } from '../../../shared/ui/sheet/sheet.component';
import { SwitchComponent } from '../../../shared/ui/switch/switch.component';
import { TextFieldComponent } from '../../../shared/ui/text-field/text-field.component';
import { ACCOUNT_ICONS } from '../../account/account-icons';
import { PRESETS, preset, slug } from './presets';

const BACK = '/integrations/authentication';
const SAVED = '********';

const lines = (text: string): string[] =>
  text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
const asLines = (v: unknown): string => (Array.isArray(v) ? v.join('\n') : '');
const str = (v: unknown, fallback = ''): string => (typeof v === 'string' ? v : fallback);

/** Add a sign-in provider (`authentication/new`) or change one (`authentication/:id`). */
@Component({
  selector: 'crest-provider-form-page',
  imports: [
    ButtonComponent,
    CodeBlockComponent,
    NoticeComponent,
    OpenRowComponent,
    PageHeaderComponent,
    PasswordFieldComponent,
    RouterLink,
    RowComponent,
    RowControlDirective,
    SaveRowComponent,
    SectionComponent,
    SheetComponent,
    SwitchComponent,
    TextFieldComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: PAGE_SETTINGS },
  template: `@if (groups()) {
      <crest-page-header
        heading="Groups and claims"
        [sentence]="name()"
        [back]="{ to: here(), label: title() }"
      />
    } @else {
      <crest-page-header
        [heading]="title()"
        [sentence]="people()"
        [back]="{ to: back, label: 'Sign-in' }"
      >
        @if (existing() && !locked()) {
          <button actions crest-button variant="slip" (click)="dlg.open()">
            Remove this provider
          </button>
        }
      </crest-page-header>
    }
    @if (locked()) {
      <crest-notice tone="locked">
        <p>
          Set by the server's environment. This provider comes from CREST_OIDC_* settings, so it
          can't be changed here. Remove the settings to take it away.
        </p>
      </crest-notice>
    }
    @if (error()) {
      <crest-notice tone="problem">{{ error() }}</crest-notice>
    }
    @if (loadFailed()) {
      <crest-notice tone="problem"
        >Couldn't load that provider. It may have been removed.</crest-notice
      >
    } @else {
      <form
        class="flex flex-col gap-7 lg:gap-8"
        novalidate
        (submit)="$event.preventDefault(); save()"
      >
        @if (groups()) {
          <crest-section
            heading="Groups"
            description="Who the provider lets in, and who it makes an admin."
          >
            <crest-row
              label="Groups claim"
              hint="Where the provider lists a person's groups."
              [field]="true"
            >
              <crest-text-field
                bare
                [disabled]="locked()"
                [value]="groupsClaim()"
                (valueChange)="groupsClaim.set($event)"
              />
            </crest-row>
            <crest-row
              label="Allowed groups"
              hint="One per line. Leave empty to let in everyone the provider vouches for."
              [field]="true"
            >
              <textarea
                crestRowControl
                rows="3"
                [disabled]="locked()"
                [value]="allowed()"
                (input)="allowed.set($any($event.target).value)"
              ></textarea>
            </crest-row>
            <crest-row
              label="Admin groups"
              hint="One per line. Members are made admins each time they sign in."
              [field]="true"
            >
              <textarea
                crestRowControl
                rows="3"
                [disabled]="locked()"
                [value]="adminGroups()"
                (input)="adminGroups.set($any($event.target).value)"
              ></textarea>
            </crest-row>
          </crest-section>
          <crest-section
            heading="Claims"
            description="What crest asks for, and what it reads back."
          >
            <crest-row
              label="Scopes"
              hint="One per line."
              [problem]="problem('scopes')"
              [field]="true"
            >
              <textarea
                crestRowControl
                rows="3"
                [disabled]="locked()"
                [value]="scopes()"
                (input)="scopes.set($any($event.target).value)"
              ></textarea>
            </crest-row>
            <crest-row label="Username claim" [field]="true">
              <crest-text-field
                bare
                [disabled]="locked()"
                [value]="usernameClaim()"
                (valueChange)="usernameClaim.set($event)"
              />
            </crest-row>
            <crest-row label="Name claim" [field]="true">
              <crest-text-field
                bare
                [disabled]="locked()"
                [value]="nameClaim()"
                (valueChange)="nameClaim.set($event)"
              />
            </crest-row>
          </crest-section>
          <crest-section heading="Accounts and sessions">
            <crest-row
              label="Match by email"
              hint="Connect to an existing account with the same verified email. Only turn this on for a provider you trust."
            >
              <crest-switch
                bare
                [disabled]="locked()"
                [checked]="linkByEmail()"
                (asked)="linkByEmail.set($event)"
              />
            </crest-row>
            <crest-row label="End the provider session on sign out">
              <crest-switch
                bare
                [disabled]="locked()"
                [checked]="endSession()"
                (asked)="endSession.set($event)"
              />
            </crest-row>
            <crest-row label="Client authentication" [field]="true">
              <select
                crestRowControl
                [disabled]="locked()"
                [value]="method()"
                (change)="method.set($any($event.target).value)"
              >
                <option value="client_secret_basic">Secret in a header (most providers)</option>
                <option value="client_secret_post">Secret in the request body</option>
                <option value="none">No secret (public client)</option>
              </select>
            </crest-row>
          </crest-section>
        } @else {
          @if (!existing()) {
            <crest-section
              heading="Your provider"
              description="Pick yours and crest fills in what it can."
            >
              <crest-row label="Which provider?" [hint]="chosen().note" [field]="true">
                <select
                  crestRowControl
                  [value]="presetId()"
                  (change)="pick($any($event.target).value)"
                >
                  @for (p of presets; track p.id) {
                    <option [value]="p.id" [selected]="p.id === presetId()">{{ p.label }}</option>
                  }
                </select>
              </crest-row>
              <crest-row
                label="Name"
                hint="Shown on the sign-in button, like “Authelia”."
                [problem]="problem('name')"
                [field]="true"
              >
                <crest-text-field bare [value]="name()" (valueChange)="setName($event)" />
              </crest-row>
            </crest-section>
          }
          <crest-section
            heading="Register this address first"
            description="In your provider, add crest as a client and give it this redirect address."
          >
            <crest-row label="Redirect address" [field]="true">
              <crest-code-block [inline]="true" [text]="redirectUri()" label="Redirect address" />
            </crest-row>
          </crest-section>
          <crest-section heading="Connection" description="What your provider gave you for crest.">
            @if (existing()) {
              <crest-row label="Name" [problem]="problem('name')" [field]="true">
                <crest-text-field
                  bare
                  [disabled]="locked()"
                  [value]="name()"
                  (valueChange)="name.set($event)"
                />
              </crest-row>
            }
            <crest-row
              label="Issuer"
              [hint]="'The address of your provider, like ' + chosen().issuerHint"
              [problem]="problem('issuer')"
              [field]="true"
            >
              <crest-text-field
                bare
                type="url"
                [disabled]="locked()"
                [value]="issuer()"
                (valueChange)="issuer.set($event); discovery.set(null)"
              />
            </crest-row>
            <crest-row label="Client ID" [problem]="problem('clientId')" [field]="true">
              <crest-text-field
                bare
                [disabled]="locked()"
                [value]="clientId()"
                (valueChange)="clientId.set($event)"
              />
            </crest-row>
            <crest-row label="Client secret" [hint]="secretHint()" [field]="true">
              <crest-password-field
                bare
                autocomplete="new-password"
                [disabled]="locked()"
                [value]="clientSecret()"
                (valueChange)="clientSecret.set($event)"
              />
            </crest-row>
            <crest-row
              label="Check the connection"
              hint="Looks the provider up at its issuer address."
            >
              @if (discovery(); as d) {
                <span
                  under
                  class="text-sm"
                  role="status"
                  [class]="d.ok ? 'text-muted' : 'text-on-coral-soft'"
                  >{{
                    d.ok ? 'Found it.' + (d.pkce_s256 ? ' It supports PKCE.' : '') : d.error
                  }}</span
                >
              }
              <button
                crest-button
                type="button"
                variant="secondary"
                size="compact"
                [disabled]="!issuer().trim() || checking()"
                (click)="check()"
              >
                Check it
              </button>
            </crest-row>
          </crest-section>
          <crest-section
            heading="Who gets in"
            description="What people see on the sign-in page, and who can use it."
          >
            <crest-row label="Show on the sign-in page">
              <crest-switch
                bare
                [disabled]="locked()"
                [checked]="enabled()"
                (asked)="enabled.set($event)"
              />
            </crest-row>
            <crest-row
              label="Add people when they first sign in"
              hint="Off means only people you've added (or invited) can use this provider."
            >
              <crest-switch
                bare
                [disabled]="locked()"
                [checked]="autoRegister()"
                (asked)="autoRegister.set($event)"
              />
            </crest-row>
            <crest-row
              label="Button text"
              hint="Optional. Defaults to “Sign in with …”."
              [field]="true"
            >
              <crest-text-field
                bare
                [disabled]="locked()"
                [value]="buttonLabel()"
                (valueChange)="buttonLabel.set($event)"
              />
            </crest-row>
            <a
              crest-open-row
              [routerLink]="[]"
              [queryParams]="{ view: 'groups' }"
              label="Groups and claims"
              hint="Which groups get in, and who is an admin."
            ></a>
          </crest-section>
        }
        @if (!locked()) {
          <crest-save-row
            class="rounded-2xl border border-line"
            [dirty]="!existing() || changed()"
            [undoable]="changed()"
            [busy]="busy()"
            (undo)="undo()"
          />
        }
      </form>
    }

    <crest-sheet
      [kit]="true"
      heading="Remove this provider?"
      description="People who signed in with it keep their accounts. They can still sign in with a password, if they have one."
      #dlg
    >
      <button sheetFoot crest-button variant="ghost" size="compact" (click)="dlg.close()">
        Keep
      </button>
      <button
        sheetFoot
        crest-button
        variant="slip"
        size="compact"
        [disabled]="busy()"
        (click)="remove()"
      >
        Remove
      </button>
    </crest-sheet>`,
})
export class ProviderFormPage {
  private readonly api = inject(AuthApi);
  private readonly router = inject(Router);
  /** The route's `:id`; empty on `authentication/new`. */
  readonly id = input('');
  /** `?view=groups` shows the second view of the same draft. */
  readonly view = input<string | undefined>('');

  protected readonly back = BACK;
  protected readonly presets = PRESETS;
  protected readonly confirm = viewChild.required<SheetComponent>('dlg');

  protected readonly existing = signal<AuthProvider | null>(null);
  protected readonly locked = computed(() => this.existing()?.origin === 'env');
  protected readonly loadFailed = signal(false);
  protected readonly error = signal('');
  protected readonly busy = signal(false);
  protected readonly checking = signal(false);
  protected readonly discovery = signal<ProviderDiscovery | null>(null);

  protected readonly presetId = signal('other');
  protected readonly chosen = computed(() => preset(this.presetId()));
  protected readonly name = signal('');
  private nameTouched = false;
  protected readonly issuer = signal('');
  protected readonly clientId = signal('');
  protected readonly clientSecret = signal('');
  protected readonly secretWasSaved = signal(false);
  protected readonly autoRegister = signal(true);
  protected readonly buttonLabel = signal('');
  protected readonly groupsClaim = signal('groups');
  protected readonly allowed = signal('');
  protected readonly adminGroups = signal('');
  protected readonly scopes = signal(preset('other').scopes.join('\n'));
  protected readonly usernameClaim = signal('preferred_username');
  protected readonly nameClaim = signal('name');
  protected readonly linkByEmail = signal(false);
  protected readonly endSession = signal(false);
  protected readonly method = signal('client_secret_basic');
  protected readonly enabled = signal(true);

  protected readonly providerId = computed(() => this.existing()?.id ?? slug(this.name()));
  protected readonly redirectUri = computed(
    () =>
      this.existing()?.redirect_uri ??
      `${window.location.origin}/api/v1/auth/oidc/${this.providerId() || 'your-provider'}/callback`,
  );
  protected readonly secretHint = computed(() =>
    this.secretWasSaved()
      ? 'Saved. Leave empty to keep it, or type a new one.'
      : 'From your provider. Leave empty for a public client.',
  );
  protected readonly groups = computed(() => this.view() === 'groups');
  protected readonly title = computed(() => this.existing()?.name ?? 'Add a provider');
  protected readonly here = computed(() => `${BACK}/${this.existing()?.id ?? 'new'}`);
  protected readonly people = computed(() => {
    const n = this.existing()?.linked_users;
    if (n === undefined) return '';
    return n === 1 ? '1 person signs in with it.' : `${n} people sign in with it.`;
  });

  /** What stops a save, in page order: the main view's fields, then Groups and claims. */
  private readonly problems = computed(() => {
    const all = [
      { field: 'name', view: '', text: !this.providerId() && 'Give it a name.' },
      { field: 'issuer', view: '', text: !this.issuer().trim() && 'The issuer address is needed.' },
      { field: 'clientId', view: '', text: !this.clientId().trim() && 'The client ID is needed.' },
      {
        field: 'scopes',
        view: 'groups',
        text: !lines(this.scopes()).includes('openid') && 'Scopes must include openid.',
      },
    ];
    return all.filter((p): p is { field: string; view: string; text: string } => !!p.text);
  });
  private readonly tried = signal(false);
  private readonly start = signal('');
  protected readonly changed = computed(() => JSON.stringify(this.snapshot()) !== this.start());

  protected problem(field: string): string {
    return this.tried() ? (this.problems().find((p) => p.field === field)?.text ?? '') : '';
  }

  private readonly draft = {
    presetId: this.presetId,
    name: this.name,
    issuer: this.issuer,
    clientId: this.clientId,
    clientSecret: this.clientSecret,
    autoRegister: this.autoRegister,
    buttonLabel: this.buttonLabel,
    groupsClaim: this.groupsClaim,
    allowed: this.allowed,
    adminGroups: this.adminGroups,
    scopes: this.scopes,
    usernameClaim: this.usernameClaim,
    nameClaim: this.nameClaim,
    linkByEmail: this.linkByEmail,
    endSession: this.endSession,
    method: this.method,
    enabled: this.enabled,
  } as const;

  private snapshot(): unknown[] {
    return Object.values(this.draft).map((s) => s());
  }

  protected undo(): void {
    const values = JSON.parse(this.start()) as never[];
    Object.values(this.draft).forEach((s, i) => (s as WritableSignal<unknown>).set(values[i]));
    this.nameTouched = false;
    this.discovery.set(null);
    this.tried.set(false);
  }

  constructor() {
    useWideFooter();
    this.start.set(JSON.stringify(this.snapshot()));
    registerIcons(ACCOUNT_ICONS);
    queueMicrotask(() => void this.load());
  }

  private async load(): Promise<void> {
    const id = this.id();
    if (!id) return;
    try {
      this.fill(await firstValueFrom(this.api.provider(id)));
    } catch {
      this.loadFailed.set(true);
    }
  }

  private fill(p: AuthProvider): void {
    const c = p.config;
    this.existing.set(p);
    this.name.set(p.name);
    this.enabled.set(p.enabled);
    this.issuer.set(str(c['issuer']));
    this.clientId.set(str(c['client_id']));
    this.clientSecret.set('');
    this.secretWasSaved.set(c['client_secret'] === SAVED);
    this.autoRegister.set(c['auto_register'] !== false);
    this.buttonLabel.set(str(c['button_label']));
    this.groupsClaim.set(str(c['groups_claim']));
    this.allowed.set(asLines(c['allowed_groups']));
    this.adminGroups.set(asLines(c['admin_groups']));
    this.scopes.set(asLines(c['scopes']));
    this.usernameClaim.set(str(c['username_claim'], 'preferred_username'));
    this.nameClaim.set(str(c['display_name_claim'], 'name'));
    this.linkByEmail.set(c['link_by_email'] === true);
    this.endSession.set(c['end_provider_session'] === true);
    this.method.set(str(c['token_auth_method'], 'client_secret_basic'));
    this.start.set(JSON.stringify(this.snapshot()));
  }

  protected pick(id: string): void {
    const p = preset(id);
    this.presetId.set(p.id);
    this.groupsClaim.set(p.groupsClaim);
    this.scopes.set(p.scopes.join('\n'));
    if (!this.nameTouched && p.id !== 'other') this.name.set(p.label);
  }

  protected setName(v: string): void {
    this.nameTouched = true;
    this.name.set(v);
  }

  protected async check(): Promise<void> {
    this.checking.set(true);
    try {
      this.discovery.set(await firstValueFrom(this.api.discover(this.issuer().trim())));
    } catch (e) {
      this.discovery.set({
        ok: false,
        error: e instanceof ApiError ? e.message : 'Could not check.',
      } as ProviderDiscovery);
    } finally {
      this.checking.set(false);
    }
  }

  /** The OIDC settings as the API wants them. A secret left empty is sent as stars (keep what is saved). */
  private config(): Record<string, unknown> {
    const secret = this.clientSecret();
    const config: Record<string, unknown> = {
      issuer: this.issuer().trim(),
      client_id: this.clientId().trim(),
      token_auth_method: this.method(),
      scopes: lines(this.scopes()),
      username_claim: this.usernameClaim().trim(),
      display_name_claim: this.nameClaim().trim(),
      groups_claim: this.groupsClaim().trim() || null,
      allowed_groups: lines(this.allowed()),
      admin_groups: lines(this.adminGroups()),
      auto_register: this.autoRegister(),
      link_by_email: this.linkByEmail(),
      end_provider_session: this.endSession(),
      button_label: this.buttonLabel().trim() || null,
    };
    if (secret) config['client_secret'] = secret;
    else if (this.secretWasSaved()) config['client_secret'] = SAVED;
    return config;
  }

  protected async save(): Promise<void> {
    if (this.busy() || this.locked()) return;
    this.tried.set(true);
    const first = this.problems()[0];
    if (first) {
      if (first.view !== (this.view() ?? ''))
        await this.router.navigate([], { queryParams: { view: first.view || null } });
      return;
    }
    this.busy.set(true);
    this.error.set('');
    try {
      const existing = this.existing();
      if (existing) {
        await firstValueFrom(
          this.api.updateProvider(existing.id, {
            name: this.name().trim(),
            enabled: this.enabled(),
            config: this.config(),
          }),
        );
      } else {
        await firstValueFrom(
          this.api.createProvider({
            id: this.providerId(),
            name: this.name().trim(),
            enabled: this.enabled(),
            config: this.config(),
          }),
        );
      }
      await this.router.navigateByUrl(BACK);
    } catch (e) {
      this.error.set(this.explain(e));
    } finally {
      this.busy.set(false);
    }
  }

  private explain(e: unknown): string {
    if (e instanceof ApiError && e.code === 'conflict')
      return 'A provider with that id already exists. Change the name a little.';
    if (e instanceof ApiError && e.code === 'invalid') {
      return "Some of those settings didn't fit. Check the issuer (https, no extra parts) and the client ID.";
    }
    return e instanceof ApiError ? e.message : 'Something went wrong. Please try again.';
  }

  protected async remove(): Promise<void> {
    const existing = this.existing();
    if (!existing) return;
    this.busy.set(true);
    try {
      await firstValueFrom(this.api.deleteProvider(existing.id));
      this.confirm().close();
      await this.router.navigateByUrl(BACK);
    } catch (e) {
      this.confirm().close();
      this.error.set(this.explain(e));
    } finally {
      this.busy.set(false);
    }
  }
}
