import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { settle } from '../../../../testing';
import type { BreakDetail, Support } from '../../../../../../src/client/src/app/core/api/models';
import { NAVIGATOR } from '../../../../../../src/client/src/app/core/platform/navigator';
import {
  BREAK_HOST,
  type BreakHost,
} from '../../../../../../src/client/src/app/features/wave/breaks/break-host';
import { TrustedContactBreakView } from '../../../../../../src/client/src/app/features/wave/breaks/trusted-contact-break.view';

const UA = {
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1',
  mac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15',
  linux: 'Mozilla/5.0 (X11; Linux x86_64) Firefox/132.0',
};

const data: Support = {
  reach_out_enabled: true,
  prepopulate: true,
  message: 'Text me?',
  contacts: [{ id: '1', name: 'Ada', phone: '+1 555 0100 199' }],
  max_contacts: 3,
};
const detail = { chosen: { type: 'trusted-contact' }, principles: [] } as unknown as BreakDetail;

async function setup(
  device: keyof typeof UA,
  running: boolean,
  support: Support = data,
  clipboard: object | null = { writeText: vi.fn().mockResolvedValue(undefined) },
) {
  const host = {
    primary: signal(null),
    immersive: signal(false),
    intro: signal(''),
    run: signal(null),
    phase: signal(running ? ('running' as const) : ('before' as const)),
    start: vi.fn(() => Promise.resolve()),
    finish: () => Promise.resolve(),
  } satisfies BreakHost;
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideRouter([]),
      { provide: BREAK_HOST, useValue: host },
      { provide: NAVIGATOR, useValue: { userAgent: UA[device], maxTouchPoints: 0, clipboard } },
    ],
  });
  const f = TestBed.createComponent(TrustedContactBreakView);
  f.componentRef.setInput('detail', detail);
  f.componentRef.setInput('running', running);
  await settle();
  TestBed.inject(HttpTestingController).expectOne('/api/v1/support').flush(support);
  await f.whenStable();
  const el = f.nativeElement as HTMLElement;
  const links = () => Array.from(el.querySelectorAll<HTMLAnchorElement>('a[href^="sms:"]'));
  const button = (label: string) =>
    Array.from(el.querySelectorAll('button')).find((b) => b.textContent?.trim() === label);
  return { f, el, host, links, button };
}

describe('trusted contact break view', () => {
  it('before: a Text link per contact that starts the break without blocking the link', async () => {
    const { links, host, el } = await setup('iphone', false);
    expect(el.textContent).toContain('Who do you want to text?');
    expect(links()[0]!.getAttribute('href')).toBe('sms:+15550100199&body=Text%20me%3F');
    expect(host.intro()).toBe('Tapping Text starts the break.');
    const click = new MouseEvent('click', { bubbles: true, cancelable: true });
    links()[0]!.addEventListener('click', (e) => {
      expect(e.defaultPrevented).toBe(false);
      e.preventDefault(); // jsdom cannot follow it
    });
    links()[0]!.dispatchEvent(click);
    expect(host.start).toHaveBeenCalled();
  });

  it('starts once however many times Text is tapped', async () => {
    const { links, host } = await setup('iphone', false);
    host.start.mockReturnValue(new Promise(() => undefined));
    for (let i = 0; i < 2; i++) {
      links()[0]!.addEventListener('click', (e) => e.preventDefault());
      links()[0]!.click();
    }
    expect(host.start).toHaveBeenCalledTimes(1);
  });

  it('leaves the body out when pre-populate is off', async () => {
    const { links } = await setup('linux', false, { ...data, prepopulate: false });
    expect(links()[0]!.getAttribute('href')).toBe('sms:+15550100199');
  });

  it('running on a phone: the same rows, no copy buttons', async () => {
    const { links, button, el } = await setup('iphone', true);
    expect(el.textContent).toContain('Waiting on a reply?');
    expect(links()).toHaveLength(1);
    expect(button('Copy number')).toBeUndefined();
  });

  it('running on a computer with no texting app: copy buttons only', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    const { links, button, host, f } = await setup('linux', true, data, { writeText });
    expect(links()).toHaveLength(0);
    expect(host.intro()).toBe('No text open? Copy these to your phone.');
    button('Copy number')!.click();
    await f.whenStable();
    expect(writeText).toHaveBeenCalledWith('+1 555 0100 199');
    expect(button('Copied')).toBeDefined();
    button('Copy message')!.click();
    expect(writeText).toHaveBeenCalledWith('Text me?');
  });

  it('running on a Mac: copy buttons and the Text link too', async () => {
    const { links, button } = await setup('mac', true);
    expect(links()).toHaveLength(1);
    expect(button('Copy number')).toBeDefined();
  });

  it('with no clipboard (plain http) the numbers stay and the copy buttons go', async () => {
    const { button, el } = await setup('linux', true, data, null);
    expect(el.textContent).toContain('+1 555 0100 199');
    expect(button('Copy number')).toBeUndefined();
  });

  it('with nobody left, links to the page', async () => {
    const { el } = await setup('iphone', true, { ...data, contacts: [] });
    expect(el.querySelector('a[href="/support/trusted-contacts"]')).not.toBeNull();
  });
});
