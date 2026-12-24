import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type { PushConfig } from '../../core/api/models';
import { useWideFooter } from '../../layout/footer-wide';
import { PAGE_SETTINGS } from '../../shared/page';
import { ButtonComponent } from '../../shared/ui/button/button.component';
import { CheckRowComponent } from '../../shared/ui/check-row/check-row.component';
import { CodeBlockComponent } from '../../shared/ui/code-block/code-block.component';
import { PageHeaderComponent } from '../../shared/ui/page-header/page-header.component';
import { RowComponent } from '../../shared/ui/row/row.component';
import { SectionComponent } from '../../shared/ui/section/section.component';
import { StepRowComponent } from '../../shared/ui/step-row/step-row.component';
import { LOCAL_KEY, isAppleMobile } from './browser-push';

export interface Check {
  label: string;
  ok: boolean;
  /** What to do about it, when it is not ok. */
  fix: string;
}

export interface Facts {
  serverReady: boolean;
  serverReason: string;
  secure: boolean;
  worker: boolean;
  ios: boolean;
  standalone: boolean;
  permission: NotificationPermission | 'none';
  subscribed: boolean;
}

/** Each thing browser notifications need, in the order to fix them. */
export function checks(f: Facts): Check[] {
  const list: Check[] = [
    {
      label: 'The server is ready for push',
      ok: f.serverReady,
      fix: f.serverReason || 'Restart crest, then check again.',
    },
    {
      label: 'This page is on HTTPS (or localhost)',
      ok: f.secure,
      fix: 'Browsers only allow notifications on a secure address. See step 3.',
    },
  ];
  // Browsers hide service workers on an insecure page, so this check only means something on one.
  if (f.secure) {
    list.push({
      label: 'This page has the notification worker',
      ok: f.worker,
      fix: 'No notification worker was found at this address. Use ng serve (port 4200) or run .dev/prod-build.ps1 and open the address it prints. See step 2.',
    });
  }
  if (f.ios) {
    list.push({
      label: 'Opened from the Home Screen (iPhone and iPad)',
      ok: f.standalone,
      fix: 'In Safari: Share, then Add to Home Screen. Open crest from that icon and turn notifications on there.',
    });
  }
  list.push(
    {
      label: 'You allowed notifications for this site',
      ok: f.permission === 'granted',
      fix:
        f.permission === 'denied'
          ? 'They are blocked. Click the icon left of the address bar (site settings), set Notifications to Allow, then reload.'
          : 'Switch on "Notify me here" on the Notifications page and choose Allow.',
    },
    {
      label: 'This browser is subscribed',
      ok: f.subscribed,
      fix: 'Switch on "Notify me here" on the Notifications page. If it was on before, switch it off and on again.',
    },
  );
  return list;
}

const ENV_PUSH = `# src/api/.env  (or set it as an environment variable)
# Where crest is reached from outside. Push uses it as the contact address, and
# notifications use it to open the right page. Not needed on localhost.
CREST_PUBLIC_URL=https://crest.example.org`;

const PROD_RUN = `# from the repo root, in PowerShell
./.dev/prod-build.ps1
# reachable from other devices on your network:
./.dev/prod-build.ps1 -ListenAll`;

const APPRISE_RUN = `docker run -d --name apprise -p 8001:8000 caronc/apprise:latest
# then open http://localhost:8001 (Apprise's own page) to save a config, or use URLs directly`;

const APPRISE_EMAIL = `mailtos://USER:APP_PASSWORD@example.org?smtp=smtp.example.org&to=you@example.org`;

/** Integrations › Notifications › Setup and troubleshooting: live checks, then the steps behind them. */
@Component({
  selector: 'crest-setup-help-page',
  imports: [
    ButtonComponent,
    CheckRowComponent,
    CodeBlockComponent,
    PageHeaderComponent,
    RowComponent,
    SectionComponent,
    StepRowComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: PAGE_SETTINGS },
  template: `<crest-page-header
      heading="Setup and troubleshooting"
      sentence="Two ways to hear &quot;How's the water?&quot; when crest isn't open: notifications in this browser (nothing else to run), or a service such as email or a chat app, through Apprise. Neither needs an email server unless you want the message by email."
      [back]="{ to: '/integrations/notifications', label: 'Notifications' }"
    />

    <crest-section heading="Check this browser" description="What crest can see from here.">
      <p class="sr-only" role="status">{{ summary() }}</p>
      @if (list(); as items) {
        <ul class="divide-y divide-line">
          @for (c of items; track c.label) {
            <li><crest-check-row [ok]="c.ok" [label]="c.label" [fix]="c.fix" /></li>
          }
        </ul>
      } @else {
        <p class="p-4 text-muted">Checking…</p>
      }
      <crest-row label="Changed something?">
        <button crest-button variant="secondary" size="compact" (click)="run()">Check again</button>
      </crest-row>
    </crest-section>

    <crest-section heading="Browser notifications" description="Nothing else to run.">
      <ol class="divide-y divide-line">
        <li>
          <crest-step-row [number]="1" heading="Tell crest its address">
            <p class="text-muted">
              On this computer there is nothing to set. When crest is deployed, set
              <code>CREST_PUBLIC_URL</code> to its https address. Push services (Google, Apple,
              Mozilla, Microsoft) ask every sender for a contact, in case something goes wrong, and
              crest gives them that address. No email is sent, and nothing personal is shared.
            </p>
            <crest-code-block
              [inline]="true"
              [text]="envPush"
              label="Settings for browser notifications"
            />
            <p class="text-sm text-muted">
              Restart crest after changing it. Safari on a Mac refuses the built-in contact when you
              test against localhost: use Chrome or Firefox, or set
              <code>CREST_VAPID_SUBJECT</code> to a <code>mailto:</code> address you own. The key
              pair that signs each push (VAPID) is made for you on first use and kept in the
              database; you never type it. To use your own, set
              <code>CREST_VAPID_PRIVATE_KEY</code> to a P-256 private key in PEM form. Changing the
              key (or starting a new database) means every browser has to turn notifications on
              again.
            </p>
          </crest-step-row>
        </li>
        <li>
          <crest-step-row [number]="2" heading="Run the app with its notification worker">
            <p class="text-muted">
              Notifications arrive through a service worker. <code>ng serve</code> (port 4200) has a
              push-only one, handy while developing. The production build adds the offline app
              cache.
            </p>
            <crest-code-block [inline]="true" [text]="prodRun" label="Build and start crest" />
          </crest-step-row>
        </li>
        <li>
          <crest-step-row [number]="3" heading="Use a secure address">
            <p class="text-muted">
              On this computer, <code>http://localhost:8000</code> counts as secure. A phone needs
              HTTPS: put crest behind a reverse proxy with a certificate (Caddy, nginx, a tunnel
              such as Tailscale Serve or Cloudflare Tunnel), then set <code>CREST_PUBLIC_URL</code>
              to that address.
            </p>
          </crest-step-row>
        </li>
        <li>
          <crest-step-row [number]="4" heading="Turn it on in each browser">
            <p class="text-muted">
              Integrations › Notifications: switch on "Notify me here", choose Allow, then Send a
              test.
            </p>
            <ul class="flex list-disc flex-col gap-1 pl-5 text-muted">
              <li><strong class="text-ink">Android:</strong> works with the browser closed.</li>
              <li>
                <strong class="text-ink">iPhone and iPad (iOS 16.4+):</strong> only from the Home
                Screen. In Safari: Share › Add to Home Screen, open crest from the icon, then turn
                it on there.
              </li>
              <li>
                <strong class="text-ink">Windows, Mac, Linux:</strong> the browser has to be running
                (on a Mac, closing its windows is fine). In Chrome or Edge, "Continue running
                background apps when the browser is closed" keeps it going.
              </li>
            </ul>
          </crest-step-row>
        </li>
      </ol>
    </crest-section>

    <crest-section
      heading="Email, chat and others"
      description="Apprise forwards one message to almost anything: email, Telegram, Signal, Discord, ntfy, Pushover and more. Email is the one place SMTP comes in, and it lives in Apprise, not in crest."
    >
      <ol class="divide-y divide-line">
        <li>
          <crest-step-row [number]="1" heading="Run Apprise somewhere crest can reach">
            <p class="text-muted">
              Apprise's API server. Port 8001 here, since crest uses 8000; in crest, its address is
              then <code>http://localhost:8001</code>.
            </p>
            <crest-code-block [inline]="true" [text]="appriseRun" label="Run Apprise" />
          </crest-step-row>
        </li>
        <li>
          <crest-step-row [number]="2" heading="Write each service as an Apprise URL">
            <p class="text-muted">
              For email, use your provider's SMTP server and an app password (not your normal one):
            </p>
            <crest-code-block [inline]="true" [text]="appriseEmail" label="An Apprise email URL" />
            <p class="text-sm text-muted">
              Every service's URL format is in the Apprise wiki (github.com/caronc/apprise/wiki).
            </p>
          </crest-step-row>
        </li>
        <li>
          <crest-step-row [number]="3" heading="Add it in crest">
            <p class="text-muted">
              Integrations › Notifications › Add Apprise. Give its address, then either a saved
              config key or the URLs. Save, then Send a test.
            </p>
          </crest-step-row>
        </li>
      </ol>
    </crest-section>

    <crest-section
      heading="Sign-in providers"
      description="For admins. Integrations › Sign-in lets people sign in with Authelia, Authentik, Keycloak, Pocket ID or any OpenID Connect provider."
    >
      <ol class="divide-y divide-line">
        <li>
          <crest-step-row [number]="1" heading="Add crest as a client in your provider">
            <p class="text-muted">Paste the redirect address shown on the form.</p>
          </crest-step-row>
        </li>
        <li>
          <crest-step-row [number]="2" heading="Paste the issuer, client ID and secret">
            <p class="text-muted">Then press Check it.</p>
          </crest-step-row>
        </li>
        <li>
          <crest-step-row [number]="3" heading="Choose who is an admin">
            <p class="text-muted">
              To make some people admins, list a group under Admin groups. Keycloak's roles live in
              realm_access.roles.
            </p>
          </crest-step-row>
        </li>
      </ol>
      <div class="flex flex-col gap-0.5 p-4 @xl:px-6">
        <h3 class="font-sans font-semibold">Locked out?</h3>
        <p class="text-muted">
          Run <code>crest auth local-login on</code> on the machine that runs crest to bring
          password sign-in back. If crest sits behind a proxy, set CREST_PUBLIC_URL to the address
          people use.
        </p>
      </div>
    </crest-section>

    <crest-section heading="When it doesn't arrive" description="The usual causes.">
      <dl class="divide-y divide-line">
        @for (t of troubles; track t.q) {
          <div class="flex flex-col gap-0.5 p-4 @xl:px-6">
            <dt class="font-semibold">{{ t.q }}</dt>
            <dd class="text-muted">{{ t.a }}</dd>
          </div>
        }
      </dl>
    </crest-section>`,
})
export class SetupHelpPage {
  private readonly http = inject(HttpClient);
  protected readonly list = signal<Check[] | null>(null);
  protected readonly summary = computed(() => {
    const l = this.list();
    if (!l) return 'Checking…';
    const failing = l.filter((c) => !c.ok).length;
    return failing ? `${failing} of ${l.length} checks need attention.` : 'All checks pass.';
  });
  protected readonly envPush = ENV_PUSH;
  protected readonly prodRun = PROD_RUN;
  protected readonly appriseRun = APPRISE_RUN;
  protected readonly appriseEmail = APPRISE_EMAIL;
  protected readonly troubles = [
    {
      q: 'The test says "Sent" but nothing shows up',
      a: "The push reached your device; the device hid it. Check Do Not Disturb or Focus, and the system's notification settings for your browser (Windows: Settings › System › Notifications; Mac: System Settings › Notifications; Android: the browser's app notifications).",
    },
    {
      q: 'Nothing arrives while crest is open',
      a: 'That is on purpose: the open app shows the check-back itself, and only one that stays unseen for about 20 seconds is sent anywhere else.',
    },
    {
      q: '"That browser is no longer subscribed"',
      a: 'The browser dropped its subscription (cleared site data, reinstalled, or the key changed). Switch "Notify me here" on again in that browser.',
    },
    {
      q: '"Notify me here" switches itself back off',
      a: 'The browser has blocked the request. Allow notifications in the site settings (the icon left of the address bar), reload, and try again. Private windows often cannot receive pushes at all.',
    },
    {
      q: 'Tapping the notification opens the wrong place, or nothing',
      a: 'Set CREST_PUBLIC_URL to the address you open crest at, restart, then turn notifications off and on again.',
    },
    {
      q: 'Apprise: the test fails',
      a: 'Check that crest can reach the Apprise address (from the machine crest runs on), the config key or URLs, and the password if you set one. The error under the service on the Integrations page says what the server answered.',
    },
    {
      q: 'After an update the page looks old',
      a: 'The notification worker also keeps a copy of the app for offline use. Reload once more and the new version appears.',
    },
  ];

  constructor() {
    useWideFooter();
    void this.run();
  }

  protected async run(): Promise<void> {
    this.list.set(null);
    let config: PushConfig = { available: false, reason: "Couldn't reach the server." };
    try {
      config = await firstValueFrom(this.http.get<PushConfig>('/api/v1/push/config'));
    } catch {
      // keep the fallback above
    }
    const hasWorker = 'serviceWorker' in navigator;
    let worker = false;
    if (hasWorker) {
      try {
        const r = await fetch('/ngsw-worker.js', { cache: 'no-store' });
        worker = r.ok && (r.headers.get('content-type') ?? '').includes('javascript');
      } catch {
        worker = false;
      }
    }
    const reg = hasWorker ? await navigator.serviceWorker.getRegistration('/') : undefined;
    const sub = await reg?.pushManager?.getSubscription();
    this.list.set(
      checks({
        serverReady: config.available,
        serverReason: config.reason ?? '',
        secure: window.isSecureContext,
        worker,
        ios: isAppleMobile(),
        standalone:
          (navigator as { standalone?: boolean }).standalone === true ||
          matchMedia('(display-mode: standalone)').matches,
        permission: 'Notification' in window ? Notification.permission : 'none',
        subscribed: !!sub && !!localStorage.getItem(LOCAL_KEY),
      }),
    );
  }
}
