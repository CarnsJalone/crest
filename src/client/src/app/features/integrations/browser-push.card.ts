import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AlertComponent } from '../../shared/ui/alert/alert.component';
import { ButtonComponent } from '../../shared/ui/button/button.component';
import { BrowserPush, type PushState } from './browser-push';

const WHY: Partial<Record<PushState, string>> = {
  unsupported: "This browser can't show notifications from a website.",
  'needs-install':
    'On iPhone and iPad, add crest to your Home Screen first (Share, then Add to Home Screen), then open it from there.',
  blocked:
    'Notifications are blocked for this site. Allow them in the browser’s site settings, then come back.',
};

/** "This browser": notifications that arrive even when crest isn't open. */
@Component({
  selector: 'crest-browser-push-card',
  imports: [AlertComponent, ButtonComponent, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<section class="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4">
    <h3 class="text-lg font-semibold">This browser</h3>
    @switch (push.state()) {
      @case ('checking') {
        <p class="text-muted">Checking…</p>
      }
      @case ('unavailable') {
        <p class="text-muted">{{ push.reason() }}</p>
      }
      @case ('off') {
        <p class="text-muted">
          Get "How's the water?" here, even with crest closed. It arrives as a notification, the
          same short private line as everywhere else.
        </p>
        <button crest-button [disabled]="push.busy()" (click)="push.enable()">
          Turn on notifications
        </button>
      }
      @case ('on') {
        <p class="text-muted">
          On. On a computer the browser has to be running; on a phone it doesn't.
        </p>
        @if (result(); as r) {
          <p class="text-sm" role="status" [class]="r.ok ? 'text-muted' : 'text-on-coral-soft'">
            {{ r.ok ? 'Sent. Check for it.' : r.error }}
          </p>
        }
        <div class="flex flex-wrap gap-2">
          <button crest-button variant="secondary" [disabled]="push.busy()" (click)="test()">
            Send a test
          </button>
          <button crest-button variant="ghost" [disabled]="push.busy()" (click)="push.disable()">
            Turn off
          </button>
        </div>
      }
      @default {
        <p class="text-muted">{{ why() }}</p>
      }
    }
    @if (push.error()) {
      <crest-alert [message]="push.error()" />
    }
    @if (push.state() !== 'on') {
      <a
        class="tap w-fit underline underline-offset-4"
        routerLink="/integrations/notifications/help"
        >How to set this up</a
      >
    }
    @let others = otherBrowsers();
    @if (others.length) {
      <ul class="flex flex-col gap-2 border-t border-line pt-3">
        @for (s of others; track s.id) {
          <li class="flex items-center justify-between gap-2">
            <span>{{ s.label }}</span>
            <button crest-button variant="ghost" (click)="push.forget(s.id)">Remove</button>
          </li>
        }
      </ul>
    }
  </section>`,
})
export class BrowserPushCard {
  protected readonly push = inject(BrowserPush);
  protected readonly result = signal<{ ok: boolean; error?: string | null } | null>(null);

  constructor() {
    void this.push.refresh().catch(() => this.push.state.set('unsupported'));
  }

  protected why = (): string => WHY[this.push.state()] ?? '';

  protected otherBrowsers = () => this.push.all().filter((s) => s.id !== this.push.localId);

  protected async test(): Promise<void> {
    const id = this.push.localId;
    if (!id) return;
    try {
      this.result.set(await this.push.test(id));
    } catch {
      this.result.set({ ok: false, error: "Couldn't try that." });
    }
  }
}
