import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { settle } from '../../../testing';
import type { Support } from '../../../../../src/client/src/app/core/api/models';
import { AuthStore } from '../../../../../src/client/src/app/core/auth/auth.store';
import { NAVIGATOR } from '../../../../../src/client/src/app/core/platform/navigator';
import { TrustedContactsPage } from '../../../../../src/client/src/app/features/support/trusted-contacts.page';
import { validPhone } from '../../../../../src/client/src/app/features/support/phone';

const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';

const support = (over: Partial<Support> = {}): Support => ({
  reach_out_enabled: false,
  prepopulate: false,
  message: 'Text me back?',
  contacts: [],
  max_contacts: 3,
  ...over,
});
const person = (id: string) => ({ id, name: `Person ${id}`, phone: '5550100199' });

async function setup(data: Support, ua = IPHONE) {
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideRouter([]),
      { provide: NAVIGATOR, useValue: { userAgent: ua, maxTouchPoints: 0 } },
      { provide: AuthStore, useValue: { isAdmin: () => false } },
    ],
  });
  const http = TestBed.inject(HttpTestingController);
  const f = TestBed.createComponent(TrustedContactsPage);
  await settle();
  http.expectOne('/api/v1/support').flush(data);
  http.expectOne('/api/v1/deployment').flush({ type: 'native' });
  await settle();
  await f.whenStable();
  const el = f.nativeElement as HTMLElement;
  const button = (label: string) =>
    Array.from(el.querySelectorAll('button')).find((b) => b.textContent?.trim() === label);
  return { f, el, http, button };
}

describe('Trusted Contacts page', () => {
  it('starts off and empty, and describes this device', async () => {
    const { el, button } = await setup(support());
    expect(el.textContent).toContain('Nobody here yet.');
    expect(button('Add a contact')).toBeDefined();
    expect(el.textContent).toContain('iPhone, Safari');
    expect(el.textContent).toContain('It depends on your phone and browser.');
    expect(el.textContent).toContain('opens Messages with their number');
    expect(el.querySelector('textarea')).toBeNull();
    for (const sw of el.querySelectorAll('[role=switch]'))
      expect(sw.getAttribute('aria-checked')).toBe('false');
  });

  it('saves a switch at once and shows what the server says', async () => {
    const { el, http, f } = await setup(support());
    el.querySelector<HTMLButtonElement>('[role=switch]')!.click();
    const patch = http.expectOne('/api/v1/support');
    expect(patch.request.body).toEqual({ reach_out_enabled: true });
    patch.flush(support({ reach_out_enabled: true }));
    await settle();
    http.expectOne('/api/v1/support').flush(support({ reach_out_enabled: true }));
    await settle();
    await f.whenStable();
    expect(el.querySelector('[role=switch]')!.getAttribute('aria-checked')).toBe('true');
  });

  it('shows the message field only while pre-populate is on', async () => {
    const { el } = await setup(support({ prepopulate: true }));
    expect(el.querySelector('textarea')!.value).toBe('Text me back?');
    expect(el.textContent).toContain('Nothing to save');
  });

  it('replaces the add row with a line at the limit', async () => {
    const { el, button } = await setup(
      support({ contacts: [person('a'), person('b'), person('c')] }),
    );
    expect(el.textContent).toContain('Three is the most.');
    expect(button('Add a contact')).toBeUndefined();
    expect(el.querySelector('[aria-label="Edit Person a"]')).not.toBeNull();
  });

  it('tells a computer it may have no texting app', async () => {
    const { el } = await setup(support(), 'Mozilla/5.0 (X11; Linux x86_64) Firefox/132.0');
    expect(el.textContent).toContain('may not have a texting app');
    expect(el.textContent).toContain('your computer and browser');
  });
});

describe('Trusted Contacts page writes', () => {
  async function reload(f: { whenStable(): Promise<unknown> }, http: HttpTestingController) {
    await settle();
    http.expectOne('/api/v1/support').flush(support({ prepopulate: true }));
    await settle();
    await f.whenStable();
  }
  const type = (el: HTMLElement, value: string) => {
    const box = el.querySelector('textarea')!;
    box.value = value;
    box.dispatchEvent(new Event('input'));
  };

  it('keeps an unsaved message through another write and through a failed save', async () => {
    const { el, http, f, button } = await setup(support({ prepopulate: true }));
    type(el, 'my own words');
    el.querySelector<HTMLButtonElement>('[role=switch]')!.click();
    http.expectOne('/api/v1/support').flush(support({ prepopulate: true }));
    await reload(f, http);
    expect(el.querySelector('textarea')!.value).toBe('my own words');

    await f.whenStable();
    button('Save')!.click();
    http.expectOne('/api/v1/support').flush({}, { status: 500, statusText: 'x' });
    await reload(f, http);
    expect(el.querySelector('textarea')!.value).toBe('my own words');
    expect(el.textContent).toContain("Couldn't save that");
  });

  it('does not overwrite what is typed while the save is on its way', async () => {
    const { el, http, f, button } = await setup(support({ prepopulate: true }));
    type(el, 'sent');
    await f.whenStable();
    button('Save')!.click();
    const patch = http.expectOne('/api/v1/support');
    type(el, 'sent and more');
    patch.flush(support({ prepopulate: true, message: 'sent' }));
    await settle();
    http.expectOne('/api/v1/support').flush(support({ prepopulate: true, message: 'sent' }));
    await settle();
    await f.whenStable();
    expect(el.querySelector('textarea')!.value).toBe('sent and more');
    expect(el.textContent).toContain('Not saved yet');
  });

  it('shows a failed contact save inside the sheet', async () => {
    const { el, http, f, button } = await setup(support());
    HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
      this.open = true;
    };
    button('Add a contact')!.click();
    const sheet = el.querySelector('dialog')!;
    const [name, phone] = Array.from(sheet.querySelectorAll('input'));
    for (const [input, value] of [
      [name!, 'Ada'],
      [phone!, '5550100'],
    ] as const) {
      input.value = value;
      input.dispatchEvent(new Event('input'));
    }
    await f.whenStable();
    sheet.querySelector('form')!.dispatchEvent(new Event('submit'));
    http.expectOne('/api/v1/support/contacts').flush({}, { status: 500, statusText: 'x' });
    await reload(f, http);
    expect(sheet.textContent).toContain("Couldn't save that");
  });
});

describe('phone rule', () => {
  it.each(['5550100', '+1 (555) 010-0199'])('takes %s', (p) => expect(validPhone(p)).toBe(true));
  it.each(['', '12345', '1'.repeat(16), '555-CALL', '1+5550100'])('refuses "%s"', (p) =>
    expect(validPhone(p)).toBe(false),
  );
});
