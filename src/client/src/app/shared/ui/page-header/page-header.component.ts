import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IconComponent } from '../icon/icon.component';
import { PageTitleComponent } from '../page-title/page-title.component';

export interface BackTo {
  readonly to: string;
  readonly label: string;
}

/** A page's title and one sentence, with its actions; a back link where there are no tabs. */
@Component({
  selector: 'crest-page-header',
  imports: [RouterLink, IconComponent, PageTitleComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-3' },
  template: `@if (back(); as b) {
      <a
        [routerLink]="b.to"
        class="tap -ml-3 inline-flex w-fit items-center gap-1 rounded-xl px-3 text-muted"
        [class.lg:hidden]="inTabs()"
        ><crest-icon name="chevron-left" />{{ b.label }}</a
      >
    }
    <div class="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between lg:gap-12">
      <div class="flex min-w-0 flex-col gap-2 wrap-break-word">
        <crest-page-title>{{ heading() }}</crest-page-title>
        @if (sentence()) {
          <p class="text-muted">{{ sentence() }}</p>
        }
        <ng-content />
      </div>
      <div class="flex flex-wrap gap-3 empty:hidden">
        <ng-content select="[actions]" />
      </div>
    </div>`,
})
export class PageHeaderComponent {
  readonly heading = input.required<string>();
  readonly sentence = input('');
  readonly back = input<BackTo | null>(null);
  /** The page is one of the tabs, so from `lg` the tabs replace the back link. */
  readonly inTabs = input(false);
}
