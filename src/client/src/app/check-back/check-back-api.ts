import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { Observable } from 'rxjs';
import type { CheckBack } from '../core/api/models';

/** Check-back calls. Lives in the lazy check-back chunk, not the shared `ApiClient`. */
@Injectable({ providedIn: 'root' })
export class CheckBackApi {
  private readonly http = inject(HttpClient);

  pending = (): Observable<CheckBack[]> =>
    this.http.get<CheckBack[]>('/api/v1/check-backs/pending');
  seen = (id: string): Observable<CheckBack> =>
    this.http.post<CheckBack>(`/api/v1/check-backs/${id}/seen`, {});
  snooze = (id: string, minutes: 3 | 5 | 10): Observable<CheckBack> =>
    this.http.post<CheckBack>(`/api/v1/check-backs/${id}/snooze`, { minutes });
}
