import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { Observable } from 'rxjs';
import type { Note, Notes, NoteUpdate, SessionNote, SessionNoteIn } from '../../core/api/models';

const V1 = '/api/v1';

/** Next-time note calls. Kept here, not in `ApiClient`, so they stay out of the first load. */
@Injectable({ providedIn: 'root' })
export class NotesApi {
  private readonly http = inject(HttpClient);

  all = (): Observable<Notes> => this.http.get<Notes>(`${V1}/notes`);
  forSwell = (swellId: string): Observable<Notes> =>
    this.http.get<Notes>(`${V1}/swells/${swellId}/notes`);
  update = (id: string, body: NoteUpdate): Observable<Note> =>
    this.http.patch<Note>(`${V1}/notes/${id}`, body);
  remove = (id: string): Observable<void> => this.http.delete<void>(`${V1}/notes/${id}`);
  forSession = (sid: string): Observable<SessionNote> =>
    this.http.get<SessionNote>(`${V1}/sessions/${sid}/note`);
  saveForSession = (sid: string, body: SessionNoteIn): Observable<SessionNote> =>
    this.http.put<SessionNote>(`${V1}/sessions/${sid}/note`, body);
}
