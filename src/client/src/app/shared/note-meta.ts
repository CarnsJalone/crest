import type { Note } from '../core/api/models';

/** "Dec 22", with the year added when it is not this one. */
export function noteDate(iso: string, now = new Date()): string {
  const date = new Date(iso);
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    ...(date.getFullYear() !== now.getFullYear() && { year: 'numeric' }),
  });
}

/** The line under a note: when, and how it came to be written (or that it is hidden). */
export function noteMeta(note: Note): string {
  const how = note.source === 'slip' ? 'after a slip' : 'after riding it out';
  return `${noteDate(note.created_at)} · ${note.hidden ? 'hidden from waves' : how}`;
}
