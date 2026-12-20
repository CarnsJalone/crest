import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { ApiClient } from '../../core/api/api-client';
import { PageTitleComponent } from '../../shared/ui/page-title/page-title.component';
import { TypedTextComponent } from '../../shared/ui/typed-text/typed-text.component';

/** Placeholder home: proves the shell, API client and types end to end. Phase 3 builds it out. */
@Component({
  selector: 'crest-home',
  imports: [PageTitleComponent, TypedTextComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<crest-page-title>
    @if (greeting.value(); as g) {
      <crest-typed-text [text]="g.text" />
    } @else {
      <span class="invisible">&nbsp;</span>
    }
  </crest-page-title>`,
})
export class HomeComponent {
  private readonly api = inject(ApiClient);
  protected readonly greeting = rxResource({ stream: () => this.api.greeting() });
}
