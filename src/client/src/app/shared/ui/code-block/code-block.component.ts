import { booleanAttribute, ChangeDetectionStrategy, Component, input, signal } from '@angular/core';
import { registerIcons } from '../icon/icon-registry';
import { KIT_ICONS } from '../icon/kit-icons';
import { IconComponent } from '../icon/icon.component';

/** Preformatted text (YAML, a command) with a Copy button. Scrolls inside its own box. */
@Component({
  selector: 'crest-code-block',
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class]':
      "inline() ? 'flex items-center gap-1 rounded-xl bg-raised py-1 pr-1 pl-4' : 'flex flex-col gap-2'",
  },
  template: `<pre
      tabindex="0"
      [class]="
        inline()
          ? 'min-w-0 flex-1 overflow-x-auto py-2 text-sm whitespace-pre-wrap break-all text-ink'
          : 'max-h-80 overflow-auto rounded-xl border border-line bg-raised p-3 text-sm text-ink'
      "
      [attr.aria-label]="label()"
    ><code>{{ text() }}</code></pre>
    @if (inline()) {
      <button
        type="button"
        class="flex size-11 shrink-0 items-center justify-center rounded-xl text-muted"
        (click)="copy()"
      >
        <crest-icon
          [name]="copied() ? 'check' : 'copy'"
          [size]="20"
          [label]="copied() ? 'Copied' : 'Copy'"
        />
      </button>
    } @else {
      <button
        type="button"
        class="tap inline-flex w-fit items-center gap-2 rounded-xl px-3 text-muted underline underline-offset-4"
        (click)="copy()"
      >
        <crest-icon name="copy" [size]="18" />{{ copied() ? 'Copied' : 'Copy' }}
      </button>
    }`,
})
export class CodeBlockComponent {
  readonly text = input.required<string>();
  readonly label = input('Code');
  /** One line in a panel, with the button inside it. */
  readonly inline = input(false, { transform: booleanAttribute });
  protected readonly copied = signal(false);

  constructor() {
    registerIcons(KIT_ICONS);
  }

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
