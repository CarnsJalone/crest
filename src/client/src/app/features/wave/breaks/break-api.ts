import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { Observable } from 'rxjs';
import type { BreakRun, Session, StillRiding } from '../../../core/api/models';
import type { ExtendMinutes } from '../../../shared/ui/extend-chips/extend-chips.component';

const V1 = '/api/v1';

/** The break calls. Kept out of the shared `ApiClient` so they ship with the wave pages only. */
@Injectable({ providedIn: 'root' })
export class BreakApi {
  private readonly http = inject(HttpClient);

  /** Start a break: it locks the wave and starts its timer. */
  start(sid: string, breakId: string): Observable<BreakRun> {
    return this.http.post<BreakRun>(`${V1}/sessions/${sid}/breaks/${breakId}/start`, {});
  }

  extend(sid: string, minutes: ExtendMinutes): Observable<BreakRun> {
    return this.http.post<BreakRun>(`${V1}/sessions/${sid}/breaks/active/extend`, { minutes });
  }

  /** The Done button. */
  finish(sid: string): Observable<void> {
    return this.http.post<void>(`${V1}/sessions/${sid}/breaks/active/finish`, { result: 'done' });
  }

  /** "Another random break" on this wave. */
  capsize(sid: string): Observable<Session> {
    return this.http.post<Session>(`${V1}/sessions/${sid}/capsize`, {});
  }

  /** "Try a different one": swap the running capsize break. */
  swap(sid: string): Observable<BreakRun> {
    return this.http.post<BreakRun>(`${V1}/sessions/${sid}/breaks/active/swap`, {});
  }

  /**
   * "I'm still riding": the wave stays open; the ratings belong to the break just finished. Send
   * only what has a value.
   */
  stillRiding(sid: string, body: StillRiding): Observable<Session> {
    return this.http.post<Session>(`${V1}/sessions/${sid}/still-riding`, body);
  }

  /** The app showed the break-timer check-back, so nothing else needs to send it. */
  seen(checkBackId: string): Observable<unknown> {
    return this.http.post(`${V1}/check-backs/${checkBackId}/seen`, {});
  }
}
