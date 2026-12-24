// A message that failed on its way in a manner that leaves open whether CodeMie has it. Its words are back in
// the box, and `draft.doubt` tells this copy from what the user writes. send.js has the chat read again, or for
// a new one the list of chats: once a reading shows the message, its copy leaves the box by itself. Only a
// reading that has ended says what came of the search: `lookIn` in onway.js, and for new chats send.js.

/** CodeMie may have taken the message before one of these came. */
const OPEN = new Set(['slow', 'offline', 'server', 'unknown']);
export const leavesOpen = fault => OPEN.has(fault.code);

/** What is in a message box, with its lines as the field has them. */
export const boxOf = ({ text, files, to, edit }) => ({ text: text.replace(/\r\n?/g, '\n'), files, to, edit });
const isSameBox = (a, b) => a.text === b.text && a.edit === b.edit && a.to?.id === b.to?.id && a.files.length === b.files.length && a.files.every((f, i) => f === b.files[i]);

/** A doubt: `m`, the message (onway.js); `known`, the chats there were when a first message went, null when
 *  they weren't known: then none can be told to be its chat; `was`, the box without the copy, and `put`, the
 *  box with it; `look`: the message is being looked for (`running`), wasn't there (`done`), or that couldn't be
 *  found out (`failed`); `isJoined`: another unsent message is in the box too. */
export const doubt = more => ({ m: null, known: null, was: null, put: null, look: 'running', isJoined: false, ...more });
/** Nobody has touched the copy since it came back. */
export const isCopy = d => !!d.doubt && isSameBox(boxOf(d), d.doubt.put);
/** The copy waits until it is known whether CodeMie has it. Other words may go. */
export const isLooking = d => d.doubt?.look === 'running' && isCopy(d);
/** Nobody has seen yet that CodeMie doesn't have the copy: a reading may still take it away. */
export const mayLeave = d => isCopy(d) && d.doubt.look !== 'done';
/** Files come that were asked for when the doubt was `then`. A copy that came back since isn't what they are for: it
 *  can still leave them. Files for the copy itself are a change of it. */
export function takeFiles(d, files, then) {
  const of = d.doubt !== then && isCopy(d) ? d.doubt : null;
  d.files = [...d.files, ...files];
  if (of) Object.assign(of, { was: { ...of.was, files: [...of.was.files, ...files] }, put: boxOf(d) });
}
/** CodeMie has the message: its copy goes. False when the user has changed it: then it stays. */
export function settle(d) {
  const goes = isCopy(d);
  // Files may have come meanwhile for the message that stands behind a changed question.
  if (goes) Object.assign(d, d.doubt.was, d.edit && { files: d.edit.before.files }, { held: false });
  Object.assign(d, { doubt: null, trouble: null });
  return goes;
}
