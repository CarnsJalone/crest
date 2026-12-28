import { TestBed } from '@angular/core/testing';
import type { DayCount } from '../../../../../src/client/src/app/core/api/models';
import {
  addDays,
  buildMap,
  longName,
  move,
  nearest,
  shortText,
  weekday,
} from '../../../../../src/client/src/app/features/reports/ui/day-map';
import { DayMapComponent } from '../../../../../src/client/src/app/features/reports/ui/day-map.component';
import { growthPath } from '../../../../../src/client/src/app/features/reports/ui/growth-path';

const day = (date: string, over: Partial<DayCount> = {}): DayCount => ({
  date,
  cravings: 0,
  ridden: 0,
  slipped: 0,
  ...over,
});
/** `count` days from Wednesday, October 28, 2026. */
const days = (count: number): DayCount[] =>
  Array.from({ length: count }, (_, i) => day(addDays('2026-10-28', i)));

describe('day map', () => {
  it('reads dates as calendar days, Monday first', () => {
    expect(weekday('2026-11-02')).toBe(0);
    expect(weekday('2026-11-01')).toBe(6);
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });

  it('lays out weeks with blanks outside the journal', () => {
    const map = buildMap(days(6));
    expect(map.weeks).toHaveLength(2);
    expect(map.weeks[0]!.map((d) => d?.date.slice(-2) ?? '')).toEqual([
      '',
      '',
      '28',
      '29',
      '30',
      '31',
      '01',
    ]);
    expect(map.weeks[1]![0]!.date).toBe('2026-11-02');
    expect(buildMap([])).toEqual({ weeks: [], months: [] });
  });

  it('names months where they begin and never on top of each other', () => {
    expect(buildMap(days(60)).months.map((m) => [m.column, m.label])).toEqual([
      [0, 'Nov'],
      [5, 'Dec'],
    ]);
    // A journal that starts in the last week of a month drops that name for the next one.
    const short = Array.from({ length: 30 }, (_, i) => day(addDays('2026-11-27', i)));
    expect(buildMap(short).months.map((m) => m.label)).toEqual(['Dec']);
  });

  it('says what happened on a day', () => {
    expect(longName(day('2026-11-02', { cravings: 2, ridden: 1, slipped: 1 }), 2026)).toBe(
      'Monday, November 2: 1 wave ridden, 1 slip',
    );
    expect(shortText(day('2026-11-02', { cravings: 4, ridden: 2, slipped: 2 }), 2026)).toBe(
      'Nov 2: 2 waves ridden, 2 slips.',
    );
    expect(shortText(day('2026-11-03'), 2026)).toBe('Nov 3: no waves logged.');
    expect(shortText(day('2026-11-04', { cravings: 1 }), 2026)).toBe(
      'Nov 4: 1 wave, not finished.',
    );
  });

  it('adds the year to a day from another year', () => {
    expect(shortText(day('2025-11-03'), 2026)).toBe('Nov 3, 2025: no waves logged.');
    expect(longName(day('2025-11-03'), 2026)).toBe('Monday, November 3, 2025: no waves logged');
  });

  it('moves by day and week and stops at the edges', () => {
    const map = buildMap(days(13)); // Wed Oct 28 to Mon Nov 9
    expect(move(map, { week: 0, day: 2 }, 'ArrowRight')).toEqual({ week: 1, day: 2 });
    expect(move(map, { week: 0, day: 2 }, 'ArrowLeft')).toEqual({ week: 0, day: 2 });
    expect(move(map, { week: 0, day: 2 }, 'ArrowUp')).toEqual({ week: 0, day: 2 });
    expect(move(map, { week: 0, day: 2 }, 'ArrowDown')).toEqual({ week: 0, day: 3 });
    expect(move(map, { week: 1, day: 0 }, 'End')).toEqual({ week: 2, day: 0 });
    expect(move(map, { week: 2, day: 0 }, 'Home')).toEqual({ week: 1, day: 0 });
  });

  it('gives a tap to the nearest day, even between squares or on a blank', () => {
    const map = buildMap(days(6));
    expect(nearest(map, 0, 50)).toEqual({ week: 0, day: 2 });
    expect(nearest(map, 29, 9)).toEqual({ week: 1, day: 0 });
  });

  it('draws the growth line for no, one and two points', () => {
    expect(growthPath([])).toBeNull();
    expect(growthPath([4])!.line.startsWith('M0 ')).toBe(true);
    expect(growthPath([1, 9])!.area.endsWith('Z')).toBe(true);
  });
});

describe('DayMapComponent', () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-28T12:00:00Z') }));
  afterEach(() => vi.useRealTimers());

  async function render(list: DayCount[]) {
    const f = TestBed.createComponent(DayMapComponent);
    f.componentRef.setInput('days', list);
    await f.whenStable();
    return { f, el: f.nativeElement as HTMLElement };
  }
  const list = [
    day('2026-11-02', { cravings: 2, ridden: 1, slipped: 1 }),
    day('2026-11-03'),
    day('2026-11-04'),
  ];
  const cells = (el: HTMLElement) => Array.from(el.querySelectorAll<HTMLElement>('[data-date]'));
  const said = (el: HTMLElement) => el.querySelector('[aria-live]')!.textContent!.trim();

  it('has one tab stop, the newest day, and names every square', async () => {
    const { el } = await render(list);
    expect(
      cells(el)
        .filter((c) => c.tabIndex === 0)
        .map((c) => c.dataset['date']),
    ).toEqual(['2026-11-04']);
    expect(el.querySelector('[data-date="2026-11-02"]')!.getAttribute('aria-label')).toBe(
      'Monday, November 2: 1 wave ridden, 1 slip',
    );
    expect(el.querySelectorAll('[data-date="2026-11-02"] span')).toHaveLength(1);
    expect(said(el)).toBe('Tap a day for details.');
  });

  it('picks a day with the arrows or a click, and announces it', async () => {
    const { f, el } = await render(list);
    const [monday, , wednesday] = cells(el);
    wednesday!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
    await f.whenStable();
    expect(said(el)).toBe('Nov 3: no waves logged.');
    monday!.click();
    await f.whenStable();
    expect(said(el)).toBe('Nov 2: 1 wave ridden, 1 slip.');
    expect(monday!.getAttribute('aria-selected')).toBe('true');
    expect(monday!.tabIndex).toBe(0);
  });
});
