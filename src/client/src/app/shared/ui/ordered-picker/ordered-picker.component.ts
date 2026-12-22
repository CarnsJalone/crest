import { ChangeDetectionStrategy, Component, computed, input, model, signal } from '@angular/core';
import { IconComponent } from '../icon/icon.component';

export interface PickOption {
  readonly id: string;
  readonly name: string;
}

let next = 0;

/** An ordered list of choices: add from what's left, move up/down, remove. No dragging needed. */
@Component({
  selector: 'crest-ordered-picker',
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-3' },
  template: `<span class="font-semibold" [id]="id + '-label'">{{ label() }}</span>
    @if (chosen().length === 0) {
      <p class="text-muted">{{ empty() }}</p>
    }
    <ol class="flex flex-col gap-2" [attr.aria-labelledby]="id + '-label'">
      @for (o of chosen(); track o.id; let i = $index; let last = $last) {
        <li class="flex items-center gap-1 rounded-xl border border-line bg-surface pl-4">
          <span class="min-w-0 flex-1 wrap-break-word">{{ o.name }}</span>
          <button
            type="button"
            class="tap flex items-center justify-center rounded-xl text-muted"
            [disabled]="i === 0"
            (click)="move(i, -1)"
          >
            <crest-icon name="arrow-up" label="Move {{ o.name }} up" />
          </button>
          <button
            type="button"
            class="tap flex items-center justify-center rounded-xl text-muted"
            [disabled]="last"
            (click)="move(i, 1)"
          >
            <crest-icon name="arrow-down" label="Move {{ o.name }} down" />
          </button>
          <button
            type="button"
            class="tap flex items-center justify-center rounded-xl text-muted"
            (click)="remove(o.id)"
          >
            <crest-icon name="x" label="Remove {{ o.name }}" />
          </button>
        </li>
      }
    </ol>
    @if (addable() && remaining().length) {
      <div class="flex gap-2">
        <label class="sr-only" [for]="id + '-add'">{{ addLabel() }}</label>
        <select
          [id]="id + '-add'"
          class="min-h-12 min-w-0 flex-1 rounded-xl border border-line-strong bg-surface px-3 text-ink"
          [value]="pending()"
          (change)="pending.set($any($event.target).value)"
        >
          <option value="">{{ addLabel() }}</option>
          @for (o of remaining(); track o.id) {
            <option [value]="o.id">{{ o.name }}</option>
          }
        </select>
        <button
          type="button"
          class="tap inline-flex items-center gap-2 rounded-xl bg-primary-soft px-4 font-semibold text-on-primary-soft disabled:opacity-50"
          [disabled]="!pending()"
          (click)="add()"
        >
          <crest-icon name="plus" [size]="18" />Add
        </button>
      </div>
    }`,
})
export class OrderedPickerComponent {
  readonly label = input.required<string>();
  readonly addLabel = input('Add one…');
  readonly empty = input('None yet.');
  /** False when the parent adds items itself (a button that opens a chooser). */
  readonly addable = input(true);
  readonly options = input.required<readonly PickOption[]>();
  readonly value = model<readonly string[]>([]);

  protected readonly id = `crest-pick-${next++}`;
  protected readonly pending = signal('');
  protected readonly chosen = computed(() => {
    const byId = new Map(this.options().map((o) => [o.id, o]));
    return this.value().map((id) => byId.get(id) ?? { id, name: id });
  });
  protected readonly remaining = computed(() =>
    this.options().filter((o) => !this.value().includes(o.id)),
  );

  protected add(): void {
    const id = this.pending();
    if (!id) return;
    this.value.set([...this.value(), id]);
    this.pending.set('');
  }

  protected remove(id: string): void {
    this.value.set(this.value().filter((v) => v !== id));
  }

  protected move(index: number, by: -1 | 1): void {
    const list = [...this.value()];
    const target = index + by;
    const [item] = list.splice(index, 1);
    if (item === undefined || target < 0 || target > list.length) return;
    list.splice(target, 0, item);
    this.value.set(list);
  }
}
