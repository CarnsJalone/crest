import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';
import type { Principle } from '../../core/api/models';
import { ButtonComponent } from '../../shared/ui/button/button.component';
import { PrinciplesDeckComponent } from '../../shared/ui/principles-deck/principles-deck.component';
import { SheetComponent } from '../../shared/ui/sheet/sheet.component';

/** "Remember why": the global principles in a sheet. Reports each one seen once; closed = unseen. */
@Component({
  selector: 'crest-remember-why',
  imports: [ButtonComponent, SheetComponent, PrinciplesDeckComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<button
      crest-button
      variant="ghost"
      icon="heart"
      [full]="full()"
      (click)="sheet.open()"
    >
      Remember why
    </button>
    <crest-sheet #sheet heading="Remember why" (opened)="open.set(true)" (closed)="open.set(false)">
      <crest-principles-deck
        [principles]="principles()"
        [active]="open()"
        (seen)="seen.emit($event)"
      />
    </crest-sheet>`,
})
export class RememberWhyComponent {
  readonly principles = input.required<readonly Principle[]>();
  readonly full = input(false);
  readonly seen = output<string>();
  protected readonly open = signal(false);
}
