import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { IconComponent } from '../icon/icon.component';

/** Warm placeholder for "nothing here yet". Projected content is an optional action. */
@Component({
  selector: 'crest-empty-state',
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class:
      'flex flex-col items-center gap-3 rounded-2xl border border-line bg-surface p-8 text-center',
  },
  template: `<crest-icon [name]="icon()" [size]="32" class="text-muted" />
    <p class="font-serif text-xl">{{ heading() }}</p>
    @if (detail()) {
      <p class="text-muted">{{ detail() }}</p>
    }
    <ng-content />`,
})
export class EmptyStateComponent {
  readonly heading = input('Nothing here yet.');
  readonly detail = input('Every wave you ride shows up here.');
  readonly icon = input('waves');
}
