import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import type { BreakDetail, Contact } from '../../../core/api/models';
import { detectDevice } from '../../../core/platform/device';
import { NAVIGATOR } from '../../../core/platform/navigator';
import { smsHref, smsSupport } from '../../../core/platform/sms';
import { ButtonComponent } from '../../../shared/ui/button/button.component';
import { ListRowComponent } from '../../../shared/ui/list-row/list-row.component';
import { SupportApi } from '../../support/support-api';
import { BREAK_HOST } from './break-host';

/** How long a copy button reads "Copied". */
const COPIED_MS = 2000;

/**
 * "Reach out to a trusted contact". Before: who to text, and tapping Text starts the break as it
 * opens the texting app. While running: the same rows, or copy buttons where there may be no
 * texting app. The page sends nothing; only the person can press Send.
 */
@Component({
  selector: 'crest-trusted-contact-break',
  imports: [ButtonComponent, ListRowComponent, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-3 empty:hidden' },
  template: `@if (support.error()) {
      <p class="text-muted">Couldn't load your contacts. Try again in a moment.</p>
    } @else if (support.value(); as s) {
      @if (!s.contacts.length) {
        <p class="text-lg">There's nobody on your list right now.</p>
        <a routerLink="/support/trusted-contacts" class="tap w-fit font-semibold text-primary"
          >Add a trusted contact</a
        >
      } @else {
        <h2 class="text-xl">
          {{ running() ? 'Waiting on a reply?' : 'Who do you want to text?' }}
        </h2>
        <div
          class="@container divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface"
        >
          @for (c of s.contacts; track c.id) {
            <crest-list-row
              [title]="c.name"
              [detail]="c.phone"
              [icon]="copying() ? '' : 'smartphone'"
            >
              <div class="flex gap-2">
                @if (copying() && clipboard) {
                  <button
                    crest-button
                    type="button"
                    variant="ghost"
                    size="compact"
                    [attr.aria-label]="'Copy number for ' + c.name"
                    (click)="copy(c.id, c.phone)"
                  >
                    {{ copied() === c.id ? 'Copied' : 'Copy number' }}
                  </button>
                }
                @if (texting()) {
                  <a
                    crest-button
                    size="compact"
                    [attr.href]="href(c)"
                    [attr.aria-label]="'Text ' + c.name"
                    (click)="text()"
                    >Text</a
                  >
                }
              </div>
            </crest-list-row>
          }
          @if (copying() && s.prepopulate) {
            <crest-list-row title="Your message" [detail]="s.message">
              @if (clipboard) {
                <button
                  crest-button
                  type="button"
                  variant="ghost"
                  size="compact"
                  (click)="copy('message', s.message)"
                >
                  {{ copied() === 'message' ? 'Copied' : 'Copy message' }}
                </button>
              }
            </crest-list-row>
          }
        </div>
      }
    }
    <p class="sr-only" role="status">{{ copied() ? 'Copied' : '' }}</p>`,
})
export class TrustedContactBreakView {
  readonly detail = input.required<BreakDetail>();
  readonly running = input(false);

  private readonly host = inject(BREAK_HOST);
  private readonly navigator = inject(NAVIGATOR);
  private readonly api = inject(SupportApi);
  private readonly os = detectDevice(this.navigator.userAgent, this.navigator.maxTouchPoints).os;
  private readonly level = smsSupport(this.os);
  /** Missing on plain http: the numbers stay selectable and the copy buttons are left out. */
  protected readonly clipboard = this.navigator.clipboard;

  protected readonly support = rxResource({ stream: () => this.api.get() });
  /** Copy rows: a running break where there may be no texting app. */
  protected readonly copying = computed(() => this.running() && this.level !== 'yes');
  protected readonly texting = computed(() => !this.running() || this.level !== 'unlikely');
  protected readonly copied = signal('');
  private starting = false;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.timer));
    effect(() => {
      const words = this.intro();
      untracked(() => this.host.intro.set(words));
    });
  }

  private intro(): string {
    const phone = this.level === 'yes';
    if (!this.running()) {
      return phone
        ? 'Tapping Text starts the break.'
        : 'Text starts the break. Nothing opens? Copy it next.';
    }
    return phone ? '' : 'No text open? Copy these to your phone.';
  }

  protected href(c: Contact): string {
    const s = this.support.value();
    return smsHref(this.os, c.phone, s?.prepopulate ? s.message : null);
  }

  /** The link opens the texting app itself; this only starts the break, so no preventDefault. */
  protected text(): void {
    if (this.running() || this.starting) return; // a second tap only opens the other text
    this.starting = true;
    void this.host.start().finally(() => (this.starting = false));
  }

  protected async copy(key: string, value: string): Promise<void> {
    try {
      await this.clipboard?.writeText(value);
    } catch {
      return; // refused: the text is on screen to select
    }
    this.copied.set(key);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.copied.set(''), COPIED_MS);
  }
}
