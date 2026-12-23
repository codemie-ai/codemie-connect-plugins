// The field of the message box: it shows the draft of the chat on screen, is as high as its text, and
// takes the keyboard back when a button that had it is gone.
import { pageOpen } from './chat-state.js';
import { draftOf } from './unsent.js';

export const box = () => document.querySelector('.cmx .composer textarea');
const TALLEST = 220;
/** As high as its text, up to a height; a redraw takes the height away, so it is set again. */
export function fitBox() {
  const el = box();
  if (!el) return;
  el.style.height = 'auto';
  el.style.height = `${Math.min(TALLEST, el.scrollHeight)}px`;
}
/** Puts a text into the box, with the caret at `at` or at its end. */
export function setBox(text, at) {
  draftOf().text = text;
  showDraft(at);
}
/** The box shows the draft of the chat on screen. A redraw leaves the field that has the focus as
 *  it is, so after each one, and after every change that wasn't typed, this puts it right. */
export function showDraft(at) {
  const el = box();
  if (!el) return;
  const d = draftOf();
  // As the field itself has it: a line ends with \n there.
  d.text = d.text.replace(/\r\n?/g, '\n');
  if (el.value !== d.text) {
    // Where words came in front of what is being typed, the caret stays in those.
    const caret = at ?? d.text.length - (d.text.endsWith(el.value) ? el.value.length - el.selectionStart : 0);
    el.value = d.text;
    el.setSelectionRange(caret, caret);
  }
  fitBox();
}
export const focusBox = () => box()?.focus({ preventScroll: true });
/** The same after something else was done; who types somewhere, or has a sheet or menu open, stays there. */
export function offerBox() {
  if (pageOpen() && document.hasFocus() && !document.activeElement?.closest?.('input,textarea,select,.plug-sheet,.pop')) focusBox();
}
