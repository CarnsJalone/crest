import { ChangeDetectionStrategy, Component, input, signal } from '@angular/core';
import { IconComponent } from '../icon/icon.component';

/** Preformatted text (YAML, a command) with a Copy button. Scrolls inside its own box. */
@Component({
  selector: 'crest-code-block',
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-2' },
  template: `<pre
      class="max-h-80 overflow-auto rounded-xl border border-line bg-raised p-3 text-sm text-ink"
      tabindex="0"
      [attr.aria-label]="label()"
    ><code>{{ text() }}</code></pre>
    <button
      type="button"
      class="tap inline-flex w-fit items-center gap-2 rounded-xl px-3 text-muted underline underline-offset-4"
      (click)="copy()"
    >
      <crest-icon name="copy" [size]="18" />{{ copied() ? 'Copied' : 'Copy' }}
    </button>`,
})
export class CodeBlockComponent {
  readonly text = input.required<string>();
  readonly label = input('Code');
  protected readonly copied = signal(false);

  protected async copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.text());
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), 1500);
    } catch {
      this.copied.set(false); // blocked (not a secure context): the text is selectable anyway
    }
  }
}
