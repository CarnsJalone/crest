import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { BreakDetail } from '../../../core/api/models';
import { WaveStore } from '../wave.store';
import { BackgroundBreakView } from './background-break.view';
import { BREAK_HOST, type BreakHost, type PrimaryAction } from './break-host';
import { GuidedBreakView } from './guided-break.view';

const detail = (over: Partial<BreakDetail['chosen']>): BreakDetail => ({
  chosen: { id: 'b', name: 'B', type: 'guided-instructions', steps: [], ...over },
  principles: [],
});

function setup(d: BreakDetail, startBreak = vi.fn()) {
  const primary = signal<PrimaryAction | null>(null);
  const leaveBreak = vi.fn().mockResolvedValue(undefined);
  TestBed.configureTestingModule({
    providers: [
      { provide: BREAK_HOST, useValue: { primary } satisfies BreakHost },
      { provide: WaveStore, useValue: { sid: 'sid1', leaveBreak, startBreak } },
    ],
  });
  return { primary, leaveBreak, startBreak, d };
}

describe('guided break view', () => {
  afterEach(() => sessionStorage.clear());

  it('with no steps, the main button is Done', async () => {
    const { primary, leaveBreak, d } = setup(detail({}));
    const f = TestBed.createComponent(GuidedBreakView);
    f.componentRef.setInput('detail', d);
    await f.whenStable();
    expect(primary()?.label).toBe('Done');
    primary()?.run();
    expect(leaveBreak).toHaveBeenCalledWith('b', 'done');
  });

  it('with steps, goes Next through each one and ends on Done', async () => {
    const { primary, leaveBreak, d } = setup(
      detail({ steps: [{ text: 'One' }, { text: 'Two', seconds: 4 }] }),
    );
    const f = TestBed.createComponent(GuidedBreakView);
    f.componentRef.setInput('detail', d);
    await f.whenStable();
    expect(f.nativeElement.textContent).toContain('One');
    expect(primary()?.label).toBe('Next');
    primary()?.run();
    await f.whenStable();
    expect(f.nativeElement.textContent).toContain('Two');
    expect(f.nativeElement.textContent).toContain('4s');
    expect(primary()?.label).toBe('Done');
    expect(leaveBreak).not.toHaveBeenCalled();
    primary()?.run();
    expect(leaveBreak).toHaveBeenCalledWith('b', 'done');
  });
});

describe('background break view', () => {
  afterEach(() => sessionStorage.clear());

  it('starts on tap, shows the countdown, and "I\'m back" ends it', async () => {
    const ends = new Date(Date.now() + 180_000).toISOString();
    const start = vi.fn().mockResolvedValue({
      break_id: 'b',
      type: 'background-task',
      started_at: new Date().toISOString(),
      ends_at: ends,
    });
    const { primary, leaveBreak, d } = setup(
      detail({ type: 'background-task', minutes: 3 }),
      start,
    );
    const f = TestBed.createComponent(BackgroundBreakView);
    f.componentRef.setInput('detail', d);
    await f.whenStable();
    expect(primary()?.label).toBe('Start');
    expect(f.nativeElement.textContent).toContain('3 minutes');

    primary()?.run();
    await vi.waitFor(() => expect(primary()?.label).toBe("I'm back"));
    await f.whenStable();
    expect(f.nativeElement.textContent).toMatch(/[23]:\d\d/);
    expect(sessionStorage.getItem('crest.break.sid1.b')).toBe(String(Date.parse(ends)));

    primary()?.run();
    expect(leaveBreak).toHaveBeenCalledWith('b', 'done');
    expect(sessionStorage.getItem('crest.break.sid1.b')).toBeNull();
  });

  it('stays on Start when the break could not begin', async () => {
    const { primary, d } = setup(
      detail({ type: 'background-task' }),
      vi.fn().mockResolvedValue(null),
    );
    const f = TestBed.createComponent(BackgroundBreakView);
    f.componentRef.setInput('detail', d);
    await f.whenStable();
    primary()?.run();
    await f.whenStable();
    expect(primary()?.label).toBe('Start');
  });

  it('picks the countdown up after a reload, and finishes once it has run out', async () => {
    sessionStorage.setItem('crest.break.sid1.b', String(Date.now() - 1000));
    const { leaveBreak, d } = setup(detail({ type: 'background-task' }));
    const f = TestBed.createComponent(BackgroundBreakView);
    f.componentRef.setInput('detail', d);
    await vi.waitFor(() => expect(leaveBreak).toHaveBeenCalledWith('b', 'done'));
    expect(leaveBreak).toHaveBeenCalledTimes(1);
  });
});
