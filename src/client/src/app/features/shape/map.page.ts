import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import type { ElementRef } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { ShapeItem } from '../../core/api/models';
import { PAGE_WIDE } from '../../shared/page';
import { AlertComponent } from '../../shared/ui/alert/alert.component';
import { BackLinkComponent } from '../../shared/ui/back-link/back-link.component';
import { LockBadgeComponent } from '../../shared/ui/lock-badge/lock-badge.component';
import { PageTitleComponent } from '../../shared/ui/page-title/page-title.component';
import { curve, mapLinks, type Link } from './map';
import { isReadOnly, lockText } from './origin';
import { ShapeStore } from './shape.store';

interface Path {
  link: Link;
  d: string;
}

const COLUMNS = [
  { kind: 'swell', title: 'Swells' },
  { kind: 'break', title: 'Breaks' },
  { kind: 'principle', title: 'Principles' },
] as const;

/**
 * How a swell leads to breaks and breaks to principles. Read-only; click a card to open it.
 * Wide screens draw the links; phones get the same thing as stacked groups.
 */
@Component({
  selector: 'crest-map-page',
  imports: [AlertComponent, BackLinkComponent, LockBadgeComponent, PageTitleComponent, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: PAGE_WIDE },
  template: `<crest-back-link to="/settings/shape" label="Shape" />
    <crest-page-title>Map</crest-page-title>
    <p class="text-lg text-muted">How a swell leads to breaks, and breaks to principles.</p>

    @if (store.overview.value()) {
      <div #board class="relative hidden grid-cols-3 gap-x-20 sm:grid">
        <svg class="pointer-events-none absolute inset-0 size-full" aria-hidden="true">
          @for (p of paths(); track p.link.from + p.link.to) {
            <path
              [attr.d]="p.d"
              fill="none"
              stroke-width="2"
              [attr.stroke]="lit(p.link) ? 'var(--primary)' : 'var(--line-strong)'"
              [attr.opacity]="active() && !lit(p.link) ? 0.25 : 1"
            />
          }
        </svg>
        @for (col of columns; track col.kind) {
          <div class="flex flex-col gap-3">
            <h2 class="text-xl">{{ col.title }}</h2>
            @for (i of store.items(col.kind); track i.id) {
              <a
                [routerLink]="['/settings/shape', col.kind, i.id]"
                [attr.data-card]="col.kind + ':' + i.id"
                class="tap flex flex-col gap-1 rounded-2xl border p-3"
                [class]="
                  readOnly(i)
                    ? 'border-dashed border-line-strong bg-raised'
                    : 'border-line bg-surface'
                "
                [class.ring-2]="active() === col.kind + ':' + i.id"
                [class.ring-primary]="active() === col.kind + ':' + i.id"
                (mouseenter)="active.set(col.kind + ':' + i.id)"
                (mouseleave)="active.set(null)"
                (focus)="active.set(col.kind + ':' + i.id)"
                (blur)="active.set(null)"
              >
                <span class="font-semibold wrap-break-word">{{ name(i) }}</span>
                @if (readOnly(i)) {
                  <crest-lock-badge [text]="lockText(i)" />
                }
                <span class="sr-only">{{ leadsTo(i) }}</span>
              </a>
            }
          </div>
        }
      </div>

      <div class="flex flex-col gap-6 sm:hidden">
        @for (s of store.items('swell'); track s.id) {
          <section class="flex flex-col gap-2 rounded-2xl border border-line bg-surface p-4">
            <h2 class="text-xl">
              <a
                [routerLink]="['/settings/shape', 'swell', s.id]"
                class="tap flex items-center underline underline-offset-4"
                >{{ name(s) }}</a
              >
            </h2>
            <ul class="flex flex-col gap-1 pl-4">
              @for (b of children(s, 'breaks', 'break'); track b.id) {
                <li>
                  <a [routerLink]="['/settings/shape', 'break', b.id]" class="tap flex items-center"
                    >→ {{ name(b) }}</a
                  >
                  @for (p of children(b, 'principles', 'principle'); track p.id) {
                    <a
                      [routerLink]="['/settings/shape', 'principle', p.id]"
                      class="tap ml-6 flex items-center text-muted"
                      >→ {{ name(p) }}</a
                    >
                  }
                </li>
              }
            </ul>
          </section>
        }
      </div>
    } @else if (store.overview.error()) {
      <crest-alert message="We couldn't load your config. Try again in a moment." />
    }`,
})
export class MapPage {
  protected readonly readOnly = isReadOnly;
  protected readonly lockText = lockText;
  protected readonly store = inject(ShapeStore);
  protected readonly columns = COLUMNS;
  protected readonly active = signal<string | null>(null);
  protected readonly paths = signal<Path[]>([]);
  private readonly board = viewChild<ElementRef<HTMLElement>>('board');

  private readonly links = computed(() =>
    mapLinks(this.store.items('swell'), this.store.items('break'), this.store.items('principle')),
  );

  constructor() {
    // Re-measure when the data changes and whenever the board changes size.
    effect(() => {
      this.links();
      queueMicrotask(() => this.measure());
    });
    afterNextRender(() => {
      const el = this.board()?.nativeElement;
      if (!el || typeof ResizeObserver === 'undefined') return;
      const ro = new ResizeObserver(() => this.measure());
      ro.observe(el);
      inject(DestroyRef).onDestroy(() => ro.disconnect());
    });
  }

  protected name(i: ShapeItem): string {
    return String(i.data['name'] ?? i.id);
  }

  protected lit(l: Link): boolean {
    const a = this.active();
    return a === l.from || a === l.to;
  }

  protected children(item: ShapeItem, key: string, kind: ShapeItem['kind']): ShapeItem[] {
    const ids = ((item.data[key] as { id: string }[] | undefined) ?? []).map((r) => r.id);
    return ids.flatMap((id) =>
      this.store.items(kind as 'break' | 'principle').filter((i) => i.id === id),
    );
  }

  /** The text equivalent of the drawn links, for screen readers. */
  protected leadsTo(i: ShapeItem): string {
    const key = i.kind === 'swell' ? 'breaks' : i.kind === 'break' ? 'principles' : '';
    if (!key) return '';
    const target = i.kind === 'swell' ? 'break' : 'principle';
    const names = this.children(i, key, target).map((c) => this.name(c));
    return names.length ? `Leads to ${names.join(', ')}` : '';
  }

  private measure(): void {
    const board = this.board()?.nativeElement;
    if (!board) return;
    const box = board.getBoundingClientRect();
    if (box.width === 0) {
      this.paths.set([]); // hidden on phones: the stacked list is shown instead
      return;
    }
    const point = (key: string, side: 'left' | 'right') => {
      const el = board.querySelector(`[data-card="${CSS.escape(key)}"]`);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return {
        x: (side === 'right' ? r.right : r.left) - box.left,
        y: r.top + r.height / 2 - box.top,
      };
    };
    this.paths.set(
      this.links().flatMap((link) => {
        const a = point(link.from, 'right');
        const b = point(link.to, 'left');
        return a && b ? [{ link, d: curve(a.x, a.y, b.x, b.y) }] : [];
      }),
    );
  }
}
