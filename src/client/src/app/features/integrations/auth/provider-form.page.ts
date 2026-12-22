import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import type { AuthProvider, ProviderDiscovery } from '../../../core/api/models';
import { AuthApi } from '../../../core/auth/auth-api';
import { ApiError } from '../../../core/http/api-error';
import { PAGE } from '../../../shared/page';
import { AlertComponent } from '../../../shared/ui/alert/alert.component';
import { BackLinkComponent } from '../../../shared/ui/back-link/back-link.component';
import { ButtonComponent } from '../../../shared/ui/button/button.component';
import { CodeBlockComponent } from '../../../shared/ui/code-block/code-block.component';
import { registerIcons } from '../../../shared/ui/icon/icon-registry';
import { LockBadgeComponent } from '../../../shared/ui/lock-badge/lock-badge.component';
import { PageTitleComponent } from '../../../shared/ui/page-title/page-title.component';
import { PasswordFieldComponent } from '../../../shared/ui/password-field/password-field.component';
import { SheetComponent } from '../../../shared/ui/sheet/sheet.component';
import { SwitchComponent } from '../../../shared/ui/switch/switch.component';
import { TextFieldComponent } from '../../../shared/ui/text-field/text-field.component';
import { ACCOUNT_ICONS } from '../../account/account-icons';
import { PRESETS, preset, slug } from './presets';

const BACK = '/settings/integrations/authentication';
const SAVED = '********';
const AREA = 'rounded-xl border border-line-strong bg-surface px-4 py-3 text-ink';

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
    AlertComponent,
    BackLinkComponent,
    ButtonComponent,
    CodeBlockComponent,
    LockBadgeComponent,
    PageTitleComponent,
    PasswordFieldComponent,
    SheetComponent,
    SwitchComponent,
    TextFieldComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: PAGE },
  template: `<crest-back-link [to]="back" label="Authentication" />
    <crest-page-title>{{ existing() ? existing()!.name : 'Add a provider' }}</crest-page-title>
    @if (locked()) {
      <crest-lock-badge text="Set by the server's environment" />
      <p class="text-muted">
        This provider comes from CREST_OIDC_* settings, so it can't be changed here. Remove the
        settings to take it away.
      </p>
    }
    @if (error()) {
      <crest-alert [message]="error()" />
    }
    @if (loadFailed()) {
      <crest-alert message="Couldn't load that provider. It may have been removed." />
    } @else {
      <form class="flex flex-col gap-5" (submit)="$event.preventDefault(); save()">
        <fieldset class="flex flex-col gap-5" [disabled]="locked()">
          @if (!existing()) {
            <div class="flex flex-col gap-2">
              <label class="font-semibold" for="preset">Which provider?</label>
              <select
                id="preset"
                class="min-h-12 ${AREA}"
                [value]="presetId()"
                (change)="pick($any($event.target).value)"
              >
                @for (p of presets; track p.id) {
                  <option [value]="p.id">{{ p.label }}</option>
                }
              </select>
              <span class="text-sm text-muted">{{ chosen().note }}</span>
            </div>
            <crest-text-field
              label="Name"
              hint="Shown on the sign-in button, like “Authelia”."
              [value]="name()"
              (valueChange)="setName($event)"
            />
          } @else {
            <crest-text-field label="Name" [value]="name()" (valueChange)="name.set($event)" />
          }

          <section class="flex flex-col gap-2" aria-labelledby="redirect">
            <h2 id="redirect" class="text-lg font-semibold">Register this address first</h2>
            <p class="text-sm text-muted">
              In your provider, add crest as a client and give it this redirect address.
            </p>
            <crest-code-block [text]="redirectUri()" label="Redirect address" />
          </section>

          <crest-text-field
            label="Issuer"
            type="url"
            [hint]="'The address of your provider, like ' + chosen().issuerHint"
            [value]="issuer()"
            (valueChange)="issuer.set($event); discovery.set(null)"
          />
          <div class="flex flex-col gap-2">
            <button
              crest-button
              type="button"
              variant="secondary"
              class="self-start"
              [disabled]="!issuer().trim() || checking()"
              (click)="check()"
            >
              Check it
            </button>
            @if (discovery(); as d) {
              <p class="text-sm" [class]="d.ok ? 'text-muted' : 'text-on-coral-soft'" role="status">
                {{ d.ok ? 'Found it.' + (d.pkce_s256 ? ' It supports PKCE.' : '') : d.error }}
              </p>
            }
          </div>

          <crest-text-field
            label="Client ID"
            [value]="clientId()"
            (valueChange)="clientId.set($event)"
          />
          <crest-password-field
            label="Client secret"
            autocomplete="new-password"
            [hint]="secretHint()"
            [value]="clientSecret()"
            (valueChange)="clientSecret.set($event)"
          />

          <crest-switch
            label="Add people when they first sign in"
            hint="Off means only people you've added (or invited) can use this provider."
            [checked]="autoRegister()"
            (checkedChange)="autoRegister.set($event)"
          />
          <crest-text-field
            label="Button text"
            hint="Optional. Defaults to “Sign in with …”."
            [value]="buttonLabel()"
            (valueChange)="buttonLabel.set($event)"
          />

          <details class="rounded-2xl border border-line bg-surface p-4">
            <summary class="tap cursor-pointer font-semibold">Groups and claims</summary>
            <div class="mt-4 flex flex-col gap-5">
              <crest-text-field
                label="Groups claim"
                hint="Where the provider lists a person's groups."
                [value]="groupsClaim()"
                (valueChange)="groupsClaim.set($event)"
              />
              <div class="flex flex-col gap-2">
                <label class="font-semibold" for="allowed">Allowed groups (one per line)</label>
                <textarea
                  id="allowed"
                  rows="3"
                  class="${AREA}"
                  [value]="allowed()"
                  (input)="allowed.set($any($event.target).value)"
                ></textarea>
                <span class="text-sm text-muted"
                  >Leave empty to let everyone the provider vouches for in.</span
                >
              </div>
              <div class="flex flex-col gap-2">
                <label class="font-semibold" for="admins">Admin groups (one per line)</label>
                <textarea
                  id="admins"
                  rows="3"
                  class="${AREA}"
                  [value]="adminGroups()"
                  (input)="adminGroups.set($any($event.target).value)"
                ></textarea>
                <span class="text-sm text-muted"
                  >Members are made admins each time they sign in.</span
                >
              </div>
              <div class="flex flex-col gap-2">
                <label class="font-semibold" for="scopes">Scopes (one per line)</label>
                <textarea
                  id="scopes"
                  rows="3"
                  class="${AREA}"
                  [value]="scopes()"
                  (input)="scopes.set($any($event.target).value)"
                ></textarea>
              </div>
              <crest-text-field
                label="Username claim"
                [value]="usernameClaim()"
                (valueChange)="usernameClaim.set($event)"
              />
              <crest-text-field
                label="Name claim"
                [value]="nameClaim()"
                (valueChange)="nameClaim.set($event)"
              />
              <crest-switch
                label="Match by email"
                hint="Connect to an existing account with the same verified email. Only turn this on for a provider you trust."
                [checked]="linkByEmail()"
                (checkedChange)="linkByEmail.set($event)"
              />
              <crest-switch
                label="End the provider session on sign out"
                [checked]="endSession()"
                (checkedChange)="endSession.set($event)"
              />
              <div class="flex flex-col gap-2">
                <label class="font-semibold" for="method">Client authentication</label>
                <select
                  id="method"
                  class="min-h-12 ${AREA}"
                  [value]="method()"
                  (change)="method.set($any($event.target).value)"
                >
                  <option value="client_secret_basic">Secret in a header (most providers)</option>
                  <option value="client_secret_post">Secret in the request body</option>
                  <option value="none">No secret (public client)</option>
                </select>
              </div>
            </div>
          </details>

          <crest-switch
            label="Show on the sign-in page"
            [checked]="enabled()"
            (checkedChange)="enabled.set($event)"
          />
        </fieldset>

        @if (!locked()) {
          <button crest-button type="submit" [full]="true" [disabled]="busy() || !canSave()">
            {{ existing() ? 'Save' : 'Add provider' }}
          </button>
        }
      </form>
      @if (existing() && !locked()) {
        <button crest-button variant="slip" class="self-start" (click)="dlg.open()">
          Remove this provider
        </button>
      }
    }

    <crest-sheet heading="Remove this provider?" #dlg>
      <p>
        People who signed in with it keep their accounts. They can still sign in with a password, if
        they have one.
      </p>
      <div class="flex flex-wrap gap-2">
        <button crest-button variant="slip" [disabled]="busy()" (click)="remove()">Remove</button>
        <button crest-button variant="ghost" (click)="dlg.close()">Keep</button>
      </div>
    </crest-sheet>`,
})
export class ProviderFormPage {
  private readonly api = inject(AuthApi);
  private readonly router = inject(Router);
  /** The route's `:id`; empty on `authentication/new`. */
  readonly id = input('');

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
  protected readonly canSave = computed(
    () =>
      !!this.name().trim() &&
      !!this.issuer().trim() &&
      !!this.clientId().trim() &&
      !!this.providerId(),
  );

  constructor() {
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
    if (this.busy() || !this.canSave() || this.locked()) return;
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
