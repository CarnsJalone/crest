import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import type { Contact } from '../../core/api/models';
import { ButtonComponent } from '../../shared/ui/button/button.component';
import { NoticeComponent } from '../../shared/ui/notice/notice.component';
import { RowComponent } from '../../shared/ui/row/row.component';
import { SheetComponent } from '../../shared/ui/sheet/sheet.component';
import { TextFieldComponent } from '../../shared/ui/text-field/text-field.component';
import { validPhone } from './phone';
import { TrustedContactsStore } from './trusted-contacts.store';

/** "Add a contact" / "Edit contact". */
@Component({
  selector: 'crest-contact-sheet',
  imports: [ButtonComponent, NoticeComponent, RowComponent, SheetComponent, TextFieldComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<crest-sheet
    #sheet
    [kit]="true"
    [heading]="id() ? 'Edit contact' : 'Add a contact'"
    (closed)="store.error.set('')"
  >
    <form
      id="contact-form"
      class="divide-y divide-line border-t border-line"
      (submit)="save($event)"
    >
      @if (store.error(); as e) {
        <div class="p-4">
          <crest-notice tone="problem">{{ e }}</crest-notice>
        </div>
      }
      <crest-row label="Name" hint="What you call them." [problem]="nameProblem()" [field]="true">
        <crest-text-field bare [value]="name()" (valueChange)="name.set($event)" />
      </crest-row>
      <crest-row
        label="Cell number"
        hint="Add the country code if they're abroad."
        [problem]="problem()"
        [field]="true"
      >
        <crest-text-field bare [value]="phone()" (valueChange)="phone.set($event)" />
      </crest-row>
      @if (id()) {
        <crest-row [label]="'Remove ' + saved()" hint="Only takes them off your list.">
          <button crest-button type="button" variant="slip" size="compact" (click)="remove()">
            Remove
          </button>
        </crest-row>
      }
    </form>
    <button sheetFoot crest-button type="button" variant="ghost" size="compact" (click)="close()">
      Cancel
    </button>
    <button
      sheetFoot
      crest-button
      size="compact"
      type="submit"
      form="contact-form"
      [disabled]="!ready() || store.busy()"
    >
      Save
    </button>
  </crest-sheet>`,
})
export class ContactSheetComponent {
  protected readonly store = inject(TrustedContactsStore);
  private readonly sheet = viewChild.required<SheetComponent>('sheet');

  protected readonly id = signal('');
  /** The name as saved, for "Remove {name}" while the field is being edited. */
  protected readonly saved = signal('');
  protected readonly name = signal('');
  protected readonly phone = signal('');

  /** Said once there is enough to be a number, not on the first keystroke. */
  protected readonly problem = computed(() => {
    const phone = this.phone().trim();
    if (!phone || validPhone(phone)) return '';
    return phone.replace(/\D/g, '').length < 7
      ? "That's too short to be a phone number."
      : "That doesn't look like a phone number.";
  });
  protected readonly nameProblem = computed(() =>
    this.name().trim().length > 64 ? 'Use 64 characters or fewer.' : '',
  );
  protected readonly ready = computed(
    () => this.name().trim().length > 0 && !this.nameProblem() && validPhone(this.phone()),
  );

  open(contact?: Contact): void {
    this.store.error.set('');
    this.id.set(contact?.id ?? '');
    this.saved.set(contact?.name ?? '');
    this.name.set(contact?.name ?? '');
    this.phone.set(contact?.phone ?? '');
    this.sheet().open();
  }

  protected close(): void {
    this.sheet().close();
  }

  protected async save(event: Event): Promise<void> {
    event.preventDefault();
    if (!this.ready() || this.store.busy()) return;
    const body = { name: this.name(), phone: this.phone() };
    const ok = this.id() ? this.store.change(this.id(), body) : this.store.add(body);
    if (await ok) this.close();
  }

  protected async remove(): Promise<void> {
    if (await this.store.remove(this.id())) this.close();
  }
}
