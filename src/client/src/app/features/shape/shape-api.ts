import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { Observable } from 'rxjs';
import type {
  ShapeExport,
  ShapeItem,
  ShapeKind,
  ShapeOverview,
  ShapePreview,
} from '../../core/api/models';

const V1 = '/api/v1';

/** The editor's calls. Kept out of the shared `ApiClient` so they ship with Settings only. */
@Injectable({ providedIn: 'root' })
export class ShapeApi {
  private readonly http = inject(HttpClient);

  shape = (): Observable<ShapeOverview> => this.http.get<ShapeOverview>(`${V1}/shape`);
  /** `app` = only what was made in the app; the default is everything. */
  shapeExport = (scope: 'all' | 'app' = 'all'): Observable<ShapeExport> =>
    this.http.get<ShapeExport>(`${V1}/shape/export`, {
      params: scope === 'app' ? { scope } : {},
    });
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
  /** Join two items (`swell:<id>` takes `break:<id>`, `break:<id>` takes `principle:<id>`). */
  shapeLink(from: string, to: string): Observable<ShapeItem> {
    return this.http.post<ShapeItem>(`${V1}/shape/links`, { from, to });
  }
  shapeUnlink(from: string, to: string): Observable<void> {
    return this.http.delete<void>(`${V1}/shape/links`, { params: { from, to } });
  }
  shapeReorder(kind: ShapeKind, ids: string[]): Observable<void> {
    return this.http.post<void>(`${V1}/shape/${kind}/order`, { ids });
  }
}
