import { Injectable, computed, inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { ApiClient } from '../../core/api/api-client';

/** What every Reports tab shares: whether there is anything to report on yet. */
@Injectable()
export class ReportsStore {
  private readonly api = inject(ApiClient);
  /**
   * What led the lists before "Suggest it first", by the break that was put first, so Undo still
   * knows after a change of tab. A reload forgets it.
   */
  readonly previousFirst = new Map<string, string | null>();

  private readonly summary = rxResource({ stream: () => this.api.summary() });

  /** No craving was ever logged. False until known, and if it cannot be found out. */
  readonly noWaves = computed(
    () => this.summary.hasValue() && this.summary.value().cravings_total === 0,
  );
}
