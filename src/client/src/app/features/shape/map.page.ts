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
import { useWideFooter } from '../../layout/footer-wide';
import { PAGE_SETTINGS } from '../../shared/page';
import { ItemRowComponent } from '../../shared/ui/item-row/item-row.component';
import { LockBadgeComponent } from '../../shared/ui/lock-badge/lock-badge.component';
import { NoticeComponent } from '../../shared/ui/notice/notice.component';
import { PageHeaderComponent } from '../../shared/ui/page-header/page-header.component';
import { linkParts } from './item-form';
import { curve, mapLinks, type Link } from './map';
import { isReadOnly } from './origin';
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
  imports: [ItemRowComponent, LockBadgeComponent, NoticeComponent, PageHeaderComponent, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: PAGE_SETTINGS },
  template: `<crest-page-header
      heading="Map"
      sentence="How a swell leads to breaks, and breaks to principles."
      [back]="{ to: '/settings/shape', label: 'Shape' }"
    />

    @if (store.overview.value()) {
      <div #board class="relative hidden grid-cols-3 gap-x-12 sm:grid lg:gap-x-[9.375rem]">
        <svg class="pointer-events-none absolute inset-0 size-full" aria-hidden="true">
          @for (p of paths(); track p.link.from + p.link.to) {
            <path
              [attr.d]="p.d"
              fill="none"
              stroke-width="2"
              [attr.stroke]="lit(p.link) ? 'var(--primary)' : 'var(--line-strong)'"
              [attr.stroke-dasharray]="p.link.joined ? '6 5' : null"
              [attr.opacity]="active() && !lit(p.link) ? 0.25 : 1"
            />
          }
        </svg>
        @for (col of columns; track col.kind) {
          <div class="flex min-w-0 flex-col gap-6">
            <h2 class="text-xl font-semibold">{{ col.title }}</h2>
            @for (i of store.items(col.kind); track i.id) {
              <a
                [routerLink]="['/settings/shape', col.kind, i.id]"
                [attr.data-card]="col.kind + ':' + i.id"
                class="relative flex min-h-18 flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-2xl border p-4"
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
                <span class="min-w-0 font-semibold wrap-break-word">{{ name(i) }}</span>
                @if (readOnly(i)) {
                  <span class="text-xs font-medium">{{ badge(i) }}</span>
                }
                <span class="sr-only">{{ leadsTo(i) }}</span>
              </a>
            }
          </div>
        }
      </div>

      <div class="flex flex-col gap-7 sm:hidden">
        @for (s of store.items('swell'); track s.id) {
          <section class="flex flex-col gap-3">
            <div>
              <h2 class="text-xl font-semibold">
                <a
                  [routerLink]="['/settings/shape', 'swell', s.id]"
                  class="tap flex items-center"
                  >{{ name(s) }}</a
                >
              </h2>
              <p class="text-sm text-muted">{{ whose(s) }}</p>
            </div>
            <ul
              class="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface empty:hidden"
            >
              @for (b of children(s); track b.id) {
                <li>
                  <crest-item-row
                    [title]="name(b)"
                    [icon]="icon(b)"
                    [link]="['/settings/shape', 'break', b.id]"
                    [detail]="principles(b)"
                  >
                    @if (readOnly(b)) {
                      <crest-lock-badge [quiet]="true" [text]="badge(b)" />
                    }
                  </crest-item-row>
                </li>
              }
            </ul>
          </section>
        }
      </div>
    } @else if (store.overview.error()) {
      <crest-notice tone="problem"
        >We couldn't load your config. Try again in a moment.</crest-notice
      >
    }`,
})
export class MapPage {
  protected readonly readOnly = isReadOnly;
  protected readonly store = inject(ShapeStore);
  private readonly destroyRef = inject(DestroyRef); // not inject()ed later: render callbacks have no context
  protected readonly columns = COLUMNS;
  protected readonly active = signal<string | null>(null);
  protected readonly paths = signal<Path[]>([]);
  private readonly board = viewChild<ElementRef<HTMLElement>>('board');

  private readonly links = computed(() =>
    mapLinks(this.store.items('swell'), this.store.items('break'), this.store.items('principle')),
  );

  constructor() {
    useWideFooter();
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
      this.destroyRef.onDestroy(() => ro.disconnect());
    });
  }

  protected badge(i: ShapeItem): string {
    return i.origin === 'builtin' ? 'Built in' : 'From your files';
  }

  protected whose(i: ShapeItem): string {
    return i.origin === 'app' ? 'Yours' : this.badge(i);
  }

  protected icon(i: ShapeItem): string {
    return String(i.data['icon'] ?? '') || 'circle';
  }

  protected principles(b: ShapeItem): string {
    return this.children(b)
      .map((p) => this.name(p))
      .join(', ');
  }

  protected name(i: ShapeItem): string {
    return String(i.data['name'] ?? i.id);
  }

  protected lit(l: Link): boolean {
    const a = this.active();
    return a === l.from || a === l.to;
  }

  /** The items an item leads to, from its effective links (so joined ones are there too). */
  protected children(item: ShapeItem): ShapeItem[] {
    return (item.links ?? []).flatMap((link) => {
      const { kind, id } = linkParts(link);
      return this.store.items(kind).filter((i) => i.id === id);
    });
  }

  /** The text equivalent of the drawn links, for screen readers. */
  protected leadsTo(i: ShapeItem): string {
    const names = this.children(i).map((c) => this.name(c));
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
