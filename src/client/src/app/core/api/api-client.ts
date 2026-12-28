import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { Observable } from 'rxjs';
import type {
  BreakDetail,
  DateRangeQuery,
  Greeting,
  History,
  HistoryQuery,
  NewEvent,
  OpenSession,
  Principle,
  PrincipleScope,
  Profile,
  RandomPick,
  Session,
  SessionEvent,
  SessionStart,
  SessionUpdate,
  Slip,
  Summary,
  SwellDetail,
  SwellList,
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
  /** "I'm about to capsize": a random break starts at once, on the open wave or a new one. */
  capsize(): Observable<Session> {
    return this.http.post<Session>(`${V1}/capsize`, {});
  }
  updateSession(id: string, body: SessionUpdate): Observable<Session> {
    return this.http.patch<Session>(`${V1}/sessions/${id}`, body);
  }
  /** 201 with the event, or 200 with `null` when `once` skipped a repeat. */
  addEvent(id: string, body: NewEvent): Observable<SessionEvent | null> {
    return this.http.post<SessionEvent | null>(`${V1}/sessions/${id}/events`, body);
  }
  /** Log a slip on the open craving session (`id`) or, with no id, on a new one. */
  slip(body: Slip, id?: string): Observable<Session> {
    return this.http.post<Session>(id ? `${V1}/sessions/${id}/slip` : `${V1}/slips`, body);
  }

  // ---- stats ----
  summary = (q: DateRangeQuery = {}) => this.get<Summary>('/stats/summary', { ...q });
}
