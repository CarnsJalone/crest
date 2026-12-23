import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { SheetComponent } from '../../../../../../src/client/src/app/shared/ui/sheet/sheet.component';

@Component({
  imports: [SheetComponent],
  template: `<crest-sheet #s heading="Test">
    <input type="radio" name="r" value="a" />
    <a href="#x">Link</a>
  </crest-sheet>`,
})
class Host {}

describe('SheetComponent', () => {
  beforeEach(() => {
    HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
      this.setAttribute('open', '');
    };
    HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
      this.removeAttribute('open');
    };
  });

  // Regression: the backdrop handler returned `false` for any click inside the sheet, so Angular
  // called preventDefault(): radios in a sheet could not be checked and links did not work.
  it('never cancels the default action of a click inside it', () => {
    const f = TestBed.createComponent(Host);
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    const radio = el.querySelector('input') as HTMLInputElement;
    const click = (target: Element) => {
      const e = new MouseEvent('click', { bubbles: true, cancelable: true });
      target.dispatchEvent(e);
      return e.defaultPrevented;
    };
    expect(click(radio)).toBe(false);
    expect(radio.checked).toBe(true);
    expect(click(el.querySelector('a')!)).toBe(false);
  });

  it('closes on a click on the backdrop, not on the content', () => {
    const f = TestBed.createComponent(Host);
    f.detectChanges();
    const dialog = (f.nativeElement as HTMLElement).querySelector('dialog')!;
    dialog.setAttribute('open', '');
    dialog.querySelector('h2')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(dialog.hasAttribute('open')).toBe(true);
    dialog.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(dialog.hasAttribute('open')).toBe(false);
  });
});
