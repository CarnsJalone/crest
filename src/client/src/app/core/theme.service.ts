import { DOCUMENT } from '@angular/common';
import { Injectable, computed, effect, inject, signal } from '@angular/core';

export type Theme = 'light' | 'dark';

/** Colours Chart.js needs, read from the CSS tokens so charts match the theme. */
export interface Palette {
  ink: string;
  muted: string;
  line: string;
  surface: string;
  primary: string;
  primarySoft: string;
  sand: string;
  coral: string;
}

const KEY = 'crest-theme';

/** Light/dark theme. Follows the OS until the user picks one; the pick is remembered. */
@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly doc = inject(DOCUMENT);
  private readonly saved = signal<Theme | null>(this.readSaved());
  private readonly os = signal<Theme>(this.osTheme());

  readonly theme = computed<Theme>(() => this.saved() ?? this.os());
  readonly isDark = computed(() => this.theme() === 'dark');
  /** Re-read whenever the theme changes, so charts repaint with the right colours. */
  readonly palette = computed<Palette>(() => {
    this.theme();
    return this.readPalette();
  });

  constructor() {
    const mq = this.doc.defaultView?.matchMedia('(prefers-color-scheme: dark)');
    mq?.addEventListener('change', (e) => this.os.set(e.matches ? 'dark' : 'light'));
    effect(() => {
      const t = this.theme();
      this.doc.documentElement.dataset['theme'] = t;
      const bg = this.token('--bg');
      this.doc.querySelector('meta[name="theme-color"]')?.setAttribute('content', bg);
    });
  }

  toggle(): void {
    const next: Theme = this.isDark() ? 'light' : 'dark';
    this.saved.set(next);
    this.doc.documentElement.dataset['theme'] = next; // now, not after the next effect pass
    this.doc.defaultView?.localStorage.setItem(KEY, next);
  }

  private readSaved(): Theme | null {
    const v = this.doc.defaultView?.localStorage.getItem(KEY);
    return v === 'light' || v === 'dark' ? v : null;
  }

  private osTheme(): Theme {
    return this.doc.defaultView?.matchMedia('(prefers-color-scheme: dark)').matches
      ? 'dark'
      : 'light';
  }

  private token(name: string): string {
    const el = this.doc.documentElement;
    return this.doc.defaultView?.getComputedStyle(el).getPropertyValue(name).trim() ?? '';
  }

  private readPalette(): Palette {
    return {
      ink: this.token('--ink'),
      muted: this.token('--muted'),
      line: this.token('--line'),
      surface: this.token('--surface'),
      primary: this.token('--primary'),
      primarySoft: this.token('--primary-soft'),
      sand: this.token('--sand'),
      coral: this.token('--coral'),
    };
  }
}
