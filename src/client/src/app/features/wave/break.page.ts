import {
  ChangeDetectionStrategy,
  Component,
  effect,
  inject,
  input,
  untracked,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { ApiClient } from '../../core/api/api-client';
import { SafetyFooterComponent } from '../../layout/safety-footer/safety-footer.component';
import { BackLinkComponent } from '../../shared/ui/back-link/back-link.component';
import { BottomBarComponent } from '../../shared/ui/bottom-bar/bottom-bar.component';
import { ButtonComponent } from '../../shared/ui/button/button.component';
import { PageTitleComponent } from '../../shared/ui/page-title/page-title.component';
import { PAGE } from '../../shared/page';
import { RememberWhyComponent } from './remember-why.component';
import { WaveStore } from './wave.store';

/** Step 4: one break, its own principles, and "Done". */
@Component({
  selector: 'crest-break-page',
  imports: [
    BackLinkComponent,
    BottomBarComponent,
    ButtonComponent,
    PageTitleComponent,
    RememberWhyComponent,
    RouterLink,
    SafetyFooterComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: PAGE },
  template: `@if (detail.value(); as d) {
    <crest-back-link [to]="['/s', store.sid, 'w']" label="Try another" />
    <crest-page-title>{{ d.chosen.name }}</crest-page-title>
    @if (d.chosen.description) {
      <p class="text-lg">{{ d.chosen.description }}</p>
    }
    @if (d.principles.length) {
      <section class="flex flex-col gap-3" aria-labelledby="keep-in-mind">
        <h2 id="keep-in-mind" class="text-xl">Keep in mind</h2>
        @for (p of d.principles; track p.id) {
          <div class="flex flex-col gap-1 rounded-2xl bg-sand p-4 text-on-sand">
            <p class="font-serif text-lg">{{ p.name }}</p>
            @if (p.description) {
              <p>{{ p.description }}</p>
            }
          </div>
        }
      </section>
    }
    <crest-safety-footer [sid]="store.sid" class="mt-auto" />
    <crest-bottom-bar>
      <a crest-button [routerLink]="['/s', store.sid, 'close']" [full]="true" icon="check">Done</a>
      @if (store.principles.value(); as principles) {
        @if (principles.length) {
          <crest-remember-why
            [principles]="principles"
            [full]="true"
            (seen)="store.log({ type: 'principle_viewed', principle_id: $event })"
          />
        }
      }
    </crest-bottom-bar>
  }`,
})
export class BreakPage {
  protected readonly store = inject(WaveStore);
  private readonly api = inject(ApiClient);

  /** The route param `:breakId` (bound by withComponentInputBinding). */
  readonly breakId = input.required<string>();
  protected readonly detail = rxResource({
    params: () => this.breakId(),
    stream: ({ params }) => this.api.break(params),
  });

  constructor() {
    // Seeing a break is logged once per visit; `once` makes reloads and back/forward harmless.
    effect(() => {
      const d = this.detail.value();
      if (d)
        untracked(
          () => void this.store.log({ type: 'break_viewed', break_id: d.chosen.id, once: true }),
        );
    });
  }
}
