import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { Observable } from 'rxjs';
import type { Integration, IntegrationKind, IntegrationTest } from '../../core/api/models';

const V1 = '/api/v1/integrations';

/** Settings › Integrations calls. Kept out of `ApiClient` so they ship with this page only. */
@Injectable({ providedIn: 'root' })
export class IntegrationsApi {
  private readonly http = inject(HttpClient);

  catalog = (): Observable<IntegrationKind[]> => this.http.get<IntegrationKind[]>(`${V1}/catalog`);
  list = (): Observable<Integration[]> => this.http.get<Integration[]>(V1);
  get = (id: string): Observable<Integration> => this.http.get<Integration>(`${V1}/${id}`);
  create(body: {
    kind: string;
    name: string;
    enabled: boolean;
    config: Record<string, unknown>;
  }): Observable<Integration> {
    return this.http.post<Integration>(V1, body);
  }
  update(
    id: string,
    body: { name?: string; enabled?: boolean; config?: Record<string, unknown> },
  ): Observable<Integration> {
    return this.http.patch<Integration>(`${V1}/${id}`, body);
  }
  remove = (id: string): Observable<void> => this.http.delete<void>(`${V1}/${id}`);
  test = (id: string): Observable<IntegrationTest> =>
    this.http.post<IntegrationTest>(`${V1}/${id}/test`, {});
}
