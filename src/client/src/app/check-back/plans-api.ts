import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { tap, type Observable } from 'rxjs';
import type { Plan, PlanIn, Session } from '../core/api/models';

const V1 = '/api/v1/plans';

/**
 * Planned check-ins. Lives outside the shared `ApiClient`, in the lazy chunks that use it.
 * `changed` moves when a plan is set or cancelled, so the check-in card can re-arm its timer
 * without a page load.
 */
@Injectable({ providedIn: 'root' })
export class PlansApi {
  private readonly http = inject(HttpClient);
  private readonly version = signal(0);
  readonly changed = this.version.asReadonly();

  private readonly bump = () => this.version.update((n) => n + 1);

  next = (): Observable<Plan | null> => this.http.get<Plan | null>(`${V1}/next`);
  set = (body: PlanIn): Observable<Plan> =>
    this.http.put<Plan>(`${V1}/next`, body).pipe(tap(this.bump));
  cancel = (): Observable<void> => this.http.delete<void>(`${V1}/next`).pipe(tap(this.bump));
  seen = (id: string): Observable<void> => this.http.post<void>(`${V1}/${id}/seen`, {});
  calm = (id: string): Observable<void> => this.http.post<void>(`${V1}/${id}/calm`, {});
  start = (id: string): Observable<Session> => this.http.post<Session>(`${V1}/${id}/start`, {});
}
