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
    [attr.aria-labelledby]="handle() ? null : id"
    [attr.aria-label]="handle() ? heading() : null"
    class="m-0 mt-auto w-full max-w-none rounded-t-3xl bg-surface p-0 text-ink backdrop:bg-ink/40 sm:m-auto sm:max-w-md sm:rounded-3xl"
    [class.border]="handle()"
    [class.border-line]="handle()"
    (click)="onBackdrop($event, dialog)"
    (close)="closed.emit()"
  >
    <div
      class="scroll-area relative flex max-h-[85dvh] flex-col overflow-y-auto"
      [class]="handle() ? 'gap-1 px-4 pt-3' : 'gap-4 p-6'"
      [style.padding-bottom]="
        'max(' + (handle() ? '1rem' : '1.5rem') + ', env(safe-area-inset-bottom))'
      "
    >
      @if (handle()) {
        <span class="h-1 w-10 shrink-0 self-center rounded-full bg-line-strong" aria-hidden="true">
        </span>
      } @else {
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
      }
      <ng-content />
      @if (handle()) {
        <!-- Last, so opening the sheet focuses what is in it; screen readers still get a way out. -->
        <button
          type="button"
          class="sr-only rounded-full bg-raised focus-visible:not-sr-only focus-visible:absolute focus-visible:top-1 focus-visible:right-2 focus-visible:p-3"
          (click)="close()"
        >
          Close
        </button>
      }
    </div>
  </dialog>`,
})
export class SheetComponent {
  readonly heading = input.required<string>();
  /** A drag-handle look: no heading row (`heading` still names the dialog). */
  readonly handle = input(false);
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
