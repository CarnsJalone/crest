import { TestBed } from '@angular/core/testing';
import {
  ItemChooserComponent,
  type ChooserGroup,
} from '../../../../../../src/client/src/app/shared/ui/item-chooser/item-chooser.component';

const GROUPS: ChooserGroup[] = [
  { label: 'Yours', items: [{ id: 'porch', name: 'Porch', description: 'Sit outside' }] },
  { label: 'From your files', items: [] },
  {
    label: 'Built into crest',
    items: [
      { id: 'walk', name: 'Short walk' },
      { id: 'water', name: 'Cold water', description: 'Splash your face' },
    ],
  },
];

function setup(inputs: { disabled?: string[]; query?: string } = {}) {
  const f = TestBed.createComponent(ItemChooserComponent);
  f.componentRef.setInput('groups', GROUPS);
  if (inputs.disabled) f.componentRef.setInput('disabled', inputs.disabled);
  if (inputs.query !== undefined) f.componentRef.setInput('query', inputs.query);
  const picked: string[] = [];
  f.componentInstance.choose.subscribe((id) => picked.push(id));
  f.detectChanges();
  return { el: f.nativeElement as HTMLElement, picked };
}

describe('ItemChooserComponent', () => {
  it('groups the items and leaves out empty groups', () => {
    const { el } = setup();
    const heads = Array.from(el.querySelectorAll('h3')).map((h) => h.textContent?.trim());
    expect(heads).toEqual(['Yours', 'Built into crest']);
    expect(el.querySelectorAll('button')).toHaveLength(3);
  });

  it('chooses an item', () => {
    const { el, picked } = setup();
    (el.querySelectorAll('button')[1] as HTMLButtonElement).click();
    expect(picked).toEqual(['walk']);
  });

  it('filters by name or description, case-insensitively', () => {
    expect(setup({ query: 'SPLASH' }).el.textContent).toContain('Cold water');
    const { el } = setup({ query: 'porch' });
    expect(el.querySelectorAll('button')).toHaveLength(1);
    expect(el.querySelectorAll('h3')).toHaveLength(1);
  });

  it('says so when nothing matches', () => {
    expect(setup({ query: 'zzz' }).el.textContent).toContain('Nothing matches that.');
  });

  it('shows taken items as "Already here" and does not let you choose them', () => {
    const { el, picked } = setup({ disabled: ['walk'] });
    const walk = el.querySelectorAll('button')[1] as HTMLButtonElement;
    expect(walk.disabled).toBe(true);
    expect(walk.textContent).toContain('Already here');
    walk.click();
    expect(picked).toEqual([]);
    expect((el.querySelectorAll('button')[0] as HTMLButtonElement).disabled).toBe(false);
  });
});
