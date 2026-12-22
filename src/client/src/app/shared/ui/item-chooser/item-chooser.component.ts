import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { IconComponent } from '../icon/icon.component';

export interface ChooserItem {
  readonly id: string;
  readonly name: string;
  readonly description?: string;
  readonly icon?: string;
}

export interface ChooserGroup {
  readonly label: string;
  readonly items: readonly ChooserItem[];
}

/**
 * A grouped list to pick one item from, with a search filter. Items in `disabled` are shown but
 * can't be chosen, tagged "Already here". Presentational: the search text comes in as `query`.
 */
@Component({
  selector: 'crest-item-chooser',
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-4' },
  template: `@for (g of shown(); track g.label) {
      <section class="flex flex-col gap-2">
        <h3 class="text-sm font-semibold text-muted">{{ g.label }}</h3>
        <ul class="flex flex-col gap-2">
          @for (i of g.items; track i.id) {
            <li>
              <button
                type="button"
                class="tap flex w-full items-center gap-3 rounded-xl border border-line bg-surface p-3 text-left disabled:opacity-60"
                [disabled]="taken().has(i.id)"
                (click)="choose.emit(i.id)"
              >
                <span
                  class="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-on-primary-soft"
                >
                  <crest-icon [name]="i.icon || 'circle'" />
                </span>
                <span class="flex min-w-0 flex-1 flex-col">
                  <span class="font-semibold wrap-break-word">{{ i.name }}</span>
                  @if (i.description) {
                    <span class="text-sm text-muted wrap-break-word">{{ i.description }}</span>
                  }
                </span>
                @if (taken().has(i.id)) {
                  <span class="text-sm text-muted">Already here</span>
                }
              </button>
            </li>
          }
        </ul>
      </section>
    } @empty {
      <p class="text-muted">
        {{ query().trim() ? 'Nothing matches that.' : 'Nothing to pick yet.' }}
      </p>
    }`,
})
export class ItemChooserComponent {
  readonly groups = input.required<readonly ChooserGroup[]>();
  readonly disabled = input<readonly string[]>([]);
  readonly query = input('');
  readonly choose = output<string>();

  protected readonly taken = computed(() => new Set(this.disabled()));
  /** The groups with only the items that match the search; empty groups are left out. */
  protected readonly shown = computed(() => {
    const q = this.query().trim().toLowerCase();
    return this.groups()
      .map((g) => ({
        label: g.label,
        items: q
          ? g.items.filter((i) => `${i.name} ${i.description ?? ''}`.toLowerCase().includes(q))
          : g.items,
      }))
      .filter((g) => g.items.length > 0);
  });
}
