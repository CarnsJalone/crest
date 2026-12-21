import {
  ApplicationRef,
  ChangeDetectionStrategy,
  Component,
  EnvironmentInjector,
  inject,
} from '@angular/core';
import { RouterOutlet } from '@angular/router';

@Component({
  selector: 'crest-root',
  imports: [RouterOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<a
      href="#main"
      class="sr-only focus:not-sr-only focus:absolute focus:top-4 focus:left-4 focus:z-50 focus:rounded-lg focus:bg-surface focus:px-4 focus:py-2"
      >Skip to content</a
    ><router-outlet />`,
})
export class App {
  constructor() {
    // The check-back prompt is its own lazy chunk, loaded just after the first paint: the first
    // load has a size budget, and nothing here is needed to ride a wave.
    const app = inject(ApplicationRef);
    const injector = inject(EnvironmentInjector);
    setTimeout(
      () => void import('./check-back/mount').then((m) => m.mountCheckBack(app, injector)),
      1500,
    );
  }
}
