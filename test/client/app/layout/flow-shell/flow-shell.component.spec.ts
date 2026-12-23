import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { FlowShellComponent } from '../../../../../src/client/src/app/layout/flow-shell/flow-shell.component';

describe('FlowShellComponent', () => {
  it('always offers a way home: a brand link to / named "crest, home"', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(FlowShellComponent);
    await fixture.whenStable();
    const el: HTMLElement = fixture.nativeElement;
    const home = el.querySelector<HTMLAnchorElement>('a[aria-label="crest, home"]');
    expect(home).not.toBeNull();
    expect(home?.getAttribute('href')).toBe('/');
    // the header sits above the page content, and is the only chrome
    expect(el.querySelector('crest-flow-header')?.nextElementSibling?.id).toBe('main');
    expect(el.querySelectorAll('crest-flow-header a, crest-flow-header button').length).toBe(1);
  });
});
