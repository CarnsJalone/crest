import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  forwardRef,
  inject,
  input,
  linkedSignal,
  resource,
  signal,
  untracked,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { NgComponentOutlet } from '@angular/common';
import { firstValueFrom } from 'rxjs';
import { ApiClient } from '../../core/api/api-client';
import { FocusService } from '../../core/focus.service';
import { SafetyFooterComponent } from '../../layout/safety-footer/safety-footer.component';
import { BackLinkComponent } from '../../shared/ui/back-link/back-link.component';
import { BottomBarComponent } from '../../shared/ui/bottom-bar/bottom-bar.component';
import { ButtonComponent } from '../../shared/ui/button/button.component';
import { ExtendChipsComponent } from '../../shared/ui/extend-chips/extend-chips.component';
import { registerIcons } from '../../shared/ui/icon/icon-registry';
import { NoticeComponent } from '../../shared/ui/notice/notice.component';
import { PageTitleComponent } from '../../shared/ui/page-title/page-title.component';
import { PAGE } from '../../shared/page';
import { BreakApi } from './breaks/break-api';
import {
  BREAK_HOST,
  type BreakHost,
  type BreakPhase,
  type PrimaryAction,
} from './breaks/break-host';
import { clock } from './breaks/clock';
import { BREAK_VIEWS } from './breaks/registry';
import { RememberWhyComponent } from './remember-why.component';
import { WaveStore } from './wave.store';

/**
 * Step 4: one break, the same shell for every type. Before it starts: what it is and its start
 * button. Starting locks the wave into it and starts the timer, so while it runs there is no
 * "Try another" and the countdown comes from the server's end time. When the time is up (no
 * rush: Done stays, and more time can be added) the person is asked how it went. The break's type
 * (see `breaks/registry.ts`) only decides what sits in the middle. A capsize break was picked at
 * random and is already running; it says so and can be swapped until the time is up.
 */
@Component({
  selector: 'crest-break-page',
  imports: [
    BackLinkComponent,
    BottomBarComponent,
    ButtonComponent,
    ExtendChipsComponent,
    NgComponentOutlet,
    NoticeComponent,
    PageTitleComponent,
    RememberWhyComponent,
    SafetyFooterComponent,
  ],
  providers: [{ provide: BREAK_HOST, useExisting: forwardRef(() => BreakPage) }],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: PAGE },
  template: `@if (detail.value(); as d) {
    @if (phase() === 'before') {
      <crest-back-link [to]="['/s', store.sid, 'w']" label="Try another" />
    }
    <div class="flex flex-col gap-2">
      @if (run()?.pick === 'capsize') {
        <p class="text-sm font-medium text-primary">
          We picked this one for you. Your time has started.
        </p>
      }
      <crest-page-title>{{ d.chosen.name }}</crest-page-title>
    </div>
    @if (selfStarting()) {
      @if (host.intro()) {
        <p class="text-lg">{{ host.intro() }}</p>
      }
    } @else if (d.chosen.description && !immersive()) {
      <p class="text-lg">{{ d.chosen.description }}</p>
    }
    @if (immersive()) {
      <div
        class="h-1.5 w-full overflow-hidden rounded-full bg-primary-soft"
        role="timer"
        [attr.aria-label]="'Time left ' + remaining()"
      >
        <div class="h-full rounded-full bg-primary" [style.width.%]="tide() * 100"></div>
      </div>
    } @else if (phase() !== 'before') {
      <section
        class="sandbar flex flex-col items-center gap-2 px-6 pt-8 pb-6"
        aria-label="Break timer"
        aria-live="polite"
      >
        <p class="text-sm font-medium">{{ phase() === 'over' ? 'Time is up' : 'Time left' }}</p>
        <p class="font-serif text-5xl font-semibold tabular-nums">{{ remaining() }}</p>
        @if (phase() === 'over') {
          <p class="text-center text-lg">
            Time's up. No rush: tap "{{ d.chosen.done_label }}" when you're ready, or take a few
            more minutes.
          </p>
        }
      </section>
    }
    @if (swappable() && !immersive()) {
      <button
        crest-button
        type="button"
        variant="secondary"
        icon="shuffle"
        [full]="true"
        [disabled]="store.busy()"
        (click)="store.swap()"
      >
        Try a different one
      </button>
    }
    @if (startFailed() && phase() === 'before') {
      <!-- There is no Start button to retry: say why the tap on Text did not start it. -->
      <crest-notice tone="problem"
        >That didn't work. Try again, or go back and pick another break.</crest-notice
      >
    }
    @if (view.value(); as v) {
      <!-- A new run gets a new view: two breaks of one type must not share its state. -->
      @for (key of [run()?.id ?? 'before']; track key) {
        <ng-container
          *ngComponentOutlet="v; inputs: { detail: d, running: phase() !== 'before' }"
        />
      }
    }
    @if (phase() !== 'before' && !immersive()) {
      <crest-extend-chips [disabled]="store.busy()" (picked)="store.extendBreak($event)" />
    }
    @if (d.principles.length && !immersive() && !(selfStarting() && phase() !== 'before')) {
      <section class="flex flex-col gap-3" aria-labelledby="keep-in-mind">
        <h2 id="keep-in-mind" class="text-xl">Keep in mind</h2>
        @for (p of d.principles; track p.id) {
          <div class="sandbar flex flex-col gap-1 px-4 pt-6 pb-4">
            <p class="font-serif text-lg">{{ p.name }}</p>
            @if (p.description) {
              <p>{{ p.description }}</p>
            }
          </div>
        }
      </section>
    }
    <crest-safety-footer [sid]="store.sid" class="mt-auto" />
    <crest-bottom-bar [row]="true">
      <!-- A game's buttons share one line at every width. -->
      <div [class]="immersive() ? 'flex flex-row gap-3 sm:flex-1' : 'contents'">
        @if (swappable() && immersive()) {
          <button
            crest-button
            type="button"
            variant="ghost"
            icon="shuffle"
            [disabled]="store.busy()"
            (click)="store.swap()"
          >
            Try a different one
          </button>
        }
        @if (action(); as a) {
          <button
            crest-button
            type="button"
            [variant]="immersive() ? 'ghost' : 'primary'"
            [full]="!immersive()"
            class="sm:w-auto sm:flex-1"
            [class.flex-1]="immersive()"
            [icon]="a.icon"
            [disabled]="a.disabled ?? false"
            (click)="a.run()"
          >
            {{ a.label }}
          </button>
        }
      </div>
      @if (store.principles.value(); as principles) {
        @if (principles.length && !immersive()) {
          <crest-remember-why
            [principles]="principles"
            [full]="true"
            class="sm:shrink-0"
            (seen)="store.log({ type: 'principle_viewed', principle_id: $event })"
          />
        }
      }
    </crest-bottom-bar>
  }`,
})
export class BreakPage implements BreakHost {
  protected readonly store = inject(WaveStore);
  /** What this page offers the view it hosts (the page is the host). */
  protected readonly host: BreakHost = this;
  // What the hosted view sets; a new run starts from nothing.
  readonly primary = linkedSignal<string | undefined, PrimaryAction | null>({
    source: () => this.run()?.id,
    computation: () => null,
  });
  readonly immersive = linkedSignal<string | undefined, boolean>({
    source: () => this.run()?.id,
    computation: () => false,
  });
  readonly intro = linkedSignal<string | undefined, string>({
    source: () => this.run()?.id,
    computation: () => '',
  });
  private readonly api = inject(ApiClient);
  private readonly breakApi = inject(BreakApi);

  /** The route param `:breakId` (bound by withComponentInputBinding). */
  readonly breakId = input.required<string>();
  protected readonly detail = rxResource({
    params: () => this.breakId(),
    stream: ({ params }) => this.api.break(params),
  });
  /**
   * The break starts from the view's own tap. Read from the type, not the view, which loads
   * later: a Start button must never flash up, since it would start without opening a text.
   */
  protected readonly selfStarting = computed(
    () => this.detail.value()?.chosen.type === 'trusted-contact',
  );
  /** The view for this break's type, loaded when the break is known. */
  protected readonly view = resource({
    params: () => this.detail.value()?.chosen.type,
    loader: ({ params }) => BREAK_VIEWS[params](),
  });

  /** This break's run, if it is the one running on the wave (the server's record). */
  readonly run = computed(() => {
    const r = this.store.activeBreak();
    return r && r.break_id === this.breakId() ? r : null;
  });
  private readonly now = signal(Date.now());
  private readonly visible = signal(document.visibilityState === 'visible');
  private markedSeen: string | null = null;
  private shown: string | null = null;

  readonly phase = computed<BreakPhase>(() => {
    const r = this.run();
    if (!r) return 'before';
    return this.now() >= Date.parse(r.ends_at) ? 'over' : 'running';
  });
  protected readonly remaining = computed(() => {
    const r = this.run();
    return clock(r ? Date.parse(r.ends_at) - this.now() : 0);
  });
  /** The share of the break still to go, 0..1: the width of the quiet tide line. */
  protected readonly tide = computed(() => {
    const r = this.run();
    if (!r) return 0;
    const total = Date.parse(r.ends_at) - Date.parse(r.started_at);
    return total > 0 ? Math.min(1, Math.max(0, (Date.parse(r.ends_at) - this.now()) / total)) : 0;
  });

  protected readonly swappable = computed(
    () => (this.run()?.can_swap ?? false) && this.phase() === 'running',
  );

  /** The last Text tap did not start the break; forgotten on leaving for another. */
  protected readonly startFailed = linkedSignal<string, boolean>({
    source: () => this.breakId(),
    computation: () => false,
  });

  async start(): Promise<void> {
    this.startFailed.set(false);
    this.startFailed.set(!(await this.store.startBreak(this.breakId())));
  }

  async finish(): Promise<void> {
    await this.store.finishBreak();
  }

  /** Start before it begins; Done (or the view's Next) once it runs. Labels come from the API. */
  protected readonly action = computed<PrimaryAction | null>(() => {
    const d = this.detail.value();
    if (!d) return null;
    const busy = this.store.busy();
    if (this.phase() === 'before') {
      if (this.selfStarting()) return null;
      const id = d.chosen.id;
      return {
        label: d.chosen.start_label,
        icon: 'play',
        disabled: busy,
        run: () => void this.store.startBreak(id),
      };
    }
    return (
      this.host.primary() ?? {
        label: d.chosen.done_label,
        icon: 'check',
        disabled: busy,
        run: () => void this.store.finishBreak(),
      }
    );
  });

  constructor() {
    registerIcons({
      play: '<path d="M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z" />',
    });
    const tick = setInterval(() => {
      if (this.run()) this.now.set(Date.now());
    }, 500);
    const onVisible = () => this.visible.set(document.visibilityState === 'visible');
    document.addEventListener('visibilitychange', onVisible);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(tick);
      document.removeEventListener('visibilitychange', onVisible);
    });

    // A swap keeps this page and changes its break: once the new one is on screen, focus its title.
    const focus = inject(FocusService);
    const injector = inject(Injector);
    effect(() => {
      const id = this.detail.value()?.chosen.id;
      if (!id || id !== this.breakId() || id === this.shown) return;
      if (this.shown) afterNextRender(() => focus.focusHeading(), { injector });
      this.shown = id;
    });

    // Time is up and the page is on screen: tell the server it was seen, so it does not also
    // push to a phone in a pocket. A page left in the background does not count.
    effect(() => {
      const id = this.run()?.check_back_id;
      if (this.phase() === 'over' && this.visible() && id && id !== this.markedSeen) {
        this.markedSeen = id;
        untracked(() => void firstValueFrom(this.breakApi.seen(id)).catch(() => undefined));
      }
    });

    // Seeing a break is logged once per visit; `once` makes reloads and back/forward harmless.
    effect(() => {
      const d = this.detail.value();
      if (d)
        untracked(
          () => void this.store.log({ type: 'break_viewed', break_id: d.chosen.id, once: true }),
        );
    });
  }
}
