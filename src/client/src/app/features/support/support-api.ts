import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { Observable } from 'rxjs';
import type {
  Contact,
  ContactIn,
  ContactUpdate,
  Support,
  SupportUpdate,
} from '../../core/api/models';

const V1 = '/api/v1/support';

/** Support calls. Never cached, so the next wave sees every change. */
@Injectable({ providedIn: 'root' })
export class SupportApi {
  private readonly http = inject(HttpClient);

  get = (): Observable<Support> => this.http.get<Support>(V1);
  update = (body: SupportUpdate): Observable<Support> => this.http.patch<Support>(V1, body);
  add = (body: ContactIn): Observable<Contact> => this.http.post<Contact>(`${V1}/contacts`, body);
  change = (id: string, body: ContactUpdate): Observable<Contact> =>
    this.http.patch<Contact>(`${V1}/contacts/${id}`, body);
  remove = (id: string): Observable<void> => this.http.delete<void>(`${V1}/contacts/${id}`);
}
