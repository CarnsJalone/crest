import { Injectable, computed, inject } from '@angular/core';
import { rxResource, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import type { Observable } from 'rxjs';
import type { Bucket, DateRangeQuery } from '../../core/api/models';
import { CLOCK } from '../../core/tokens';
import { bucketFor, parseRange, rangeQuery, type RangeKey } from './range';

/**
 * The selected range for every report tab. It lives in `?range=`, so a tab or reload keeps it and
 * a link can be shared. Tabs ask for data with `load()`, which re-fetches whenever the range changes.
 */
@Injectable()
export class ReportsStore {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly clock = inject(CLOCK);
  private readonly params = toSignal(this.route.queryParamMap, { requireSync: true });

  readonly range = computed<RangeKey>(() => parseRange(this.params().get('range')));
  readonly query = computed<DateRangeQuery>(() => rangeQuery(this.range(), this.clock()));
  readonly bucket = computed<Bucket>(() => bucketFor(this.range()));

  setRange(key: RangeKey): Promise<boolean> {
    return this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { range: key },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  /** A resource that follows the range. Call it in a field initializer (needs an injection context). */
  load<T>(fetch: (query: DateRangeQuery, bucket: Bucket) => Observable<T>) {
    return rxResource({
      params: () => ({ query: this.query(), bucket: this.bucket() }),
      stream: ({ params }) => fetch(params.query, params.bucket),
    });
  }
}
