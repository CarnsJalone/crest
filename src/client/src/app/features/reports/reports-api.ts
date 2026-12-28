import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { Observable } from 'rxjs';
import type {
  Helps,
  Patterns,
  ReportDays,
  ReportOverview,
  ReportSettings,
  ReportSettingsUpdate,
} from '../../core/api/models';

const V1 = '/api/v1/reports';

/** The Reports calls. Lives in the lazy report chunks, not the shared `ApiClient`. */
@Injectable({ providedIn: 'root' })
export class ReportsApi {
  private readonly http = inject(HttpClient);

  overview = (): Observable<ReportOverview> => this.http.get<ReportOverview>(`${V1}/overview`);
  days = (): Observable<ReportDays> => this.http.get<ReportDays>(`${V1}/days`);
  helps = (): Observable<Helps> => this.http.get<Helps>(`${V1}/helps`);
  patterns = (): Observable<Patterns> => this.http.get<Patterns>(`${V1}/patterns`);
  settings = (): Observable<ReportSettings> => this.http.get<ReportSettings>(`${V1}/settings`);
  updateSettings = (body: ReportSettingsUpdate): Observable<ReportSettings> =>
    this.http.patch<ReportSettings>(`${V1}/settings`, body);
}
