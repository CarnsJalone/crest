import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { extraIcons } from './icon-registry';
import { ICON_SET } from './icon-set';

/** Lucide icon as inline SVG. Decorative unless `label` is given. Unknown names show a circle. */
@Component({
  selector: 'crest-icon',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'inline-flex shrink-0' },
  template: `<svg
    xmlns="http://www.w3.org/2000/svg"
    [attr.width]="size()"
    [attr.height]="size()"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="2"
    stroke-linecap="round"
    stroke-linejoin="round"
    [attr.role]="label() ? 'img' : null"
    [attr.aria-label]="label() || null"
    [attr.aria-hidden]="label() ? null : 'true'"
    focusable="false"
    [innerHTML]="markup()"
  ></svg>`,
})
export class IconComponent {
  readonly name = input.required<string>();
  readonly size = input(24);
  readonly label = input('');

  private readonly sanitizer = inject(DomSanitizer);
  // The markup is vendored Lucide SVG shipped in the bundle, never user input.
  protected readonly markup = computed(() =>
    this.sanitizer.bypassSecurityTrustHtml(
      ICON_SET[this.name()] ?? extraIcons()[this.name()] ?? ICON_SET['circle'] ?? '',
    ),
  );
}
