from fastapi import APIRouter, Response, status

from crest.api.v1.deps import Notes
from crest.schemas.notes.note_out import NoteOut
from crest.schemas.notes.note_update import NoteUpdate
from crest.schemas.notes.notes_out import NotesOut
from crest.schemas.notes.session_note_in import SessionNoteIn
from crest.schemas.notes.session_note_out import SessionNoteOut

router = APIRouter(tags=["notes"])  # members


@router.get("/notes", response_model=NotesOut)
def notes(svc: Notes) -> NotesOut:
    """Every next-time note of the signed-in person, newest first."""
    return svc.all()


@router.get("/swells/{swell_id}/notes", response_model=NotesOut)
def swell_notes(swell_id: str, svc: Notes) -> NotesOut:
    """The newest three notes not hidden, for this swell."""
    return svc.for_swell(swell_id)


@router.patch("/notes/{note_id}", response_model=NoteOut)
def change_note(note_id: str, data: NoteUpdate, svc: Notes) -> NoteOut:
    return svc.change(note_id, data)


@router.delete("/notes/{note_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_note(note_id: str, svc: Notes) -> Response:
    svc.remove(note_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/sessions/{session_id}/note", response_model=SessionNoteOut)
def session_note(session_id: str, svc: Notes) -> SessionNoteOut:
    return svc.for_session(session_id)


@router.put("/sessions/{session_id}/note", response_model=SessionNoteOut)
def save_session_note(session_id: str, data: SessionNoteIn, svc: Notes) -> SessionNoteOut:
    """Save, edit or (with blank text) delete the note of a wave that was ridden out."""
    return svc.put_for_session(session_id, data)
