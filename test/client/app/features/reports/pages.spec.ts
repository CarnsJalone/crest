import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import type { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { settle } from '../../../testing';
import type {
  Helps,
  Patterns,
  ReportOverview,
} from '../../../../../src/client/src/app/core/api/models';
import { AuthStore } from '../../../../../src/client/src/app/core/auth/auth.store';
import { errorInterceptor } from '../../../../../src/client/src/app/core/http/error.interceptor';
import { BrowserPush } from '../../../../../src/client/src/app/features/integrations/browser-push';
import { HistoryPage } from '../../../../../src/client/src/app/features/reports/history.page';
import { HelpsPage } from '../../../../../src/client/src/app/features/reports/helps.page';
import { OverviewPage } from '../../../../../src/client/src/app/features/reports/overview.page';
import { PatternsPage } from '../../../../../src/client/src/app/features/reports/patterns.page';
import { ReportsStore } from '../../../../../src/client/src/app/features/reports/reports.store';

const V1 = '/api/v1/reports';
const overview = (over: Partial<ReportOverview> = {}): ReportOverview => ({
  ridden_total: 82,
  since: '2026-09-21',
  growth: [
    { date: '2026-09-21', total: 1 },
    { date: '2026-12-28', total: 82 },
  ],
  comparison: null,
  first_days: false,
  recent: { days: 30, clear: 26 },
  earlier: null,
  suggestion: null,
  days_since_last_slip: null,
  ...over,
});
const helps = (over: Partial<Helps> = {}): Helps => ({
  ranked: [{ id: 'walk', name: 'Walk', eases: 2.4, n: 9 }],
  learning: [],
  best: { id: 'walk', name: 'Walk', eases: 2.4, is_first: false },
  first_break_id: null,
  notes: 1,
  ...over,
});
const patterns = (over: Partial<Patterns> = {}): Patterns => ({
  total: 20,
  parts: (['morning', 'midday', 'afternoon', 'evening', 'night'] as const).map((part) => ({
    part,
    count: part === 'night' ? 12 : 2,
  })),
  top_part: 'night',
  swells: [{ id: 'bored', name: 'Bored', count: 9 }],
  top_swell: { id: 'bored', name: 'Bored', count: 9 },
  hours: Array.from({ length: 7 }, () => Array<number>(24).fill(0)),
  plan: null,
  next_check: { hour: 21, due_at: '2026-12-28T21:00:00Z', when: 'today' },
  plan_choices: [{ id: 'walk', name: 'Walk', eases: 2.4, n: 9 }],
  ...over,
});

async function open<T>(page: Type<T>, waves = 3) {
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.setAttribute('open', '');
  }; // jsdom has no modal dialogs
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.removeAttribute('open');
  };
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(withInterceptors([errorInterceptor])),
      provideHttpClientTesting(),
      provideRouter([]),
      ReportsStore,
      {
        provide: BrowserPush,
        useValue: { state: () => 'off', refresh: () => Promise.resolve() },
      },
    ],
  });
  const http = TestBed.inject(HttpTestingController);
  const f = TestBed.createComponent(page);
  await settle();
  // Every page but History asks whether there are any waves yet.
  for (const r of http.match('/api/v1/stats/summary')) r.flush({ cravings_total: waves });
  const el = f.nativeElement as HTMLElement;
  const done = async () => {
    await settle();
    await f.whenStable();
  };
  const button = (text: string) =>
    Array.from(el.querySelectorAll<HTMLButtonElement>('button, a')).find(
      (b) => b.textContent!.trim() === text,
    );
  const text = () => el.textContent!.replace(/\s+/g, ' ');
  return { f, http, el, done, button, text };
}

describe('Overview', () => {
  async function show(o: ReportOverview) {
    const page = await open(OverviewPage);
    page.http.expectOne(`${V1}/overview`).flush(o);
    page.http.expectOne(`${V1}/days`).flush({ days: [] });
    await page.done();
    return page;
  }

  it('shows the total and, early on, the first-days card', async () => {
    const { text } = await show(overview({ ridden_total: 1, first_days: true }));
    expect(text()).toContain('1 wave ridden');
    expect(text()).toContain('Every one counts from here on.');
    expect(text()).toContain('Waves are often biggest at the start');
    expect(text()).not.toContain('since your last slip');
  });

  it('compares two months and counts from the last slip when asked to', async () => {
    const { text } = await show(
      overview({
        comparison: {
          kind: 'smaller',
          baseline: 'first',
          from: { avg: 7.1, n: 44 },
          to: { avg: 5.2, n: 17 },
        },
        days_since_last_slip: 8,
      }),
    );
    expect(text()).toContain('Every one still counts.');
    expect(text()).toContain('7.1 out of 10');
    expect(text()).toContain('From 44 and 17 rated waves.');
    expect(text()).toContain('8 days since your last slip.');
  });

  it('suggests the best break on a rougher month, and takes it back with Undo', async () => {
    const { http, button, text, done, el } = await show(
      overview({
        comparison: {
          kind: 'rougher',
          baseline: 'before',
          from: { avg: 5, n: 10 },
          to: { avg: 6, n: 10 },
        },
        suggestion: { id: 'walk', name: 'Walk', eases: 2, is_first: false },
      }),
    );
    document.body.appendChild(el);
    expect(text()).toContain('Walk has eased yours most.');
    button('Suggest it first')!.click();
    http.expectOne(`${V1}/settings`).flush({ first_break_id: 'tea' });
    await settle();
    const save = http.expectOne(`${V1}/settings`);
    expect(save.request.body).toEqual({ first_break_id: 'walk' });
    save.flush({});
    await done();
    expect(text()).toContain('It goes first when a swell offers it.');
    expect(document.activeElement?.textContent?.trim()).toBe('Undo');
    button('Undo')!.click();
    const undo = http.expectOne(`${V1}/settings`);
    expect(undo.request.body).toEqual({ first_break_id: 'tea' });
    undo.flush({});
    await done();
    expect(document.activeElement?.textContent?.trim()).toBe('Suggest it first');
    el.remove();
  });

  it('gives the year of a journal that started before this one', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-05T12:00:00Z') });
    const { text } = await show(overview({ since: '2026-12-14' }));
    expect(text()).toContain('Since Dec 14, 2026');
    vi.useRealTimers();
  });

  it('confirms a break that is already first, with Undo and no button to suggest it', async () => {
    const { text, button } = await show(
      overview({
        comparison: {
          kind: 'rougher',
          baseline: 'before',
          from: { avg: 5, n: 10 },
          to: { avg: 6, n: 10 },
        },
        suggestion: { id: 'walk', name: 'Walk', eases: 2, is_first: true },
      }),
    );
    expect(text()).toContain('It goes first when a swell offers it.');
    expect(button('Undo')).toBeDefined();
    expect(button('Suggest it first')).toBeUndefined();
  });

  it('shows the empty state before the first wave', async () => {
    const page = await open(OverviewPage, 0);
    page.http.expectOne(`${V1}/overview`).flush(overview());
    page.http.expectOne(`${V1}/days`).flush({ days: [] });
    await page.done();
    expect(page.text()).toContain('Nothing here yet.');
  });
});

describe('What helps', () => {
  async function show(h: Helps) {
    const page = await open(HelpsPage);
    page.http.expectOne(`${V1}/helps`).flush(h);
    await page.done();
    return page;
  }

  it('ranks the breaks and counts the notes', async () => {
    const { text, button } = await show(helps({ learning: [{ id: 'tea', name: 'Tea', n: 2 }] }));
    expect(text()).toContain('One break eases your waves most');
    expect(text()).toContain('Walk usually takes about 2 points off.');
    expect(text()).toContain('2.4 points, 9 waves');
    expect(text()).toContain('Still learning: Tea, 2 waves so far.');
    expect(text()).toContain('You left yourself 1 note for next time.');
    expect(button('Read my notes')!.getAttribute('href')).toBe('/support/notes');
  });

  it('says so when nothing stands out', async () => {
    const { text, button } = await show(
      helps({ ranked: [{ id: 'walk', name: 'Walk', eases: 0, n: 5 }], best: null, notes: 0 }),
    );
    expect(text()).toContain('No break stands out yet');
    expect(text()).toContain('about the same');
    expect(text()).toContain('A note you leave after a wave is kept for next time.');
    expect(button('Suggest it first')).toBeUndefined();
  });

  it('is still learning before any break is ranked', async () => {
    const { text } = await show(
      helps({ ranked: [], best: null, learning: [{ id: 'walk', name: 'Walk', n: 3 }] }),
    );
    expect(text()).toContain('Still learning what helps');
    expect(text()).toContain('3 of 5 waves');
  });
});

describe('Patterns', () => {
  async function show(p: Patterns) {
    const page = await open(PatternsPage);
    page.http.expectOne(`${V1}/patterns`).flush(p);
    await page.done();
    return page;
  }

  it('names the busiest part and swell, and keeps the grid closed until asked', async () => {
    const { text, el, done } = await show(patterns());
    expect(text()).toContain('Waves rise most after 9 PM');
    expect(text()).toContain('12 of your last 20 waves came then.');
    expect(text()).toContain('Bored stirred up 9 of them.');
    expect(text()).toContain('Turn on notifications to hear from crest when it is closed.');
    expect(el.querySelector('crest-heat-grid')).toBeNull();
    const row = el.querySelector<HTMLButtonElement>('button[aria-expanded]')!;
    row.click();
    await done();
    expect(row.getAttribute('aria-expanded')).toBe('true');
    expect(el.querySelector('crest-heat-grid')).not.toBeNull();
  });

  it('plans a check-in with the first break picked', async () => {
    const { http, button, el, done } = await show(patterns());
    button('Plan for tonight')!.click();
    await done();
    expect(el.querySelector<HTMLInputElement>('input[type=radio]:checked')!.value).toBe('walk');
    button('Check on me at 9 PM')!.click();
    const req = http.expectOne('/api/v1/plans/next');
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ hour: 21, break_id: 'walk' });
    req.flush({});
    await settle();
    await settle();
    http.expectOne(`${V1}/patterns`).flush(patterns());
    await done();
    expect(el.querySelector('dialog')!.hasAttribute('open')).toBe(false);
  });

  it('shows a plan, and can cancel it from Change', async () => {
    const { http, button, text, done } = await show(
      patterns({
        plan: {
          id: 'p1',
          break: null,
          hour: 21,
          due_at: '2026-12-28T21:00:00Z',
          when: 'today',
        },
      }),
    );
    expect(text()).toContain('Planned for tonight, 9 PM');
    expect(text()).toContain('Just a check-in');
    button('Change')!.click();
    await done();
    button('Cancel this plan')!.click();
    const req = http.expectOne('/api/v1/plans/next');
    expect(req.request.method).toBe('DELETE');
    req.flush(null);
    await settle();
    await settle();
    http.expectOne(`${V1}/patterns`).flush(patterns());
  });

  const planned = (over: Partial<NonNullable<Patterns['plan']>> = {}) => ({
    id: 'p1',
    break: { id: 'walk', name: 'Walk' },
    hour: 21,
    due_at: '2026-12-28T21:00:00Z',
    when: 'today' as const,
    ...over,
  });

  it('names tomorrow when changing a plan that is already due', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-28T22:00:00Z') });
    const { button, el, done } = await show(patterns({ plan: planned() }));
    TestBed.inject(AuthStore).set({ timezone: 'UTC' } as never);
    button('Change')!.click();
    await done();
    expect(el.querySelector('dialog h2')!.textContent).toBe('Plan for tomorrow');
    vi.useRealTimers();
  });

  it('keeps the planned break as a choice when it is no longer among the best', async () => {
    const tea = { id: 'tea', name: 'Make tea' };
    const { http, button, el, done, text } = await show(
      patterns({ plan: planned({ break: tea }) }),
    );
    button('Change')!.click();
    await done();
    expect(el.querySelector<HTMLInputElement>('input[type=radio]:checked')!.value).toBe('tea');
    expect(text()).toContain('Make tea');
    button('Check on me at 9 PM')!.click();
    const req = http.expectOne('/api/v1/plans/next');
    expect(req.request.body).toEqual({ hour: 21, break_id: 'tea' });
    req.flush({});
  });

  it('moves focus to what replaces the control, and says what happened', async () => {
    const { http, button, el, done } = await show(patterns());
    document.body.appendChild(el);
    const said = () => el.querySelector('crest-times-card [aria-live]')!.textContent!.trim();
    const reload = async (p: Patterns) => {
      await settle();
      await settle();
      http.expectOne(`${V1}/patterns`).flush(p);
      await done();
    };
    button('Plan for tonight')!.click();
    button('Check on me at 9 PM')!.click();
    http.expectOne('/api/v1/plans/next').flush({});
    await reload(patterns({ plan: planned() }));
    expect(document.activeElement).toBe(button('Change'));
    expect(said()).toBe('Planned for tonight, 9 PM: Walk.');

    button('Change')!.click();
    button('Cancel this plan')!.click();
    http.expectOne('/api/v1/plans/next').flush(null);
    await reload(patterns());
    expect(document.activeElement).toBe(button('Plan for tonight'));
    expect(said()).toBe('Plan cancelled.');
    el.remove();
  });

  it('offers no plan when no part of the day stands out', async () => {
    const { text, button } = await show(
      patterns({ top_part: null, next_check: null, top_swell: null }),
    );
    expect(text()).toContain('Waves rise at different times');
    expect(text()).toContain('No one swell stands out');
    expect(button('Plan for tonight')).toBeUndefined();
  });
});

describe('History', () => {
  it('is one panel of rows: how it ended, from what to what, and what was tried', async () => {
    const page = await open(HistoryPage);
    const item = (id: string, over: Record<string, unknown>) => ({
      id,
      kind: 'craving',
      started_at: '2026-12-27T21:42:00Z',
      outcome: 'rode_it_out',
      intensity_start: 7,
      intensity_end: 3,
      swell: { id: 'bored', name: 'Bored' },
      breaks: [{ id: 'walk', name: 'Walk' }],
      ...over,
    });
    page.http
      .expectOne((r) => r.url === '/api/v1/sessions')
      .flush({
        items: [
          item('a', {}),
          item('b', { outcome: 'slipped', intensity_end: null, breaks: [] }),
          item('c', { kind: 'ok_checkin', outcome: 'ok', intensity_start: null, swell: null }),
        ],
        next_cursor: null,
      });
    await page.done();
    expect(page.el.querySelectorAll('ul > li')).toHaveLength(3);
    expect(page.text()).toContain('Rode it out · 7 to 3');
    expect(page.text()).toContain('Slipped · 7');
    expect(page.text()).toContain('Doing okay');
    expect(page.text()).toContain('Tried: Walk');
  });

  it('gives the year of a wave from another year, and only then', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-05T12:00:00Z') });
    const page = await open(HistoryPage);
    const item = (id: string, started_at: string) => ({
      id,
      kind: 'ok_checkin',
      started_at,
      outcome: 'ok',
      intensity_start: null,
      intensity_end: null,
      swell: null,
      breaks: [],
    });
    page.http
      .expectOne((r) => r.url === '/api/v1/sessions')
      .flush({
        items: [item('a', '2027-01-03T12:00:00Z'), item('b', '2026-12-14T12:00:00Z')],
        next_cursor: null,
      });
    await page.done();
    const [now, before] = Array.from(page.el.querySelectorAll('time')).map((t) => t.textContent!);
    expect(now).not.toContain('2027');
    expect(before).toContain('Dec 14, 2026');
    vi.useRealTimers();
  });
});
