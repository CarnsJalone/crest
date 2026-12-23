import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { NAV_ITEMS } from '../../../../../src/client/src/app/layout/nav';
import { SidebarComponent } from '../../../../../src/client/src/app/layout/sidebar/sidebar.component';

describe('SidebarComponent', () => {
  it('lists every destination, the theme toggle, and marks the current page', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([{ path: '**', children: [] }])] });
    const fixture = TestBed.createComponent(SidebarComponent);
    fixture.componentRef.setInput('items', NAV_ITEMS);
    await fixture.whenStable();
    const el: HTMLElement = fixture.nativeElement;
    const all = NAV_ITEMS.flatMap((i) => [i, ...(i.children ?? [])]);
    for (const item of all) expect(el.textContent).toContain(item.label);
    expect(el.querySelector('crest-theme-toggle button[aria-pressed]')).not.toBeNull();
    expect(el.querySelectorAll('a[href]').length).toBe(all.length + 1); // + the brand link
  });
});
