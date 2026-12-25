import { TestBed } from '@angular/core/testing';
import { SeaButtonComponent } from '../../../../../../src/client/src/app/shared/ui/sea-button/sea-button.component';

describe('sea button', () => {
  it.each(['swelling', 'capsizing', 'calm'] as const)(
    '%s: is named by its title and hint, with the art hidden from assistive tech',
    async (sea) => {
      const f = TestBed.createComponent(SeaButtonComponent);
      f.componentRef.setInput('sea', sea);
      f.componentRef.setInput('heading', 'A title');
      f.componentRef.setInput('hint', 'A hint');
      await f.whenStable();
      const el = f.nativeElement as HTMLElement;
      expect(el.textContent?.replace(/\s+/g, ' ').trim()).toBe('A title A hint');
      const art = Array.from(el.querySelectorAll('svg'));
      expect(art.length).toBeGreaterThan(0);
      expect(art.every((s) => s.getAttribute('aria-hidden') === 'true')).toBe(true);
      expect(art.some((s) => s.querySelector('path[d^="M2 31"]'))).toBe(true);
    },
  );
});
