import { TestBed } from '@angular/core/testing';
import type { Principle } from '../../../../../../src/client/src/app/core/api/models';
import { PrinciplesDeckComponent } from '../../../../../../src/client/src/app/shared/ui/principles-deck/principles-deck.component';

const P = (id: string): Principle => ({ id, name: id, description: null, scope: 'global' });

describe('PrinciplesDeckComponent', () => {
  it('reports each principle once, and only while active', () => {
    const fixture = TestBed.createComponent(PrinciplesDeckComponent);
    fixture.componentRef.setInput('principles', [P('one'), P('two')]);
    fixture.componentRef.setInput('active', false);
    const seen: string[] = [];
    fixture.componentInstance.seen.subscribe((id) => seen.push(id));
    fixture.detectChanges();
    expect(seen).toEqual([]);

    fixture.componentRef.setInput('active', true);
    fixture.detectChanges();
    expect(seen).toEqual(['one']);

    fixture.componentRef.setInput('active', false);
    fixture.componentRef.setInput('active', true); // a sheet reopened: no double log
    fixture.detectChanges();
    expect(seen).toEqual(['one']);

    (fixture.nativeElement as HTMLElement).querySelector('button')!.click();
    fixture.detectChanges();
    expect(seen).toEqual(['one', 'two']);
  });
});
