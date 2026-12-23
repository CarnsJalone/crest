import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { FlowHeaderComponent } from '../flow-header/flow-header.component';

/**
 * The craving flow: one centred column with a slim way home and no other navigation (fewer
 * exits, less distraction). Pages add the safety footer or a bottom bar themselves.
 */
@Component({
  selector: 'crest-flow-shell',
  imports: [RouterOutlet, FlowHeaderComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'shell flex min-h-dvh flex-col pt-[env(safe-area-inset-top)] pb-6' },
  template: `<crest-flow-header />
    <main id="main" class="flex flex-1 flex-col gap-6"><router-outlet /></main>`,
})
export class FlowShellComponent {}
