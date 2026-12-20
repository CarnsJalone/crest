import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IconComponent } from '../../shared/ui/icon/icon.component';

/** Always-reachable "I slipped" plus a quiet line to a human. */
@Component({
  selector: 'crest-safety-footer',
  imports: [RouterLink, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col items-center gap-2 pt-2 text-center' },
  template: `@if (showSlip()) {
      <a
        routerLink="/slip"
        [queryParams]="sid() ? { sid: sid() } : null"
        class="tap inline-flex items-center gap-2 rounded-xl px-4 font-medium text-on-coral-soft"
      >
        <crest-icon name="life-buoy" [size]="20" />I slipped
      </a>
    }
    <a href="tel:988" class="text-sm text-muted underline underline-offset-4">
      Need to talk to someone? Call or text 988
    </a>`,
})
export class SafetyFooterComponent {
  /** The open craving session, so a slip lands on it. */
  readonly sid = input<string | null>(null);
  readonly showSlip = input(true);
}
