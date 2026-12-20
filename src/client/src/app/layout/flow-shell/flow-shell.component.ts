import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { SafetyFooterComponent } from '../safety-footer/safety-footer.component';

/** The craving flow: one centred column, no navigation (fewer exits, less distraction). */
@Component({
  selector: 'crest-flow-shell',
  imports: [RouterOutlet, SafetyFooterComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'shell flex min-h-dvh flex-col gap-6 pb-6' },
  template: `<main id="main" class="flex flex-1 flex-col gap-6"><router-outlet /></main>
    <crest-safety-footer />`,
})
export class FlowShellComponent {}
