import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';
import { registerIcons } from '../icon/icon-registry';
import { IconComponent } from '../icon/icon.component';
import { KIT_ICONS } from '../icon/kit-icons';

export type NoticeTone = 'info' | 'locked' | 'problem';

const TONES: Record<NoticeTone, { classes: string; icon: string }> = {
  info: { classes: 'bg-primary-soft text-on-primary-soft', icon: 'check' },
  locked: { classes: 'bg-raised text-ink', icon: 'lock' },
  problem: { classes: 'bg-coral-soft text-on-coral-soft', icon: 'circle-alert' },
};

/** A message for the whole page. A problem is announced to screen readers. */
@Component({
  selector: 'crest-notice',
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class]': "'flex items-start gap-3 rounded-2xl px-5 py-4 ' + style().classes",
    '[attr.role]': "tone() === 'problem' ? 'alert' : status() ? 'status' : null",
  },
  template: `<crest-icon class="mt-0.5" [name]="style().icon" [size]="20" />
    <div class="flex min-w-0 flex-col gap-2 wrap-break-word"><ng-content /></div>`,
})
export class NoticeComponent {
  readonly tone = input<NoticeTone>('info');
  /** Announce an info or locked notice politely. A problem is always an alert. */
  readonly status = input(false, { transform: booleanAttribute });
  protected readonly style = computed(() => TONES[this.tone()]);

  constructor() {
    registerIcons(KIT_ICONS);
  }
}
