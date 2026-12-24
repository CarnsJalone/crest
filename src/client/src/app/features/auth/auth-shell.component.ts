import { ChangeDetectionStrategy, Component } from '@angular/core';
import { AuthHorizonComponent } from './auth-horizon.component';

/**
 * The frame of the signed-out pages: from `lg` the water on the left and the form on the right,
 * under it the brand, the water, then the form.
 */
@Component({
  selector: 'crest-auth-shell',
  imports: [AuthHorizonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex min-h-dvh flex-col lg:grid lg:grid-cols-2' },
  template: `<div
      class="flex flex-col gap-6 px-4 pt-8 lg:relative lg:justify-center lg:bg-primary-soft lg:px-0 lg:pt-0"
    >
      <div class="mx-auto w-full max-w-100 lg:max-w-none lg:-translate-y-28 lg:px-24">
        <p class="font-serif text-4xl font-semibold lg:text-6xl">crest</p>
        <p class="hidden text-xl text-muted lg:mt-3 lg:block">Ride out the wave.</p>
      </div>
      <crest-auth-horizon
        class="mx-auto w-full max-w-100 lg:absolute lg:inset-x-0 lg:bottom-24 lg:h-66 lg:max-w-none"
      />
    </div>
    <main id="main" class="flex flex-col justify-center px-4 pt-6 pb-10">
      <div class="mx-auto flex w-full max-w-100 flex-col gap-6">
        <ng-content />
      </div>
    </main>`,
})
export class AuthShellComponent {}
