import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { IconComponent } from '../icon/icon.component';
import { SwitchComponent } from '../switch/switch.component';

/** A connected service: tile, name, detail, problem, its switch, then up to two row buttons. */
@Component({
  selector: 'crest-service-row',
  imports: [IconComponent, SwitchComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `<div class="flex flex-col gap-3 p-4 @xl:flex-row @xl:items-center @xl:gap-5 @xl:px-6">
    <div class="flex min-w-0 flex-1 items-center gap-3 @xl:gap-5">
      <span
        class="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-on-primary-soft"
      >
        <crest-icon [name]="icon()" />
      </span>
      <div class="flex min-w-0 flex-col gap-0.5 wrap-break-word">
        <span class="font-semibold">{{ name() }}</span>
        @if (detail()) {
          <span class="text-sm text-muted">{{ detail() }}</span>
        }
        @if (message(); as m) {
          <span
            class="text-sm"
            [class]="m.ok ? 'text-muted' : 'text-on-coral-soft'"
            role="status"
            >{{ m.text }}</span
          >
        } @else if (problem()) {
          <span class="text-sm text-on-coral-soft">{{ problem() }}</span>
        }
      </div>
    </div>
    @if (switchLabel()) {
      <div class="flex items-center justify-between gap-3">
        <span class="text-sm" aria-hidden="true">{{ switchLabel() }}</span>
        <crest-switch
          bare
          [label]="switchLabel() + ': ' + name()"
          [checked]="checked()"
          [disabled]="busy()"
          (asked)="toggled.emit($event)"
        />
      </div>
    }
    <div class="flex flex-wrap items-center gap-2 empty:hidden">
      <ng-content />
    </div>
  </div>`,
})
export class ServiceRowComponent {
  readonly name = input.required<string>();
  readonly icon = input.required<string>();
  readonly detail = input('');
  readonly problem = input('');
  /** The answer to a check just made; announced, and shown instead of the old problem. */
  readonly message = input<{ text: string; ok: boolean } | null>(null);
  /** Empty shows no switch. */
  readonly switchLabel = input('');
  readonly checked = input(false);
  readonly busy = input(false);
  readonly toggled = output<boolean>();
}
