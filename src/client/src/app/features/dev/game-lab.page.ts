import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type { GameId } from '../../core/api/models';
import type { GameInspect } from '../../games/contract';
import { GAMES } from '../../games/registry';
import { leaks, type DebugCounters } from '../../games/kit/debug';
import { GameStageComponent, type StageReady } from '../../games/stage/game-stage.component';
import { PAGE_WIDE } from '../../shared/page';
import { ButtonComponent } from '../../shared/ui/button/button.component';
import { CodeBlockComponent } from '../../shared/ui/code-block/code-block.component';
import { PageTitleComponent } from '../../shared/ui/page-title/page-title.component';
import { ThemeToggleComponent } from '../../shared/ui/theme-toggle/theme-toggle.component';
import { registerIcons } from '../../shared/ui/icon/icon-registry';
import { NAV_ICONS } from '../../shared/ui/icon/nav-icons';

registerIcons(NAV_ICONS); // the theme toggle's icon

const SAMPLES = 300;
const FRAMES = {
  fill: { label: 'Fill the page', style: 'height: 70dvh' },
  phone: { label: 'Phone, 390 × 844', style: 'width: 390px; height: 844px; max-width: 100%' },
  small: { label: 'Small phone, 360 × 640', style: 'width: 360px; height: 640px; max-width: 100%' },
} as const;
type FrameKey = keyof typeof FRAMES;
type Motion = 'auto' | 'on' | 'off';

interface LogLine {
  readonly at: string;
  readonly text: string;
  readonly bad: boolean;
}

/** Nearest-rank percentile of a sorted list. */
export function percentile(sorted: readonly number[], p: number): number {
  if (!sorted.length) return 0;
  return sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))] ?? 0;
}

/**
 * Dev-only game lab (`/dev/games`): plays any game on the real stage with no wave, no API calls
 * and nothing recorded, so a game can be piloted and tested on its own, on a real phone too
 * (`ng serve --host 0.0.0.0`). Setups can be shared as `?game=current&seed=42&t=60`.
 */
@Component({
  selector: 'crest-game-lab',
  imports: [
    ButtonComponent,
    CodeBlockComponent,
    GameStageComponent,
    PageTitleComponent,
    RouterLink,
    ThemeToggleComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: PAGE_WIDE },
  template: `
    <crest-page-title>Game lab</crest-page-title>
    <p class="text-muted">
      Dev only. Plays a game alone: no wave, no API calls, nothing saved.
      <a routerLink="/dev/components" class="underline underline-offset-4">Component gallery</a>
    </p>

    <section class="flex flex-wrap items-end gap-3" aria-label="Setup">
      <label class="flex flex-col gap-1 text-sm font-medium">
        Game
        <select class="field" [value]="gameId()" (change)="setGame($any($event.target).value)">
          @for (g of games; track g.id) {
            <option [value]="g.id" [selected]="g.id === gameId()">{{ g.title }}</option>
          }
        </select>
      </label>
      <label class="flex flex-col gap-1 text-sm font-medium">
        Seed
        <input
          class="field w-32"
          type="number"
          min="0"
          [value]="seedNo()"
          (change)="setSeed($any($event.target).value)"
        />
      </label>
      <label class="flex flex-col gap-1 text-sm font-medium">
        Timer
        <select class="field" [value]="seconds()" (change)="setSeconds($any($event.target).value)">
          <option value="15" [selected]="seconds() === 15">15 seconds</option>
          <option value="60" [selected]="seconds() === 60">1 minute</option>
          <option value="180" [selected]="seconds() === 180">3 minutes</option>
          <option value="0" [selected]="seconds() === 0">None</option>
        </select>
      </label>
      <label class="flex flex-col gap-1 text-sm font-medium">
        Frame
        <select class="field" [value]="frame()" (change)="frame.set($any($event.target).value)">
          @for (f of frameKeys; track f) {
            <option [value]="f" [selected]="f === frame()">{{ frames[f].label }}</option>
          }
        </select>
      </label>
      <label class="flex flex-col gap-1 text-sm font-medium">
        Reduced motion
        <select class="field" [value]="motion()" (change)="motion.set($any($event.target).value)">
          <option value="auto" [selected]="motion() === 'auto'">Follow the device</option>
          <option value="on" [selected]="motion() === 'on'">On</option>
          <option value="off" [selected]="motion() === 'off'">Off</option>
        </select>
      </label>
      <crest-theme-toggle />
    </section>

    <section class="flex flex-wrap gap-2" aria-label="Controls">
      <button crest-button icon="play" [disabled]="running()" (click)="start()">Start</button>
      <button
        crest-button
        variant="secondary"
        [disabled]="!running() || paused() || ending()"
        (click)="pause()"
      >
        Pause
      </button>
      <button
        crest-button
        variant="secondary"
        [disabled]="!paused() || ending()"
        (click)="resume()"
      >
        Resume
      </button>
      <button
        crest-button
        variant="secondary"
        [disabled]="!running() || ending()"
        (click)="timeUp()"
      >
        Time's up
      </button>
      <button
        crest-button
        variant="secondary"
        [disabled]="!running() || paused() || ending()"
        (click)="hint()"
      >
        Hint
      </button>
      <label class="flex items-center gap-2 text-sm font-medium">
        <input
          type="checkbox"
          [checked]="firstPlay()"
          (change)="firstPlay.set($any($event.target).checked)"
        />
        First play (tutorial board)
      </label>
      <button crest-button variant="ghost" (click)="restart()">Restart</button>
      <button crest-button variant="ghost" (click)="newBoard()">New board</button>
      @if (left() !== null) {
        <span class="self-center tabular-nums text-muted" aria-label="Lab timer">
          {{ left() }}s left
        </span>
      }
    </section>

    <div class="overflow-auto">
      <div class="mx-auto" [style]="frames[frame()].style">
        @for (k of keys(); track k) {
          <crest-game-stage
            [game]="gameId()"
            [seed]="seedNo()"
            [plays]="firstPlay() ? 0 : 1"
            [running]="running()"
            [paused]="paused()"
            [ending]="ending()"
            [reducedMotion]="reduced()"
            (ready)="onReady($event)"
            (finished)="onFinished()"
            (failed)="onFailed($event)"
          />
        }
      </div>
    </div>

    <section class="grid gap-4 sm:grid-cols-2" aria-label="Diagnostics">
      <div class="flex flex-col gap-1 rounded-2xl bg-sand p-4 text-on-sand">
        <h2 class="text-lg">Speed</h2>
        <p>Chunk load: {{ loadMs() ?? '–' }} ms · mount: {{ mountMs() ?? '–' }} ms</p>
        <p>
          Frames (last {{ stats().n }}): p50 {{ stats().p50 }} ms · p95 {{ stats().p95 }} ms · max
          {{ stats().max }} ms
        </p>
        <p>Frames over 33 ms: {{ stats().slow }}</p>
        <p>Long tasks: {{ longTasks() }} (longest {{ longest() }} ms)</p>
      </div>
      <div class="flex flex-col gap-1 rounded-2xl bg-sand p-4 text-on-sand">
        <h2 class="text-lg">Memory and leaks</h2>
        <p>Canvas: {{ canvas().label }}</p>
        <p>
          Kit counters: listeners {{ counters().listeners }}, frames {{ counters().frames }},
          observers {{ counters().observers }}, timers {{ counters().timers }}
        </p>
        <p class="text-sm">After Restart or the wash, all four go back to what they were.</p>
      </div>
    </section>

    <section class="rounded-2xl bg-sand p-4 text-on-sand" aria-label="Game state">
      <h2 class="text-lg">Game state</h2>
      <p>
        Tier {{ state()?.tier ?? '–' }} · value {{ state()?.value ?? '–' }} ·
        {{ state()?.status ?? '–' }} · smallest target {{ state()?.minTargetPx ?? '–' }} px ·
        {{ state()?.log?.length ?? 0 }} moves logged
      </p>
      <p class="break-all font-mono text-sm">{{ state()?.hash ?? '' }}</p>
    </section>

    <section class="flex flex-col gap-2" aria-label="Log">
      <h2 class="text-xl">Log</h2>
      @if (!log().length) {
        <p class="text-muted">Nothing yet.</p>
      }
      <ol class="flex flex-col gap-1 font-mono text-sm">
        @for (l of log(); track $index) {
          <li [class]="l.bad ? 'text-on-coral-soft' : ''">{{ l.at }} {{ l.text }}</li>
        }
      </ol>
    </section>

    <section class="flex flex-col gap-2">
      <h2 class="text-xl">Share this setup</h2>
      <crest-code-block [text]="link()" label="Lab link" />
    </section>
  `,
  styles: `
    .field {
      border-radius: 0.75rem;
      border: 1px solid var(--line-strong);
      background: var(--surface);
      color: var(--ink);
      padding: 0.5rem 0.75rem;
      min-height: 2.75rem;
    }
  `,
})
export class GameLabPage {
  /** Route query params. */
  readonly game = input<string | undefined>(undefined);
  readonly seed = input<string | undefined>(undefined);
  readonly t = input<string | undefined>(undefined);

  protected readonly games = (Object.keys(GAMES) as GameId[]).map((id) => ({ id, ...GAMES[id] }));
  protected readonly frames = FRAMES;
  protected readonly frameKeys = Object.keys(FRAMES) as FrameKey[];

  protected readonly gameId = signal<GameId>('current');
  protected readonly seedNo = signal(1);
  protected readonly seconds = signal(60);
  protected readonly firstPlay = signal(false);
  private readonly stage = viewChild(GameStageComponent);
  protected readonly state = signal<GameInspect | null>(null);
  protected readonly frame = signal<FrameKey>('phone');
  protected readonly motion = signal<Motion>('auto');
  protected readonly reduced = computed(() =>
    this.motion() === 'auto' ? undefined : this.motion() === 'on',
  );

  protected readonly running = signal(false);
  protected readonly paused = signal(false);
  protected readonly ending = signal(false);
  protected readonly key = signal(0);
  protected readonly keys = computed(() => [this.key()]);
  protected readonly left = signal<number | null>(null);

  protected readonly loadMs = signal<number | null>(null);
  protected readonly mountMs = signal<number | null>(null);
  protected readonly stats = signal({ n: 0, p50: 0, p95: 0, max: 0, slow: 0 });
  protected readonly longTasks = signal(0);
  protected readonly longest = signal(0);
  protected readonly canvas = signal({ label: 'none' });
  protected readonly counters = signal<DebugCounters>(leaks());
  protected readonly log = signal<LogLine[]>([]);

  protected readonly link = computed(() => {
    const q = new URLSearchParams({
      game: this.gameId(),
      seed: String(this.seedNo()),
      t: String(this.seconds()),
    });
    return `${location.origin}/dev/games?${q}`;
  });

  private readonly samples: number[] = [];
  private endAt = 0;

  constructor() {
    queueMicrotask(() => this.applyParams());

    let raf = 0;
    let last = 0;
    const sample = (t: number): void => {
      if (last) {
        this.samples.push(t - last);
        if (this.samples.length > SAMPLES) this.samples.shift();
      }
      last = t;
      raf = requestAnimationFrame(sample);
    };
    const startSampling = (): void => {
      if (!raf) raf = requestAnimationFrame(sample);
    };
    startSampling();

    const tick = setInterval(() => {
      this.refreshStats();
      if (this.running() && this.endAt && !this.ending()) {
        const left = Math.max(0, Math.ceil((this.endAt - Date.now()) / 1000));
        this.left.set(left);
        if (left === 0) this.timeUp();
      }
    }, 500);

    let observer: PerformanceObserver | null = null;
    try {
      observer = new PerformanceObserver((list) => {
        for (const e of list.getEntries()) {
          this.longTasks.update((n) => n + 1);
          this.longest.update((m) => Math.max(m, Math.round(e.duration)));
        }
      });
      observer.observe({ entryTypes: ['longtask'] });
    } catch {
      observer = null; // not every browser reports long tasks
    }

    const onError = (e: ErrorEvent): void => this.note(`error: ${e.message}`, true);
    const onRejection = (e: PromiseRejectionEvent): void =>
      this.note(`unhandled rejection: ${String(e.reason)}`, true);
    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onRejection);

    inject(DestroyRef).onDestroy(() => {
      cancelAnimationFrame(raf);
      clearInterval(tick);
      observer?.disconnect();
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onRejection);
    });
  }

  private applyParams(): void {
    const g = this.game();
    if (g && g in GAMES) this.gameId.set(g as GameId);
    const s = Number(this.seed());
    if (this.seed() !== undefined && Number.isFinite(s) && s >= 0) this.seedNo.set(s >>> 0);
    const t = Number(this.t());
    if (this.t() !== undefined && [0, 15, 60, 180].includes(t)) this.seconds.set(t);
  }

  private note(text: string, bad = false): void {
    const at = new Date().toLocaleTimeString([], { hour12: false });
    this.log.update((l) => [...l.slice(-199), { at, text, bad }]);
  }

  private refreshStats(): void {
    const sorted = [...this.samples].sort((a, b) => a - b);
    const r = (n: number): number => Math.round(n * 10) / 10;
    this.stats.set({
      n: sorted.length,
      p50: r(percentile(sorted, 0.5)),
      p95: r(percentile(sorted, 0.95)),
      max: r(sorted[sorted.length - 1] ?? 0),
      slow: sorted.filter((d) => d > 33).length,
    });
    this.counters.set(leaks());
    this.state.set(this.stage()?.inspect() ?? null);
    const c = document.querySelector('crest-game-stage canvas') as HTMLCanvasElement | null;
    this.canvas.set({
      label: c
        ? `${c.width} × ${c.height} px, ${((c.width * c.height * 4) / 1048576).toFixed(1)} MB`
        : 'none',
    });
  }

  private reset(): void {
    this.running.set(false);
    this.paused.set(false);
    this.ending.set(false);
    this.endAt = 0;
    this.left.set(null);
    this.samples.length = 0;
  }

  protected setGame(v: string): void {
    if (!(v in GAMES)) return;
    this.reset();
    this.gameId.set(v as GameId);
    this.note(`game: ${v}`);
  }

  protected setSeed(v: string): void {
    const n = Number(v);
    if (!Number.isFinite(n) || n < 0) return;
    this.reset();
    this.seedNo.set(n >>> 0);
  }

  protected setSeconds(v: string): void {
    this.seconds.set(Number(v));
  }

  protected start(): void {
    this.ending.set(false);
    this.paused.set(false);
    this.running.set(true);
    this.endAt = this.seconds() ? Date.now() + this.seconds() * 1000 : 0;
    this.left.set(this.seconds() || null);
    this.note('start');
  }

  protected pause(): void {
    this.paused.set(true);
    this.note('pause');
  }

  protected resume(): void {
    this.paused.set(false);
    this.note('resume');
  }

  protected timeUp(): void {
    if (this.ending()) return;
    this.note("time's up: stop, then the wave");
    this.ending.set(true);
    this.left.set(null);
  }

  protected restart(): void {
    this.reset();
    this.key.update((k) => k + 1);
    this.note('restart (same seed)');
    queueMicrotask(() => this.start());
  }

  protected hint(): void {
    this.stage()?.hint();
    this.note('hint');
  }

  protected newBoard(): void {
    this.reset();
    this.seedNo.set((Math.floor(Math.random() * 1e9) + 1) >>> 0);
    this.note(`new board, seed ${this.seedNo()}`);
  }

  protected onReady(r: StageReady): void {
    this.loadMs.set(r.loadMs);
    this.mountMs.set(r.mountMs);
    this.note(`ready: load ${r.loadMs} ms, mount ${r.mountMs} ms`);
    this.refreshStats();
  }

  protected onFinished(): void {
    this.note('finished: the wave covered the game, which is destroyed');
    this.running.set(false);
    this.refreshStats();
  }

  protected onFailed(e: Error): void {
    this.note(`failed: ${e.message}`, true);
    this.running.set(false);
  }
}
