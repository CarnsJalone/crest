import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type { IntegrationTest, PushConfig, PushSubscriptionInfo } from '../../core/api/models';

const V1 = '/api/v1/push';
/** The id this browser was given, so "this browser" can be told apart in the list. */
export const LOCAL_KEY = 'crest.push.id';

export type PushState =
  | 'checking'
  | 'unsupported' // this browser has no Web Push at all
  | 'needs-install' // iPhone and iPad: only a Home Screen app can be notified
  | 'unavailable' // the server has no VAPID subject yet
  | 'blocked' // the person said no in the browser
  | 'off'
  | 'on';

export interface Environment {
  ios: boolean;
  standalone: boolean;
  supported: boolean;
  permission: NotificationPermission | 'none';
  serverAvailable: boolean;
  subscribed: boolean;
}

/** Which of the states above applies. Order matters: the first thing in the way wins. */
export function pushState(e: Environment): PushState {
  if (e.ios && !e.standalone) return 'needs-install';
  if (!e.supported) return 'unsupported';
  if (!e.serverAvailable) return 'unavailable';
  if (e.permission === 'denied') return 'blocked';
  return e.subscribed && e.permission === 'granted' ? 'on' : 'off';
}

/** iPhone or iPad. iPadOS Safari says it is a Mac, so a touch screen gives it away. */
export function isAppleMobile(
  ua: string = navigator.userAgent,
  touchPoints: number = navigator.maxTouchPoints,
): boolean {
  return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && touchPoints > 1);
}

/** The server's public key (base64url) as the bytes the browser wants. */
export function keyBytes(key: string): Uint8Array<ArrayBuffer> {
  const padded = (key + '='.repeat((4 - (key.length % 4)) % 4))
    .replace(/-/g, '+')
    .replace(/_/g, '/');
  const raw = atob(padded);
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

/** Notifications for this browser, through Web Push. Loaded with Settings, not at first paint. */
@Injectable({ providedIn: 'root' })
export class BrowserPush {
  private readonly http = inject(HttpClient);
  readonly state = signal<PushState>('checking');
  readonly reason = signal('');
  readonly busy = signal(false);
  readonly error = signal('');
  readonly all = signal<PushSubscriptionInfo[]>([]);

  get localId(): string | null {
    return localStorage.getItem(LOCAL_KEY);
  }

  private async current(): Promise<PushSubscription | null> {
    if (!('serviceWorker' in navigator)) return null;
    const reg = await navigator.serviceWorker.getRegistration('/');
    return (await reg?.pushManager.getSubscription()) ?? null;
  }

  async refresh(): Promise<void> {
    const config = await firstValueFrom(this.http.get<PushConfig>(`${V1}/config`));
    this.reason.set(config.reason ?? '');
    const supported =
      'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
    this.state.set(
      pushState({
        ios: isAppleMobile(),
        standalone:
          (navigator as { standalone?: boolean }).standalone === true ||
          matchMedia('(display-mode: standalone)').matches,
        supported,
        permission: 'Notification' in window ? Notification.permission : 'none',
        serverAvailable: config.available,
        subscribed: supported && !!this.localId && !!(await this.current()),
      }),
    );
    if (config.available)
      this.all.set(
        await firstValueFrom(this.http.get<PushSubscriptionInfo[]>(`${V1}/subscriptions`)),
      );
  }

  async enable(): Promise<void> {
    this.busy.set(true);
    this.error.set('');
    try {
      const config = await firstValueFrom(this.http.get<PushConfig>(`${V1}/config`));
      if ((await Notification.requestPermission()) === 'granted' && config.public_key) {
        await navigator.serviceWorker.register('/ngsw-worker.js');
        const reg = await navigator.serviceWorker.ready;
        const sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: keyBytes(config.public_key),
        });
        const saved = await firstValueFrom(
          this.http.post<PushSubscriptionInfo>(`${V1}/subscriptions`, {
            ...sub.toJSON(),
            origin: location.origin,
          }),
        );
        localStorage.setItem(LOCAL_KEY, saved.id);
      }
    } catch {
      this.error.set("Couldn't turn notifications on in this browser.");
    } finally {
      this.busy.set(false);
      await this.refresh();
    }
  }

  async disable(): Promise<void> {
    this.busy.set(true);
    try {
      await (await this.current())?.unsubscribe();
      const id = this.localId;
      if (id) await this.forget(id);
      localStorage.removeItem(LOCAL_KEY);
    } catch {
      this.error.set("Couldn't turn notifications off.");
    } finally {
      this.busy.set(false);
      await this.refresh();
    }
  }

  /** Forget one browser (this one or another). */
  async forget(id: string): Promise<void> {
    await firstValueFrom(this.http.delete<void>(`${V1}/subscriptions/${id}`));
    this.all.update((l) => l.filter((s) => s.id !== id));
  }

  test = (id: string): Promise<IntegrationTest> =>
    firstValueFrom(this.http.post<IntegrationTest>(`${V1}/subscriptions/${id}/test`, {}));

  /**
   * On a visit, quietly make sure the server still has this browser's address (browsers rotate
   * them). Does nothing unless the person already said yes.
   */
  async keepFresh(): Promise<void> {
    if (!this.localId || !('Notification' in window) || Notification.permission !== 'granted')
      return;
    const sub = await this.current();
    if (!sub) return;
    await firstValueFrom(
      this.http.post(`${V1}/subscriptions`, { ...sub.toJSON(), origin: location.origin }),
    );
  }
}
