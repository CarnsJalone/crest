import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ButtonComponent } from '../../shared/ui/button/button.component';
import { registerIcons } from '../../shared/ui/icon/icon-registry';
import { ListRowComponent } from '../../shared/ui/list-row/list-row.component';
import { NoticeComponent } from '../../shared/ui/notice/notice.component';
import { OpenRowComponent } from '../../shared/ui/open-row/open-row.component';
import { RowComponent } from '../../shared/ui/row/row.component';
import { SectionComponent } from '../../shared/ui/section/section.component';
import { SwitchComponent } from '../../shared/ui/switch/switch.component';
import { ACCOUNT_ICONS } from '../account/account-icons';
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
  imports: [
    ButtonComponent,
    DatePipe,
    ListRowComponent,
    NoticeComponent,
    OpenRowComponent,
    RouterLink,
    RowComponent,
    SectionComponent,
    SwitchComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'contents' },
  template: `@if (push.error()) {
      <crest-notice tone="problem">{{ push.error() }}</crest-notice>
    }
    <crest-section
      heading="This browser"
      description="On a computer the browser has to be running. On a phone it doesn't."
    >
      <crest-row label="Notify me here" [hint]="hint()">
        <crest-switch
          bare
          [checked]="push.state() === 'on'"
          [disabled]="!switchable() || push.busy()"
          (asked)="ask($event)"
        />
      </crest-row>
      @if (push.state() === 'on') {
        <crest-row
          label="Try it"
          [hint]="result() ? '' : 'Sends one notification to this browser.'"
        >
          @if (result(); as r) {
            <span
              under
              class="text-sm"
              role="status"
              [class]="r.ok ? 'text-muted' : 'text-on-coral-soft'"
              >{{ r.ok ? 'Sent. Check for it.' : r.error }}</span
            >
          }
          <button
            crest-button
            variant="secondary"
            size="compact"
            [disabled]="push.busy()"
            (click)="test()"
          >
            Send a test
          </button>
        </crest-row>
      } @else {
        <a
          crest-open-row
          routerLink="/integrations/notifications/help"
          label="How to set this up"
        ></a>
      }
    </crest-section>
    @let others = otherBrowsers();
    @if (others.length) {
      <crest-section
        heading="Other browsers"
        description="Everywhere else you turned notifications on."
      >
        <ul class="divide-y divide-line">
          @for (s of others; track s.id) {
            <li>
              <crest-list-row
                icon="smartphone"
                [title]="s.label"
                [detail]="'Turned on ' + (s.created_at | date: 'MMM d')"
              >
                <button
                  crest-button
                  variant="ghost"
                  size="compact"
                  [attr.aria-label]="'Remove ' + s.label"
                  (click)="push.forget(s.id)"
                >
                  Remove
                </button>
              </crest-list-row>
            </li>
          }
        </ul>
      </crest-section>
    }`,
})
export class BrowserPushCard {
  protected readonly push = inject(BrowserPush);
  protected readonly result = signal<{ ok: boolean; error?: string | null } | null>(null);
  /** Only off and on can be changed; every other state says why in the hint. */
  protected readonly switchable = computed(() => ['off', 'on'].includes(this.push.state()));
  protected readonly hint = computed(() => {
    const state = this.push.state();
    if (state === 'checking') return 'Checking…';
    if (state === 'unavailable') return this.push.reason();
    return WHY[state] ?? 'Get "How\'s the water?" even with crest closed.';
  });

  constructor() {
    registerIcons(ACCOUNT_ICONS);
    void this.push.refresh().catch(() => this.push.state.set('unsupported'));
  }

  protected otherBrowsers = () => this.push.all().filter((s) => s.id !== this.push.localId);

  /** The switch always shows `push.state()`, so a refused request leaves it off. */
  protected ask(on: boolean): void {
    this.result.set(null);
    void (on ? this.push.enable() : this.push.disable());
  }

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
