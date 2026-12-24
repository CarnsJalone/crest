import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import {
  BrowserPush,
  type PushState,
} from '../../../../../src/client/src/app/features/integrations/browser-push';
import { BrowserPushCard } from '../../../../../src/client/src/app/features/integrations/browser-push.card';

function fake(start: PushState, after: PushState = start) {
  const state = signal<PushState>(start);
  return {
    state,
    reason: signal('The server has no keys.'),
    busy: signal(false),
    error: signal(''),
    all: signal([]),
    localId: null,
    refresh: async () => undefined,
    // the browser's answer to the request decides the state, not the press
    enable: vi.fn(async () => state.set(after)),
    disable: vi.fn(async () => state.set('off')),
  };
}

async function setup(push: ReturnType<typeof fake>) {
  TestBed.configureTestingModule({
    providers: [provideRouter([]), { provide: BrowserPush, useValue: push }],
  });
  const f = TestBed.createComponent(BrowserPushCard);
  await f.whenStable();
  const el = f.nativeElement as HTMLElement;
  return { f, el, sw: el.querySelector<HTMLButtonElement>('[role=switch]')! };
}

describe('This browser', () => {
  it.each([
    ['checking', false, true, 'Checking'],
    ['off', false, false, 'even with crest closed'],
    ['on', true, false, 'even with crest closed'],
    ['unsupported', false, true, "can't show notifications"],
    ['needs-install', false, true, 'Home Screen'],
    ['blocked', false, true, 'blocked for this site'],
    ['unavailable', false, true, 'The server has no keys.'],
  ] as const)('%s: checked %s, locked %s', async (state, checked, disabled, hint) => {
    const { el, sw } = await setup(fake(state));
    expect(sw.getAttribute('aria-checked')).toBe(String(checked));
    expect(sw.disabled).toBe(disabled);
    expect(el.textContent).toContain(hint);
  });

  it('stays off when the permission is refused', async () => {
    const push = fake('off', 'blocked');
    const { f, sw } = await setup(push);
    sw.click();
    await f.whenStable();
    expect(push.enable).toHaveBeenCalled();
    expect(sw.getAttribute('aria-checked')).toBe('false');
  });
});
