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
    class="m-0 mt-auto w-full max-w-none overflow-hidden rounded-t-3xl bg-surface p-0 text-ink backdrop:bg-scrim/40 sm:m-auto sm:max-w-md sm:rounded-3xl"
    [class.border]="handle()"
    [class.border-line]="handle()"
    (click)="onBackdrop($event, dialog)"
    (close)="closed.emit()"
  >
    <div
      class="relative flex max-h-[85dvh] flex-col"
      [class]="
        handle()
          ? 'scroll-area gap-1 overflow-y-auto px-4 pt-3'
          : kit()
            ? ''
            : 'scroll-area gap-4 overflow-y-auto p-6'
      "
      [style.padding-bottom]="
        kit() ? null : 'max(' + (handle() ? '1rem' : '1.5rem') + ', env(safe-area-inset-bottom))'
      "
    >
      @if (handle() || kit()) {
        <span
          class="h-1 w-10 shrink-0 self-center rounded-full bg-line-strong"
          [class]="kit() ? 'mt-3 sm:hidden' : ''"
          aria-hidden="true"
        >
        </span>
      }
      @if (!handle()) {
        <div
          class="flex justify-between gap-4"
          [class]="kit() ? 'items-start px-4 pt-3 pb-4 sm:px-6 sm:pt-5' : 'items-center'"
        >
          <div class="flex min-w-0 flex-col gap-1 wrap-break-word">
            <h2 [id]="id" class="text-xl">{{ heading() }}</h2>
            @if (description()) {
              <p class="text-sm text-muted">{{ description() }}</p>
            }
          </div>
          <button
            type="button"
            class="tap -mr-2 flex shrink-0 items-center justify-center rounded-full text-muted"
            [class.-mt-2]="kit()"
            (click)="close()"
          >
            <crest-icon name="x" label="Close" />
          </button>
        </div>
      }
      <div
        [class]="kit() ? 'kit-panel scroll-area @container min-h-0 overflow-y-auto' : 'contents'"
      >
        <ng-content />
      </div>
      @if (kit() && foot()) {
        <div
          class="flex shrink-0 flex-wrap justify-end gap-2 border-t border-line bg-raised px-4 pt-4 sm:px-6"
          style="padding-bottom: max(1rem, env(safe-area-inset-bottom))"
        >
          <div class="contents"><ng-content select="[sheetFoot]" /></div>
        </div>
      }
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
  /**
   * The settings kit's look: a sentence under the heading, rows edge to edge that scroll, and a foot
   * (`[sheetFoot]`) with its buttons, the action last. Leave `foot` off when there is no action.
   */
  readonly kit = input(false);
  readonly description = input('');
  readonly foot = input(true);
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
