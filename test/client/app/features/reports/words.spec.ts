import type { Comparison } from '../../../../../src/client/src/app/core/api/models';
import {
  aboutPoints,
  bookingWhen,
  clearDaysSentence,
  comparisonWords,
  dayWord,
  fullBar,
  hourText,
  learningLine,
  partTitle,
  shortDate,
  sinceSlip,
} from '../../../../../src/client/src/app/features/reports/words';

const compare = (
  kind: Comparison['kind'],
  baseline: Comparison['baseline'],
  from: number,
  to: number,
): Comparison => ({ kind, baseline, from: { avg: from, n: 20 }, to: { avg: to, n: 30 } });

describe('report words', () => {
  it.each([
    [
      compare('smaller', 'first', 7.1, 5.2),
      'Your waves are starting smaller',
      'They used to start around 7. This month they start around 5.',
      'First four weeks',
    ],
    [
      compare('smaller', 'before', 7, 5),
      'Your waves are starting smaller',
      'The month before, they started around 7. This month, around 5.',
      'The four weeks before',
    ],
    [
      compare('rougher', 'before', 5.2, 6.1),
      'A rougher month than the last one',
      'Waves started around 6. The month before, around 5.',
      'The four weeks before',
    ],
    [
      compare('steady', 'before', 5.4, 5.1),
      'Your waves are holding steady',
      'They still start around 5.',
      'The four weeks before',
    ],
    [
      compare('rougher', 'before', 5.5, 6.4),
      'A rougher month than the last one',
      'Waves started around 6.4. The month before, around 5.5.',
      'The four weeks before',
    ],
  ])('tells a comparison %#', (c, title, sentence, fromLabel) => {
    expect(comparisonWords(c)).toEqual({ title, sentence, fromLabel });
  });

  it('counts days without a slip, for a young and an older journal', () => {
    expect(clearDaysSentence({ days: 30, clear: 26 }, { clear: 21 })).toBe(
      '26 of your last 30 days had no slip logged. The 30 before: 21.',
    );
    expect(clearDaysSentence({ days: 30, clear: 26 }, null)).toBe(
      '26 of your last 30 days had no slip logged.',
    );
    expect(clearDaysSentence({ days: 9, clear: 8 }, null)).toBe(
      '8 of your first 9 days had no slip logged.',
    );
    expect(clearDaysSentence({ days: 1, clear: 1 }, null)).toBe(
      'No slip logged on your first day.',
    );
  });

  it('uses singulars', () => {
    expect(sinceSlip(0)).toBe('Your last slip was today.');
    expect(sinceSlip(1)).toBe('1 day since your last slip.');
    expect(sinceSlip(8)).toBe('8 days since your last slip.');
    expect(aboutPoints(1.2)).toBe('1 point');
    expect(aboutPoints(3.1)).toBe('3 points');
    expect(learningLine([{ id: 'a', name: 'Walk', n: 1 }])).toBe(
      'Still learning: Walk, 1 wave so far.',
    );
    expect(
      learningLine([
        { id: 'a', name: 'Walk', n: 2 },
        { id: 'b', name: 'Tea', n: 1 },
      ]),
    ).toBe('Still learning: Walk, 2 waves so far; Tea, 1 wave so far.');
  });

  it('fills the best break to just under the next whole point', () => {
    expect(fullBar([{ id: 'a', name: 'A', eases: 3.1, n: 5, startable: true } as never])).toBe(4);
    expect(fullBar([{ id: 'a', name: 'A', eases: -1, n: 5 } as never])).toBe(1);
  });

  it('names hours, days and parts', () => {
    expect([hourText(0), hourText(12), hourText(21)]).toEqual(['12 AM', '12 PM', '9 PM']);
    expect(dayWord(21, 'today')).toBe('tonight');
    expect(dayWord(13, 'today')).toBe('today');
    expect(dayWord(21, 'tomorrow')).toBe('tomorrow');
    expect(partTitle('midday')).toBe('Waves rise most around midday');
    expect(partTitle(null)).toBe('Waves rise at different times');
    expect(shortDate('2026-09-01', 2026)).toBe('Sep 1');
  });

  it('adds the year to a date from another year', () => {
    expect(shortDate('2025-12-14', 2026)).toBe('Dec 14, 2025');
    expect(shortDate('2026-12-14', 2026)).toBe('Dec 14');
  });

  it('names the day a check-in saved now would be booked for', () => {
    const due = '2026-12-28T21:00:00Z';
    const at = (time: string) => bookingWhen(due, Date.parse(time), 'UTC');
    expect(at('2026-12-28T12:00:00Z')).toBe('today');
    expect(at('2026-12-28T22:00:00Z')).toBe('tomorrow'); // due, unanswered
    expect(at('2026-12-29T00:30:00Z')).toBe('today'); // past midnight: 9 PM is today again
    expect(bookingWhen(due, Date.parse('2026-12-28T12:00:00Z'), 'Pacific/Auckland')).toBe('today');
  });
});
