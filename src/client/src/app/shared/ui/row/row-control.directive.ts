import { Directive, inject } from '@angular/core';
import { RowContext } from './row-context';

/** For a native `select` or `textarea` in a row: ties it to the label, hint and problem. */
@Directive({
  selector: '[crestRowControl]',
  host: {
    class: 'field',
    '[id]': 'row.controlId',
    '[attr.aria-describedby]': 'row.describedBy()',
    '[attr.aria-invalid]': 'row.invalid() || null',
  },
})
export class RowControlDirective {
  protected readonly row = inject(RowContext);
}
