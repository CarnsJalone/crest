import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  resource,
  signal,
  untracked,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { NgComponentOutlet } from '@angular/common';
import { firstValueFrom } from 'rxjs';
import { ApiClient } from '../../core/api/api-client';
import { SafetyFooterComponent } from '../../layout/safety-footer/safety-footer.component';
import { BackLinkComponent } from '../../shared/ui/back-link/back-link.component';
import { BottomBarComponent } from '../../shared/ui/bottom-bar/bottom-bar.component';
import { ButtonComponent } from '../../shared/ui/button/button.component';
import { ExtendChipsComponent } from '../../shared/ui/extend-chips/extend-chips.component';
import { registerIcons } from '../../shared/ui/icon/icon-registry';
import { PageTitleComponent } from '../../shared/ui/page-title/page-title.component';
import { PAGE } from '../../shared/page';
import { BreakApi } from './breaks/break-api';
import { BREAK_HOST, type BreakHost, type PrimaryAction } from './breaks/break-host';
import { clock } from './breaks/clock';
import { BREAK_VIEWS } from './breaks/registry';
import { RememberWhyComponent } from './remember-why.component';
import { WaveStore } from './wave.store';

type Phase = 'before' | 'running' | 'over';

/**
 * Step 4: one break, the same shell for every type. Before it starts: what it is and its start
 * button. Starting locks the wave into it and starts the timer, so while it runs there is no
 * "Try another" and the countdown comes from the server's end time. When the time is up (no
 * rush: Done stays, and more time can be added) the person is asked how it went. The break's type
 * (see `breaks/registry.ts`) only decides what sits in the middle.
 */
@Component({
  selector: 'crest-break-page',
  imports: [
    BackLinkComponent,
    BottomBarComponent,
    ButtonComponent,
    ExtendChipsComponent,
    NgComponentOutlet,
    PageTitleComponent,
    RememberWhyComponent,
    SafetyFooterComponent,
  ],
  providers: [
    {
      provide: BREAK_HOST,
      useFactory: (): BreakHost => ({ primary: signal<PrimaryAction | null>(null) }),
    },
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: PAGE },
  template: `@if (detail.value(); as d) {
    @if (phase() === 'before') {
      <crest-back-link [to]="['/s', store.sid, 'w']" label="Try another" />
    }
    <crest-page-title>{{ d.chosen.name }}</crest-page-title>
    @if (d.chosen.description) {
      <p class="text-lg">{{ d.chosen.description }}</p>
    }
    @if (phase() !== 'before') {
      <section
        class="flex flex-col items-center gap-2 rounded-2xl bg-sand p-6 text-on-sand"
        aria-label="Break timer"
      >
        <p class="text-sm font-medium">{{ phase() === 'over' ? 'Time is up' : 'Time left' }}</p>
        <p class="font-serif text-5xl font-semibold tabular-nums">{{ remaining() }}</p>
      </section>
    }
    <div aria-live="polite">
      @if (phase() === 'over') {
        <p class="text-center text-lg">
          Time's up. No rush: tap "{{ d.chosen.done_label }}" when you're ready, or take a few more
          minutes.
        </p>
      }
    </div>
    @if (view.value(); as v) {
      <ng-container *ngComponentOutlet="v; inputs: { detail: d, running: phase() !== 'before' }" />
    }
    @if (phase() !== 'before') {
      <crest-extend-chips [disabled]="store.busy()" (picked)="store.extendBreak($event)" />
    }
    @if (d.principles.length) {
      <section class="flex flex-col gap-3" aria-labelledby="keep-in-mind">
        <h2 id="keep-in-mind" class="text-xl">Keep in mind</h2>
        @for (p of d.principles; track p.id) {
          <div class="flex flex-col gap-1 rounded-2xl bg-sand p-4 text-on-sand">
            <p class="font-serif text-lg">{{ p.name }}</p>
            @if (p.description) {
              <p>{{ p.description }}</p>
            }
          </div>
        }
      </section>
    }
    <crest-safety-footer [sid]="store.sid" class="mt-auto" />
    <crest-bottom-bar>
      @if (action(); as a) {
        <button
          crest-button
          type="button"
          [full]="true"
          [icon]="a.icon"
          [disabled]="a.disabled ?? false"
          (click)="a.run()"
        >
          {{ a.label }}
        </button>
      }
      @if (store.principles.value(); as principles) {
        @if (principles.length) {
          <crest-remember-why
            [principles]="principles"
            [full]="true"
            (seen)="store.log({ type: 'principle_viewed', principle_id: $event })"
          />
        }
      }
    </crest-bottom-bar>
  }`,
})
export class BreakPage {
  protected readonly store = inject(WaveStore);
  protected readonly host = inject(BREAK_HOST);
  private readonly api = inject(ApiClient);
  private readonly breakApi = inject(BreakApi);

  /** The route param `:breakId` (bound by withComponentInputBinding). */
  readonly breakId = input.required<string>();
  protected readonly detail = rxResource({
    params: () => this.breakId(),
    stream: ({ params }) => this.api.break(params),
  });
  /** The view for this break's type, loaded when the break is known. */
  protected readonly view = resource({
    params: () => this.detail.value()?.chosen.type,
    loader: ({ params }) => BREAK_VIEWS[params](),
  });

  /** This break's run, if it is the one running on the wave (the server's record). */
  private readonly run = computed(() => {
    const r = this.store.activeBreak();
    return r && r.break_id === this.breakId() ? r : null;
  });
  private readonly now = signal(Date.now());
  private readonly visible = signal(document.visibilityState === 'visible');
  private markedSeen: string | null = null;

  protected readonly phase = computed<Phase>(() => {
    const r = this.run();
    if (!r) return 'before';
    return this.now() >= Date.parse(r.ends_at) ? 'over' : 'running';
  });
  protected readonly remaining = computed(() => {
    const r = this.run();
    return clock(r ? Date.parse(r.ends_at) - this.now() : 0);
  });

  /** Start before it begins; Done (or the view's Next) once it runs. Labels come from the API. */
  protected readonly action = computed<PrimaryAction | null>(() => {
    const d = this.detail.value();
    if (!d) return null;
    const busy = this.store.busy();
    if (this.phase() === 'before') {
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
