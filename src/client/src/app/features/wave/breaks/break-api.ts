import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { Observable } from 'rxjs';
import type { BreakResult, BreakStart } from '../../../core/api/models';

/** The break calls. Kept out of the shared `ApiClient` so they ship with the wave pages only. */
@Injectable({ providedIn: 'root' })
export class BreakApi {
  private readonly http = inject(HttpClient);

  /** Begin a break; a timed one says when it ends. */
  start(sid: string, breakId: string): Observable<BreakStart> {
    return this.http.post<BreakStart>(`/api/v1/sessions/${sid}/breaks/${breakId}/start`, {});
  }

  finish(sid: string, breakId: string, result: BreakResult): Observable<void> {
    return this.http.post<void>(`/api/v1/sessions/${sid}/breaks/${breakId}/finish`, { result });
  }
}
