import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type { PushConfig } from '../../core/api/models';
import { PAGE } from '../../shared/page';
import { BackLinkComponent } from '../../shared/ui/back-link/back-link.component';
import { ButtonComponent } from '../../shared/ui/button/button.component';
import { CodeBlockComponent } from '../../shared/ui/code-block/code-block.component';
import { PageTitleComponent } from '../../shared/ui/page-title/page-title.component';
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
          : 'Press "Turn on notifications" on the Integrations page and choose Allow.',
    },
    {
      label: 'This browser is subscribed',
      ok: f.subscribed,
      fix: 'Press "Turn on notifications" on the Integrations page. If it was on before, turn it off and on again.',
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

/** Settings › Integrations › Setup and troubleshooting: live checks, then the steps behind them. */
@Component({
  selector: 'crest-setup-help-page',
  imports: [BackLinkComponent, ButtonComponent, CodeBlockComponent, PageTitleComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: PAGE },
  template: `<crest-back-link to="/settings/integrations" label="Integrations" />
    <crest-page-title>Setup and troubleshooting</crest-page-title>
    <p class="text-muted">
      Two ways to hear "How's the water?" when crest isn't open: notifications in this browser
      (nothing else to run), or a service such as email or a chat app, through Apprise. Neither
      needs an email server unless you want the message by email.
    </p>

    <section class="flex flex-col gap-3" aria-labelledby="check-h">
      <h2 id="check-h" class="text-xl">Check this browser</h2>
      <p class="sr-only" role="status">{{ summary() }}</p>
      @if (list(); as items) {
        <ul class="flex flex-col gap-2">
          @for (c of items; track c.label) {
            <li class="flex flex-col gap-1 rounded-2xl border border-line bg-surface p-3">
              <p class="flex gap-2">
                <span aria-hidden="true" [class]="c.ok ? 'text-primary' : 'text-on-coral-soft'">{{
                  c.ok ? '✓' : '✕'
                }}</span>
                <span
                  >{{ c.label }}<span class="sr-only">: {{ c.ok ? 'yes' : 'no' }}</span></span
                >
              </p>
              @if (!c.ok) {
                <p class="text-sm text-muted">{{ c.fix }}</p>
              }
            </li>
          }
        </ul>
      } @else {
        <p class="text-muted">Checking…</p>
      }
      <button crest-button variant="secondary" class="w-fit" (click)="run()">Check again</button>
    </section>

    <section class="flex flex-col gap-3" aria-labelledby="push-h">
      <h2 id="push-h" class="text-xl">Browser notifications, step by step</h2>
      <ol class="flex list-decimal flex-col gap-4 pl-6">
        <li class="flex flex-col gap-2">
          <p>
            <strong>Tell crest its address.</strong> On this computer there is nothing to set. When
            crest is deployed, set <code>CREST_PUBLIC_URL</code> to its https address. Push services
            (Google, Apple, Mozilla, Microsoft) ask every sender for a contact, in case something
            goes wrong, and crest gives them that address. No email is sent, and nothing personal is
            shared.
          </p>
          <crest-code-block [text]="envPush" label="Settings for browser notifications" />
          <p class="text-sm text-muted">
            Restart crest after changing it. Safari on a Mac refuses the built-in contact when you
            test against localhost: use Chrome or Firefox, or set
            <code>CREST_VAPID_SUBJECT</code> to a <code>mailto:</code> address you own. The key pair
            that signs each push (VAPID) is made for you on first use and kept in the database; you
            never type it. To use your own, set <code>CREST_VAPID_PRIVATE_KEY</code> to a P-256
            private key in PEM form. Changing the key (or starting a new database) means every
            browser has to turn notifications on again.
          </p>
        </li>
        <li class="flex flex-col gap-2">
          <p>
            <strong>Run the app with its notification worker.</strong> Notifications arrive through
            a service worker. <code>ng serve</code> (port 4200) has a push-only one, handy while
            developing. The production build adds the offline app cache.
          </p>
          <crest-code-block [text]="prodRun" label="Build and start crest" />
        </li>
        <li class="flex flex-col gap-2">
          <p>
            <strong>Use a secure address.</strong> On this computer,
            <code>http://localhost:8000</code> counts as secure. A phone needs HTTPS: put crest
            behind a reverse proxy with a certificate (Caddy, nginx, a tunnel such as Tailscale
            Serve or Cloudflare Tunnel), then set <code>CREST_PUBLIC_URL</code> to that address.
          </p>
        </li>
        <li class="flex flex-col gap-2">
          <p>
            <strong>Turn it on in each browser.</strong> Integrations › This browser › Turn on
            notifications, choose Allow, then Send a test.
          </p>
          <ul class="flex list-disc flex-col gap-1 pl-5 text-muted">
            <li><strong class="text-ink">Android:</strong> works with the browser closed.</li>
            <li>
              <strong class="text-ink">iPhone and iPad (iOS 16.4+):</strong> only from the Home
              Screen. In Safari: Share › Add to Home Screen, open crest from the icon, then turn it
              on there.
            </li>
            <li>
              <strong class="text-ink">Windows, Mac, Linux:</strong> the browser has to be running
              (on a Mac, closing its windows is fine). In Chrome or Edge, "Continue running
              background apps when the browser is closed" keeps it going.
            </li>
          </ul>
        </li>
      </ol>
    </section>

    <section class="flex flex-col gap-3" aria-labelledby="apprise-h">
      <h2 id="apprise-h" class="text-xl">Email, chat and other services (Apprise)</h2>
      <p>
        Apprise is a small server that forwards one message to almost anything: email, Telegram,
        Signal, Discord, ntfy, Pushover and more. Email is the one place SMTP comes in, and it lives
        in Apprise, not in crest.
      </p>
      <ol class="flex list-decimal flex-col gap-3 pl-6">
        <li class="flex flex-col gap-2">
          <p>
            Run Apprise's API server somewhere crest can reach. Port 8001 here, since crest uses
            8000; in crest, its address is then <code>http://localhost:8001</code>.
          </p>
          <crest-code-block [text]="appriseRun" label="Run Apprise" />
        </li>
        <li class="flex flex-col gap-2">
          <p>
            Write the address of each service as an Apprise URL. For email, use your provider's SMTP
            server and an app password (not your normal one):
          </p>
          <crest-code-block [text]="appriseEmail" label="An Apprise email URL" />
          <p class="text-sm text-muted">
            Every service's URL format is in the Apprise wiki (github.com/caronc/apprise/wiki).
          </p>
        </li>
        <li>
          <p>
            In crest: Integrations › Add Apprise. Give its address, then either a saved config key
            or the URLs. Save, then Send a test.
          </p>
        </li>
      </ol>
    </section>

    <section class="flex flex-col gap-3" aria-labelledby="signin-h">
      <h2 id="signin-h" class="text-xl">Sign-in providers (admins)</h2>
      <p>
        Settings › Integrations › Authentication lets people sign in with Authelia, Authentik,
        Keycloak, Pocket ID or any OpenID Connect provider.
      </p>
      <ol class="flex list-decimal flex-col gap-2 pl-6">
        <li>
          In your provider, add crest as a client and paste the redirect address shown on the form.
        </li>
        <li>Paste the issuer, client ID and client secret here, and press Check it.</li>
        <li>
          To make some people admins, list a group under Admin groups. Keycloak's roles live in
          realm_access.roles.
        </li>
      </ol>
      <p class="text-muted">
        If you are ever locked out, run <code>crest auth local-login on</code> on the machine that
        runs crest to bring password sign-in back. If crest sits behind a proxy, set
        CREST_PUBLIC_URL to the address people use.
      </p>
    </section>

    <section class="flex flex-col gap-3" aria-labelledby="trouble-h">
      <h2 id="trouble-h" class="text-xl">When it doesn't arrive</h2>
      <dl class="flex flex-col gap-3">
        @for (t of troubles; track t.q) {
          <div class="flex flex-col gap-1 rounded-2xl bg-sand p-4 text-on-sand">
            <dt class="font-semibold">{{ t.q }}</dt>
            <dd>{{ t.a }}</dd>
          </div>
        }
      </dl>
    </section>`,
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
      a: 'The browser dropped its subscription (cleared site data, reinstalled, or the key changed). Turn notifications on again in that browser.',
    },
    {
      q: '"Turn on notifications" does nothing',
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
