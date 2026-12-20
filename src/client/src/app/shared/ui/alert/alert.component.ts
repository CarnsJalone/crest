import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** A warm, never-shaming message for something that did not work. Announced to screen readers. */
@Component({
  selector: 'crest-alert',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block rounded-2xl bg-coral-soft p-4 text-on-coral-soft', role: 'alert' },
  template: `{{ message() }}`,
})
export class AlertComponent {
  readonly message = input.required<string>();
}
