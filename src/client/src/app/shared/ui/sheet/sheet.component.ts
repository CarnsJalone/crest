import type { ElementRef } from '@angular/core';
import { ChangeDetectionStrategy, Component, input, output, viewChild } from '@angular/core';
import { IconComponent } from '../icon/icon.component';

let next = 0;

/**
 * Bottom sheet on a native <dialog>: focus trap, Esc and the back gesture come for free.
 * Open it with `sheet.open()` from a template reference or `viewChild`.
 */
@Component({
  selector: 'crest-sheet',
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<dialog
    #dialog
    [attr.aria-labelledby]="id"
    class="m-0 mt-auto w-full max-w-none rounded-t-3xl bg-surface p-0 text-ink backdrop:bg-ink/40 sm:m-auto sm:max-w-md sm:rounded-3xl"
    (click)="onBackdrop($event, dialog)"
    (close)="closed.emit()"
  >
    <div
      class="scroll-area flex max-h-[85dvh] flex-col gap-4 overflow-y-auto p-6"
      style="padding-bottom: max(1.5rem, env(safe-area-inset-bottom))"
    >
      <div class="flex items-center justify-between gap-4">
        <h2 [id]="id" class="text-xl">{{ heading() }}</h2>
        <button
          type="button"
          class="tap -mr-2 flex items-center justify-center rounded-full text-muted"
          (click)="close()"
        >
          <crest-icon name="x" label="Close" />
        </button>
      </div>
      <ng-content />
    </div>
  </dialog>`,
})
export class SheetComponent {
  readonly heading = input.required<string>();
  /** Fires after the sheet is shown. */
  readonly opened = output<void>();
  readonly closed = output<void>();

  protected readonly id = `crest-sheet-${next++}`;
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  /** A click on the backdrop closes. Must return nothing: a template listener that returns
   * `false` (as `a && b` can) gets `preventDefault()`, which un-checks radios and blocks links. */
  protected onBackdrop(event: Event, dialog: HTMLDialogElement): void {
    if (event.target === dialog) this.close();
  }

  open(): void {
    this.dialog().nativeElement.showModal();
    this.opened.emit();
  }

  close(): void {
    this.dialog().nativeElement.close();
  }
}
