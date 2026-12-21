import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { Observable } from 'rxjs';
import type {
  BreakDetail,
  BreakResult,
  BreakStart,
  Crest,
  DateRangeQuery,
  Greeting,
  Heatmap,
  History,
  HistoryQuery,
  Hourly,
  NewEvent,
  OpenSession,
  Outcomes,
  Principle,
  PrincipleScope,
  Profile,
  RandomPick,
  Rates,
  Session,
  ShapeExport,
  ShapeItem,
  ShapeKind,
  ShapeOverview,
  ShapePreview,
  SessionEvent,
  SessionStart,
  SessionUpdate,
  Slip,
  Summary,
  SwellDetail,
  SwellList,
  Bucket,
  Trend,
} from './models';

const V1 = '/api/v1';

type Query = Record<string, string | number | undefined>;

function params(q: Query): HttpParams {
  let p = new HttpParams();
  for (const [k, v] of Object.entries(q)) if (v !== undefined) p = p.set(k, String(v));
  return p;
}

/** The only place that talks HTTP. Typed 1:1 with /api/v1; no logic, no state. */
@Injectable({ providedIn: 'root' })
export class ApiClient {
  private readonly http = inject(HttpClient);

  private get<T>(path: string, q: Query = {}): Observable<T> {
    return this.http.get<T>(V1 + path, { params: params(q) });
  }

  // ---- config ----
  profile = () => this.get<Profile>('/profile');
  greeting = () => this.get<Greeting>('/greeting');
  swells = () => this.get<SwellList>('/swells');
  swell = (id: string) => this.get<SwellDetail>(`/swells/${id}`);
  randomBreak = (swellId: string) => this.get<RandomPick>(`/swells/${swellId}/random`);
  break = (id: string) => this.get<BreakDetail>(`/breaks/${id}`);
  principles = (scope?: PrincipleScope) => this.get<Principle[]>('/principles', { scope });

  // ---- sessions ----
  openSession = () => this.get<OpenSession>('/sessions/open');
  session = (id: string) => this.get<Session>(`/sessions/${id}`);
  history = (q: HistoryQuery = {}) => this.get<History>('/sessions', { ...q });

  startSession(body: SessionStart): Observable<Session> {
    return this.http.post<Session>(`${V1}/sessions`, body);
  }
  updateSession(id: string, body: SessionUpdate): Observable<Session> {
    return this.http.patch<Session>(`${V1}/sessions/${id}`, body);
  }
  /** 201 with the event, or 200 with `null` when `once` skipped a repeat. */
  addEvent(id: string, body: NewEvent): Observable<SessionEvent | null> {
    return this.http.post<SessionEvent | null>(`${V1}/sessions/${id}/events`, body);
  }
  /** Begin a break; a timed one says when it ends. */
  startBreak(id: string, breakId: string): Observable<BreakStart> {
    return this.http.post<BreakStart>(`${V1}/sessions/${id}/breaks/${breakId}/start`, {});
  }
  finishBreak(id: string, breakId: string, result: BreakResult): Observable<void> {
    return this.http.post<void>(`${V1}/sessions/${id}/breaks/${breakId}/finish`, { result });
  }
  /** Log a slip on the open craving session (`id`) or, with no id, on a new one. */
  slip(body: Slip, id?: string): Observable<Session> {
    return this.http.post<Session>(id ? `${V1}/sessions/${id}/slip` : `${V1}/slips`, body);
  }

  // ---- stats ----
  summary = (q: DateRangeQuery = {}) => this.get<Summary>('/stats/summary', { ...q });
  trend = (q: DateRangeQuery, bucket: Bucket) => this.get<Trend>('/stats/trend', { ...q, bucket });
  outcomes = (q: DateRangeQuery = {}) => this.get<Outcomes>('/stats/outcomes', { ...q });
  heatmap = (q: DateRangeQuery = {}) => this.get<Heatmap>('/stats/heatmap', { ...q });
  hourly = (q: DateRangeQuery = {}) => this.get<Hourly>('/stats/hourly', { ...q });
  crest = (q: DateRangeQuery, bucket: Bucket) => this.get<Crest>('/stats/crest', { ...q, bucket });
  swellRates = (q: DateRangeQuery = {}) => this.get<Rates>('/stats/swells', { ...q });
  breakRates = (q: DateRangeQuery = {}) => this.get<Rates>('/stats/breaks', { ...q });

  // ---- shape (the editor) ----
  shape = () => this.get<ShapeOverview>('/shape');
  shapeExport = () => this.get<ShapeExport>('/shape/export');
  shapePreview(kind: ShapeKind | 'crest', data: Record<string, unknown>): Observable<ShapePreview> {
    return this.http.post<ShapePreview>(`${V1}/shape/preview`, { kind, data });
  }
  shapeCreate(kind: ShapeKind, data: Record<string, unknown>): Observable<ShapeItem> {
    return this.http.post<ShapeItem>(`${V1}/shape/${kind}`, data);
  }
  shapeUpdate(kind: ShapeKind | 'crest', id: string, data: Record<string, unknown>) {
    return this.http.put<ShapeItem>(`${V1}/shape/${kind}/${id}`, data);
  }
  shapeDelete(kind: ShapeKind, id: string): Observable<void> {
    return this.http.delete<void>(`${V1}/shape/${kind}/${id}`);
  }
  shapeReorder(kind: ShapeKind, ids: string[]): Observable<void> {
    return this.http.post<void>(`${V1}/shape/${kind}/order`, { ids });
  }
}
