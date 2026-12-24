/** The settings kit's parts: their states, how a row labels its control, and what they ask for. */
import { Component, signal, type Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { CheckRowComponent } from '../../../../../src/client/src/app/shared/ui/check-row/check-row.component';
import { EmptyRowComponent } from '../../../../../src/client/src/app/shared/ui/empty-row/empty-row.component';
import { ItemRowComponent } from '../../../../../src/client/src/app/shared/ui/item-row/item-row.component';
import { ListRowComponent } from '../../../../../src/client/src/app/shared/ui/list-row/list-row.component';
import { NoticeComponent } from '../../../../../src/client/src/app/shared/ui/notice/notice.component';
import { OpenRowComponent } from '../../../../../src/client/src/app/shared/ui/open-row/open-row.component';
import { PageHeaderComponent } from '../../../../../src/client/src/app/shared/ui/page-header/page-header.component';
import { PageTabsComponent } from '../../../../../src/client/src/app/shared/ui/page-tabs/page-tabs.component';
import { RowControlDirective } from '../../../../../src/client/src/app/shared/ui/row/row-control.directive';
import { RowComponent } from '../../../../../src/client/src/app/shared/ui/row/row.component';
import { SaveRowComponent } from '../../../../../src/client/src/app/shared/ui/save-row/save-row.component';
import { SectionComponent } from '../../../../../src/client/src/app/shared/ui/section/section.component';
import { ServiceRowComponent } from '../../../../../src/client/src/app/shared/ui/service-row/service-row.component';
import { StepRowComponent } from '../../../../../src/client/src/app/shared/ui/step-row/step-row.component';
import { SwitchComponent } from '../../../../../src/client/src/app/shared/ui/switch/switch.component';
import { TextFieldComponent } from '../../../../../src/client/src/app/shared/ui/text-field/text-field.component';
import { ToggleComponent } from '../../../../../src/client/src/app/shared/ui/toggle/toggle.component';

function make<T>(type: Type<T>, inputs: Record<string, unknown> = {}) {
  TestBed.configureTestingModule({ providers: [provideRouter([])] });
  const f = TestBed.createComponent(type);
  for (const [k, v] of Object.entries(inputs)) f.componentRef.setInput(k, v);
  f.detectChanges();
  return { f, el: f.nativeElement as HTMLElement, c: f.componentInstance };
}
const byLabel = (el: HTMLElement, label: string) =>
  el.querySelector<HTMLElement>(`[aria-label="${label}"]`)!.closest('button') as HTMLButtonElement;
const text = (el: Element) => el.textContent?.replace(/\s+/g, ' ').trim() ?? '';

@Component({
  imports: [RowComponent, RowControlDirective, SwitchComponent, TextFieldComponent],
  template: `<crest-row label="Name" hint="Just for you" [problem]="problem()">
      <crest-text-field bare />
    </crest-row>
    <crest-row label="Kind">
      <select crestRowControl></select>
    </crest-row>
    <crest-row label="Ring me" hint="Loudly">
      <crest-switch bare [checked]="false" (asked)="asked.push($event)" />
    </crest-row>`,
})
class RowsHost {
  readonly problem = signal('');
  readonly asked: boolean[] = [];
}

describe('crest-row', () => {
  const describedBy = (el: HTMLElement, control: Element) =>
    (control.getAttribute('aria-describedby') ?? '')
      .split(' ')
      .filter(Boolean)
      .map((id) => text(el.querySelector(`[id="${id}"]`)!));

  it('labels its control and ties the hint and the problem to it', () => {
    const { f, el, c } = make(RowsHost);
    const input = el.querySelector('input')!;
    expect(el.querySelector(`label[for="${input.id}"]`)!.textContent).toBe('Name');
    expect(describedBy(el, input)).toEqual(['Just for you']);
    expect(input.hasAttribute('aria-invalid')).toBe(false);
    c.problem.set('Give it a name.');
    f.detectChanges();
    expect(describedBy(el, input)).toEqual(['Just for you', 'Give it a name.']);
    expect(input.getAttribute('aria-invalid')).toBe('true');
    const select = el.querySelector('select')!;
    expect(el.querySelector(`label[for="${select.id}"]`)!.textContent).toBe('Kind');
  });

  it('names a bare switch, which asks and does not flip itself', () => {
    const { f, el, c } = make(RowsHost);
    const sw = el.querySelector<HTMLButtonElement>('[role=switch]')!;
    expect(text(el.querySelector(`[id="${sw.getAttribute('aria-labelledby')}"]`)!)).toBe('Ring me');
    sw.click();
    f.detectChanges();
    expect(c.asked).toEqual([true]);
    expect(sw.getAttribute('aria-checked')).toBe('false');
  });
});

describe('save row', () => {
  const save = (el: HTMLElement) => el.querySelector<HTMLButtonElement>('button[type=submit]')!;
  const status = (el: HTMLElement) => text(el.querySelector('[role=status]')!);

  it('says where things stand, and offers Undo only for a change', () => {
    const { f, el, c } = make(SaveRowComponent, { dirty: false });
    let undone = 0;
    c.undo.subscribe(() => undone++);
    expect([status(el), save(el).disabled]).toEqual(['Nothing to save', true]);
    f.componentRef.setInput('saved', true);
    f.detectChanges();
    expect(status(el)).toBe('Saved.');
    f.componentRef.setInput('dirty', true);
    f.detectChanges();
    expect([status(el), save(el).disabled]).toEqual(['Not saved yet', false]);
    el.querySelector<HTMLButtonElement>('button[type=button]')!.click();
    expect(undone).toBe(1);
    f.componentRef.setInput('busy', true);
    f.detectChanges();
    expect(save(el).disabled).toBe(true);
  });
});

describe('item row', () => {
  it('moves and removes by name, and cannot move past an end', () => {
    const { el, c } = make(ItemRowComponent, {
      title: 'Walk',
      movable: true,
      first: true,
      removable: true,
    });
    const got: unknown[] = [];
    c.moved.subscribe((by) => got.push(by));
    c.removed.subscribe(() => got.push('removed'));
    expect(byLabel(el, 'Move Walk up').disabled).toBe(true);
    byLabel(el, 'Move Walk down').click();
    byLabel(el, 'Remove Walk').click();
    expect(got).toEqual([1, 'removed']);
    expect(el.querySelector('a')).toBeNull();
  });

  it('is a link with a chevron when it has somewhere to go', () => {
    const { el } = make(ItemRowComponent, { title: 'Walk', link: '/x' });
    expect(el.querySelector('a')!.getAttribute('href')).toBe('/x');
  });
});

describe('list row', () => {
  it('opens as a whole only when it has a name for that', () => {
    const { f, el, c } = make(ListRowComponent, { title: 'Sam' });
    expect(el.querySelector('button')).toBeNull();
    let opened = 0;
    c.opened.subscribe(() => opened++);
    f.componentRef.setInput('openLabel', 'Edit Sam');
    f.componentRef.setInput('badges', [{ text: 'Admin' }]);
    f.detectChanges();
    byLabel(el, 'Edit Sam')?.click();
    el.querySelector<HTMLButtonElement>('[aria-label="Edit Sam"]')!.click();
    expect(opened).toBeGreaterThan(0);
    expect(text(el)).toContain('Admin');
  });
});

describe('service row', () => {
  it('shows a switch only when asked for one, and announces a check', () => {
    const { f, el, c } = make(ServiceRowComponent, { name: 'Phone', icon: 'bell' });
    expect(el.querySelector('[role=switch]')).toBeNull();
    const asked: boolean[] = [];
    c.toggled.subscribe((v) => asked.push(v));
    f.componentRef.setInput('switchLabel', 'Check-backs');
    f.componentRef.setInput('problem', 'Last send failed.');
    f.detectChanges();
    const sw = el.querySelector<HTMLButtonElement>('[role=switch]')!;
    expect(sw.getAttribute('aria-label')).toBe('Check-backs: Phone');
    sw.click();
    expect(asked).toEqual([true]);
    f.componentRef.setInput('message', { text: 'It works.', ok: true });
    f.detectChanges();
    expect(text(el.querySelector('[role=status]')!)).toBe('It works.');
    expect(text(el)).not.toContain('Last send failed.');
  });
});

describe('page tabs', () => {
  const tabs = [
    { path: '/a', label: 'General' },
    { path: '/b', label: 'Account' },
  ];
  it('lists the sibling pages, and nothing when there is only one', () => {
    const { f, el } = make(PageTabsComponent, { items: tabs, label: 'Settings' });
    expect(Array.from(el.querySelectorAll('a'), text)).toEqual(['General', 'Account']);
    f.componentRef.setInput('items', tabs.slice(1));
    f.detectChanges();
    expect(el.querySelector('nav')).toBeNull();
  });
});

describe('page header', () => {
  it('has the heading, the sentence and a way back', () => {
    const { el } = make(PageHeaderComponent, {
      heading: 'Users',
      sentence: 'Everyone.',
      back: { to: '/settings', label: 'Settings' },
    });
    expect(text(el.querySelector('h1')!)).toBe('Users');
    expect(text(el)).toContain('Everyone.');
    expect(el.querySelector('a')!.getAttribute('href')).toBe('/settings');
  });
});

describe('the plain rows', () => {
  it('a problem notice is an alert; others are quiet unless asked', () => {
    expect(make(NoticeComponent, { tone: 'problem' }).el.getAttribute('role')).toBe('alert');
    TestBed.resetTestingModule();
    expect(make(NoticeComponent, { tone: 'locked' }).el.getAttribute('role')).toBeNull();
    TestBed.resetTestingModule();
    expect(make(NoticeComponent, { status: true }).el.getAttribute('role')).toBe('status');
  });

  it('a check says whether it passed, with the fix only for a failure', () => {
    const { f, el } = make(CheckRowComponent, { ok: true, label: 'Address', fix: 'Set it.' });
    expect(el.querySelector('[aria-label="OK"]')).not.toBeNull();
    expect(text(el)).not.toContain('Set it.');
    f.componentRef.setInput('ok', false);
    f.detectChanges();
    expect(el.querySelector('[aria-label="Needs a fix"]')).not.toBeNull();
    expect(text(el)).toContain('Set it.');
  });

  it('a step, an empty row and an open row show their words', () => {
    expect(text(make(StepRowComponent, { number: 2, heading: 'Open it' }).el)).toMatch(
      /^2\s*Open it$/,
    );
    TestBed.resetTestingModule();
    expect(text(make(EmptyRowComponent, { text: 'None yet.' }).el)).toBe('None yet.');
  });

  it('a section names its panel with a heading, hidden or not', () => {
    const { el } = make(SectionComponent, {
      heading: 'Pages',
      description: 'All of them.',
      hideHeading: true,
    });
    expect(el.querySelector('h2')!.classList).toContain('sr-only');
    expect(text(el)).toContain('All of them.');
  });
});

@Component({
  imports: [OpenRowComponent],
  template: `<button crest-open-row type="button" label="Show" hint="a file"></button>`,
})
class OpenHost {}

describe('open row', () => {
  it('is one button with its words in it', () => {
    const { el } = make(OpenHost);
    expect(text(el.querySelector('button')!)).toMatch(/^Show\s*a file/);
  });
});

describe('toggle', () => {
  it('is a named radio pair that reports the choice', () => {
    const { el, c } = make(ToggleComponent, {
      legend: 'How to add it',
      choices: [
        { id: 'pick', label: 'Pick' },
        { id: 'make', label: 'Make' },
      ],
      value: 'pick',
    });
    expect(text(el.querySelector('legend')!)).toBe('How to add it');
    const radios = el.querySelectorAll<HTMLInputElement>('input[type=radio]');
    expect([radios[0]!.checked, radios[1]!.checked]).toEqual([true, false]);
    radios[1]!.click();
    expect(c.value()).toBe('make');
  });
});
