import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RowContext } from './row-context';

let next = 0;

/**
 * One setting in a panel: its words on the left, one control on the right. It picks Wide or Narrow by
 * the width of the panel. A `field` goes under its words when narrow; anything else stays beside them.
 */
@Component({
  selector: 'crest-row',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [{ provide: RowContext, useExisting: RowComponent }],
  host: { class: 'block' },
  template: `<div
    class="flex gap-4 p-4 @xl:flex-row @xl:items-center @xl:gap-8 @xl:px-6"
    [class]="field() ? 'flex-col gap-3' : 'flex-row items-center'"
  >
    <div class="flex min-w-0 flex-1 flex-col gap-0.5 wrap-break-word">
      <label class="font-semibold" [id]="labelId" [attr.for]="controlId">{{ label() }}</label>
      @if (hint()) {
        <span class="text-sm text-muted" [id]="hintId">{{ hint() }}</span>
      }
      <ng-content select="[under]" />
      @if (problem()) {
        <span class="text-sm text-on-coral-soft" [id]="problemId">{{ problem() }}</span>
      }
    </div>
    <div
      class="flex min-w-0 shrink-0 flex-col items-stretch gap-2 empty:hidden"
      [class]="field() ? '@xl:w-90' : 'max-w-1/2 items-end @xl:max-w-none'"
    >
      <ng-content />
    </div>
  </div>`,
})
export class RowComponent extends RowContext {
  readonly label = input.required<string>();
  readonly hint = input('');
  readonly problem = input('');
  readonly field = input(false);

  private readonly n = next++;
  readonly controlId = `crest-row-${this.n}`;
  readonly labelId = `crest-row-${this.n}-label`;
  protected readonly hintId = `crest-row-${this.n}-hint`;
  protected readonly problemId = `crest-row-${this.n}-problem`;

  describedBy(): string | null {
    return (
      [this.hint() ? this.hintId : '', this.problem() ? this.problemId : '']
        .filter(Boolean)
        .join(' ') || null
    );
  }

  invalid(): boolean {
    return !!this.problem();
  }
}
