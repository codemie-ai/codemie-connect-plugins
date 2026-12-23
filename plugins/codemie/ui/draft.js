// A new chat that something else starts: the Chat button of an assistant, a skill, ⌘K, a meeting.
// It is kept in `S.draft` for the chat page, which opens at once, while the user's click still
// counts for Connect; files that take longer come after.
import { ask, go, redraw, S } from './kit.js';

/**
 * Opens the chat page for a new chat.
 *   assistant   its id; without one the chat page chooses
 *   text        what to put in the message box, `send` to send it at once
 *   skills      `[{id, name}]` to turn on
 *   files       `[{name, type, data}]` for `files.paste` (`data` is base64), or a promise of them
 *
 * `S.draft` is then `{assistant, text, send, skills, files, reading, trouble}`: `reading` while the
 * files are on their way, `trouble` the words when they can't be had. The page redraws by itself
 * when they arrive; it sets `S.draft` to null once it took everything.
 */
export function newChat({ assistant = null, text = '', send = false, skills = [], files = [] } = {}) {
  const draft = { assistant, text, send, skills, files: Array.isArray(files) ? files : [], reading: !Array.isArray(files), trouble: '' };
  S.draft = draft;
  go(assistant ? `chat/new/${assistant}` : 'chat/new');
  if (!draft.reading) return;
  files.then(list => { draft.files = list; }, () => { draft.trouble = 'Connect couldn’t read the notes of this meeting.'; })
    .finally(() => { draft.reading = false; redraw(); });
}

/** Bytes as base64, a piece at a time: a call takes only so many arguments. */
export function base64(bytes) {
  let text = '';
  for (let i = 0; i < bytes.length; i += 32_768) text += String.fromCharCode(...bytes.subarray(i, i + 32_768));
  return btoa(text);
}
/** A meeting's notes as a file for a message, read by the host half. */
export async function notesOf(meeting) {
  const { title, text } = await ask('notes', { folder: meeting.name });
  const name = String(title || meeting.title || 'Meeting').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-').slice(0, 100).trim();
  return [{ name: `${name || 'Meeting'}.md`, type: 'text/markdown', data: base64(new TextEncoder().encode(text)) }];
}
