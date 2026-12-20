import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';

/**
 * The craving flow: one centred column, no navigation (fewer exits, less distraction).
 * Pages add the safety footer or a bottom bar themselves, where they want one.
 */
@Component({
  selector: 'crest-flow-shell',
  imports: [RouterOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'shell flex min-h-dvh flex-col pb-6' },
  template: `<main id="main" class="flex flex-1 flex-col gap-6"><router-outlet /></main>`,
})
export class FlowShellComponent {}
