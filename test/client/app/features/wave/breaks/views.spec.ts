import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { BreakDetail } from '../../../../../../src/client/src/app/core/api/models';
import { BackgroundBreakView } from '../../../../../../src/client/src/app/features/wave/breaks/background-break.view';
import {
  BREAK_HOST,
  type BreakHost,
  type PrimaryAction,
} from '../../../../../../src/client/src/app/features/wave/breaks/break-host';
import { GuidedBreakView } from '../../../../../../src/client/src/app/features/wave/breaks/guided-break.view';

const detail = (over: Partial<BreakDetail['chosen']>): BreakDetail => ({
  chosen: {
    id: 'b',
    name: 'B',
    type: 'guided-instructions',
    steps: [],
    games: [],
    minutes: 3,
    start_label: 'Start',
    done_label: 'Done',
    ...over,
  },
  principles: [],
});

function setup() {
  const primary = signal<PrimaryAction | null>(null);
  const host: BreakHost = {
    primary,
    immersive: signal(false),
    intro: signal(''),
    start: () => Promise.resolve(),
    run: signal(null),
    phase: signal('before'),
    finish: () => Promise.resolve(),
  };
  TestBed.configureTestingModule({ providers: [{ provide: BREAK_HOST, useValue: host }] });
  return { primary };
}

describe('guided break view', () => {
  it('before it starts, previews the steps and does not touch the main button', async () => {
    const { primary } = setup();
    const f = TestBed.createComponent(GuidedBreakView);
    f.componentRef.setInput('detail', detail({ steps: [{ text: 'One' }, { text: 'Two' }] }));
    await f.whenStable();
    expect(f.nativeElement.textContent).toContain('One');
    expect(f.nativeElement.textContent).toContain('Two');
    expect(primary()).toBeNull();
  });

  it('with no steps there is nothing to take over the button: the page shows Done', async () => {
    const { primary } = setup();
    const f = TestBed.createComponent(GuidedBreakView);
    f.componentRef.setInput('detail', detail({}));
    f.componentRef.setInput('running', true);
    await f.whenStable();
    expect(primary()).toBeNull();
  });

  it('while running, goes Next through each step and hands back to Done on the last', async () => {
    const { primary } = setup();
    const f = TestBed.createComponent(GuidedBreakView);
    f.componentRef.setInput(
      'detail',
      detail({ steps: [{ text: 'One' }, { text: 'Two', seconds: 4 }] }),
    );
    f.componentRef.setInput('running', true);
    await f.whenStable();
    expect(f.nativeElement.textContent).toContain('One');
    expect(primary()?.label).toBe('Next');
    primary()?.run();
    await f.whenStable();
    expect(f.nativeElement.textContent).toContain('Two');
    expect(f.nativeElement.textContent).toContain('4s');
    expect(primary()).toBeNull(); // the last step: the page's Done button is the main one
  });
});

describe('background break view', () => {
  it('says about how long before it starts', async () => {
    setup();
    const f = TestBed.createComponent(BackgroundBreakView);
    f.componentRef.setInput('detail', detail({ type: 'background-task', minutes: 5 }));
    await f.whenStable();
    expect(f.nativeElement.textContent).toContain('5 minutes');
  });

  it('keeps it warm while it runs', async () => {
    setup();
    const f = TestBed.createComponent(BackgroundBreakView);
    f.componentRef.setInput('detail', detail({ type: 'background-task' }));
    f.componentRef.setInput('running', true);
    await f.whenStable();
    expect(f.nativeElement.textContent).toContain("We'll be here");
  });
});
