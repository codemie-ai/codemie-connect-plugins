// What a test does with the CodeMie plugin's keyboard and mouse, and where the focus is after it.
import { redraw } from '../../plugins/codemie/ui/kit.js';
import { open as openChat } from './chat-page.mjs';
import { fakeCodemie } from './fake-codemie.mjs';
import { openFrame, settle } from './fake-frame.mjs';

export const start = async (t, opts) => { const codemie = fakeCodemie(t, opts); return { codemie, frame: await openFrame(t, { codemie }) }; };
/** What has the focus: its words, or its field's name. */
export const at = frame => { const el = frame.doc.activeElement; return el === frame.doc.body ? 'nothing' : el.dataset.input ?? el.textContent.trim(); };
/** A button pressed with the keyboard. */
export const press = async (frame, act, data = {}) => { const el = frame.find(act, data); el.focus(); el.click(); await settle(); };
/** Return on what has the focus. */
export const enter = async frame => { const { defaultPrevented } = await frame.key('Enter'); if (!defaultPrevented) frame.doc.activeElement.click(); await settle(); };
/** A click on empty space. */
export const away = frame => { frame.doc.focused = null; frame.doc.fire('mousedown', frame.main); frame.doc.fire('click', frame.main); };
/** A mouse click as Safari does it: the button doesn't get the focus. */
export const point = async (frame, act, data = {}) => { const el = frame.find(act, data); frame.doc.focused = null; frame.doc.fire('mousedown', el); frame.doc.fire('click', el); await settle(); };
export const again = async () => { redraw(); await settle(); };
/** The page of assistants with `n` of them; CodeMie gives 24 at a time. */
export async function cards(t, n) {
  const { codemie, frame } = await start(t);
  codemie.data.assistants = Array.from({ length: n }, (_, i) => ({ ...codemie.data.assistants[1], id: `as-${i}`, name: `Helper ${i}` }));
  await frame.show('assistants');
  return { codemie, frame };
}
/** The chat page with `n` chats, 50 at a time; `day(i)`: when each was used. */
export const chats = (t, n, day = () => null) => openChat(t, 'ch-1', { before: f => { const [one] = f.data.chats; f.data.chats = Array.from({ length: n }, (_, i) => ({ ...one, id: `ch-${i}`, name: `Chat ${i}`, folder: null, pinned: false, ...(day(i) ? { updated: day(i) } : {}) })); } });
