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
 * A list to pick one item from, with a search filter; each row's badge says which group it is in,
 * and groups stay in order. Items in `disabled` are shown but can't be chosen, tagged "Already
 * here". Presentational: the search text comes in as `query`.
 */
@Component({
  selector: 'crest-item-chooser',
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `<ul class="divide-y divide-line">
    @for (i of shown(); track i.id) {
      <li>
        <button
          type="button"
          class="flex min-h-12 w-full items-center gap-3 px-4 py-3 text-left hover:bg-raised disabled:opacity-60 sm:px-6"
          [disabled]="taken().has(i.id)"
          (click)="choose.emit(i.id)"
        >
          <span
            class="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-on-primary-soft"
          >
            <crest-icon [name]="i.icon || 'circle'" />
          </span>
          <span class="flex min-w-0 flex-1 flex-col items-start gap-0.5">
            <span class="font-semibold wrap-break-word">{{ i.name }}</span>
            @if (i.description) {
              <span class="text-sm text-muted wrap-break-word">{{ i.description }}</span>
            }
            <span
              class="inline-flex h-6 items-center rounded-full bg-raised px-3 text-xs font-medium"
              >{{ i.group }}</span
            >
          </span>
          @if (taken().has(i.id)) {
            <span class="text-sm text-muted">Already here</span>
          }
        </button>
      </li>
    } @empty {
      <li class="p-4 text-muted">
        {{ query().trim() ? 'Nothing matches that.' : 'Nothing to pick yet.' }}
      </li>
    }
  </ul>`,
})
export class ItemChooserComponent {
  readonly groups = input.required<readonly ChooserGroup[]>();
  readonly disabled = input<readonly string[]>([]);
  readonly query = input('');
  readonly choose = output<string>();

  protected readonly taken = computed(() => new Set(this.disabled()));
  /** Every item that matches the search, in group order. */
  protected readonly shown = computed(() => {
    const q = this.query().trim().toLowerCase();
    return this.groups()
      .flatMap((g) => g.items.map((i) => ({ ...i, group: g.label })))
      .filter((i) => !q || `${i.name} ${i.description ?? ''}`.toLowerCase().includes(q));
  });
}
