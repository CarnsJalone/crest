import { createComponent } from '@angular/core';
import type { ApplicationRef, EnvironmentInjector } from '@angular/core';
import { CheckBackHostComponent } from './check-back-host.component';

/** Put the check-back prompt on the page, outside the router outlet so it follows every route. */
export function mountCheckBack(app: ApplicationRef, injector: EnvironmentInjector): void {
  const ref = createComponent(CheckBackHostComponent, { environmentInjector: injector });
  app.attachView(ref.hostView);
  document.body.appendChild(ref.location.nativeElement);
}
