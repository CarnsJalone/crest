import { TestBed } from '@angular/core/testing';
import { ThemeService } from '../../../../src/client/src/app/core/theme.service';

describe('ThemeService', () => {
  beforeEach(() => {
    localStorage.clear();
    delete document.documentElement.dataset['theme'];
  });

  it('applies the saved choice to <html> and remembers a toggle', () => {
    localStorage.setItem('crest-theme', 'dark');
    const theme = TestBed.inject(ThemeService);
    TestBed.tick();
    expect(theme.isDark()).toBe(true);
    expect(document.documentElement.dataset['theme']).toBe('dark');

    theme.toggle();
    TestBed.tick();
    expect(theme.theme()).toBe('light');
    expect(localStorage.getItem('crest-theme')).toBe('light');
    expect(document.documentElement.dataset['theme']).toBe('light');
  });

  it('ignores a corrupt saved value', () => {
    localStorage.setItem('crest-theme', 'purple');
    expect(['light', 'dark']).toContain(TestBed.inject(ThemeService).theme());
  });
});
