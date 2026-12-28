// What the chat page does to the document by itself: it draws the answer that arrives, and only
// that, at most once a frame; keeps the thread at its end while the reader is there; and keeps the
// reader's place when older turns come in above. Everything else is drawn by a redraw.
import { btn, esc, listenTo, paint, redraw, S } from './kit.js';
import { isGoing } from './chat-state.js';
import { growing, md } from './markdown.js';
import { diagramsAt, diagramsOf } from './diagrams.js';
import { seen } from './onway.js';

// ---------------------------------------------------------------- an answer's text
const texts = new WeakMap();
/** An answer's text as HTML, in finished blocks (`past`) and the rest (`now`). While it arrives
 *  (`live`), a finished block is never parsed again; afterwards the whole text is parsed once, and again
 *  when a diagram in it has changed (`at`). */
export function textOf(answer, live) {
  let t = texts.get(answer);
  if (live) {
    // Another epoch is another text.
    if (!t?.read || t.epoch !== live.epoch) texts.set(answer, t = { epoch: live.epoch, read: growing() });
    return t.read(answer.text);
  }
  if (!t || t.read || t.text !== answer.text || t.files !== answer.files || (t.at !== null && t.at !== diagramsAt())) {
    let at = null;
    const block = diagramsOf();
    const diagram = code => { at = diagramsAt(); return block(code); };
    const past = answer.text ? [md(answer.text, { files: answer.files, diagram })] : [];
    texts.set(answer, t = { text: answer.text, files: answer.files, at, whole: { past, now: '' } });
  }
  return t.whole;
}

/** Which answer of a turn is on screen: the newest, or the one the user went back to. */
export const shownOf = (one, turn) => Math.min(S.chat.variants.get(`${one.id}:${turn.index}`) ?? Infinity, turn.answers.length - 1);

/** What a painted answer shows: its element, epoch and steps, to change only what differs. */
let painted = {};
let queued = false;
/** What draws the steps of the answer under way, above its text and under it; from thread.js. */
let steps = null;
export const drawSteps = parts => { steps = parts; };
/** Draws what stands beside the thread, the message box and the panel, and leaves the thread alone; from
 *  chat.js. With many steps the thread is most of the page. */
let sides = null;
export const drawSides = fn => { sides = fn; };
export const paintSides = () => sides?.();

/** A drawing that took longer than this many ms, such as a very long table's, is followed by a rest of
 *  `REST` times as long: there is time for the keys. */
const SLOW = 8;
const REST = 5;
let rest = 0;
/** Draws the new part of the chat's answer in the next frame, or after the rest. The end of an answer
 *  doesn't come this way: it is drawn at once. */
export function paintAnswer() {
  if (queued) return;
  queued = true;
  const soon = () => requestAnimationFrame(() => {
    queued = false;
    const began = performance.now();
    // What can't be drawn here says so in the thread.
    try { draw(); } catch { redraw(); }
    const cost = performance.now() - began;
    rest = cost > SLOW ? cost * REST : 0;
  });
  if (rest) setTimeout(soon, rest); else soon();
}
function draw() {
  const one = S.chat?.one;
  const turn = one?.turns.at(-1);
  const answer = turn?.answers.at(-1);
  if (!one?.live || !answer) return;
  const el = document.getElementById(`cm-a-${turn.index}`);
  const [past, now] = el?.querySelectorAll('.answer .md') ?? [];
  if (!now) return;
  const { epoch, steps: known } = one.live;
  const at = `#cm-a-${turn.index}`;
  const isOther = painted.el !== el || painted.known !== known;
  if (isOther) paint(`${at} .asks`, steps.asks(one, turn));
  // Another variant of the turn is looked at: the answer itself goes on out of sight.
  if (shownOf(one, turn) !== turn.answers.length - 1) { painted = { el, known }; stay(); return; }
  if (isOther || !answer.text !== painted.silent) paint(`${at} .did`, steps.did(one, turn));
  const text = textOf(answer, one.live);
  const there = painted.el === el && painted.epoch === epoch && past.childElementCount <= text.past.length;
  if (there) past.insertAdjacentHTML('beforeend', text.past.slice(past.childElementCount).join('')); else paint(`${at} .answer .md`, text.past.join(''));
  paint(`${at} .answer .now`, text.now);
  painted = { el, epoch, known, silent: !answer.text };
  stay();
}

// ---------------------------------------------------------------- where the reader is
const NEAR = 60;
/** Whether the thread keeps to its end, after it moved from `was` to `is` (`{top, height, view}`):
 *  yes near the end, no once the reader goes up, else as before. */
export function keepsToEnd(was, is, stick) {
  const gap = is.height - is.view - is.top;
  // Less height moves the reader up too; that is not their doing.
  if (is.top < was.top && is.height >= was.height) return gap <= 2;
  return gap < NEAR || stick;
}
let stick = true;
let last = { top: 0, height: 0, view: 0 };
/** What the reader's place is found by after the next drawing: `{top, height}` from before older turns
 *  come in above, or `{first, at, text, n, from}`: the first thing in sight and where it was; in an
 *  answer's text also that, the number of the block it is in, and where that began; at the steps the text
 *  under them, if it is in sight, and where it began. */
let held = null;
const thread = () => document.querySelector('.cmx .msgs');
const measure = el => ({ top: el.scrollTop, height: el.scrollHeight, view: el.clientHeight });

/** From the next drawing on the thread is at its end: a chat was opened, a message was sent. */
export function toEnd() { stick = true; held = null; }
/** Something in the thread is about to be opened or folded: it stays where the reader looks at it.
 *  Scrolled to its end, the thread keeps to it again. */
export function letGo() { stick = false; }
/** Turns come in above: what the reader looks at stays where it is. */
function holdPlace() { const el = thread(); held = el ? measure(el) : null; }
/** Older turns come in above, already drawn: the ones that are here stay the elements they are. */
export function putAbove(html) {
  holdPlace();
  document.querySelector('.cmx .turns')?.insertAdjacentHTML('afterbegin', html);
}
const topOf = el => el.getBoundingClientRect().top;
/** The blocks of an answer's text, the finished ones and the ones still being written. */
const blocksOf = text => [...text?.children ?? []].flatMap(md => [...md.children]);
/** The messages are about to get another width: what the reader sees first stays where it is. */
export function holdSight() {
  const el = thread();
  if (!el || stick) return;
  const top = topOf(el);
  let first = null;
  // From the message down to its paragraph: a long one grows or shrinks above the reader, too.
  for (let list = el.querySelectorAll('.msg'); list.length; list = first.children) {
    const next = [...list].find(x => x.getBoundingClientRect().bottom > top);
    if (!next) break;
    first = next;
  }
  if (!first) return;
  let text = first.closest('.answer') ?? first.closest('.did')?.parentNode.querySelector('.answer');
  if (text && topOf(text) >= top + el.clientHeight) text = null;
  const n = blocksOf(text).findIndex(b => b.contains(first));
  held = { first, at: topOf(first) - top, text, n, from: text ? topOf(blocksOf(text)[n] ?? text) - top : 0 };
}
/** A block of an answer is about to become higher or lower: the first one that begins in sight stays where it is. */
export function holdBlock() {
  const el = thread();
  if (!el || stick) return;
  const top = topOf(el);
  const first = [...el.querySelectorAll('.answer .md')].flatMap(md => [...md.children]).find(b => topOf(b) >= top);
  if (first && topOf(first) < top + el.clientHeight) held = { first, at: topOf(first) - top }; else holdSight();
}
const isDrawn = el => !!el?.isConnected && !el.closest('[hidden]');
/** After something was drawn: at the end, or where the reader was. */
export function stay() {
  const el = thread();
  if (!el) return;
  // What was at the top of the view may be gone: a step that folded; code that has become a picture; or a block that was still being
  // written, which is drawn anew among the finished ones when the answer ends.
  const next = held?.text?.isConnected && (held.n < 0 ? held.text : blocksOf(held.text)[held.n]);
  if (isDrawn(held?.first)) el.scrollTop += topOf(held.first) - topOf(el) - held.at;
  else if (next) el.scrollTop += topOf(next) - topOf(el) - held.from;
  else if (held?.height) el.scrollTop = held.top + el.scrollHeight - held.height;
  else if (!held && stick) el.scrollTop = el.scrollHeight;
  held = null;
  last = measure(el);
  lookBelow();
}
/** The way to the end of an answer that is being written, for a reader who went up. */
export const newestHtml = () => (S.chat.below && isGoing(seen()) ? btn('Newest', 'newest', { ic: 'chevron-down', cls: 'sm' }) : '');
function lookBelow() {
  const below = !stick && last.height - last.view - last.top > NEAR;
  if (below === S.chat.below) return;
  S.chat.below = below;
  paint('.cmx .newest-slot', newestHtml());
}
/** Listens to the thread's scrolling; called once, when the plugin starts. */
export function startLive() {
  toEnd();
  painted = {};
  queued = false;
  rest = 0;
  // A scroll inside the page is heard on its way down only.
  listenTo('scroll', event => {
    if (!event.target?.classList?.contains('msgs')) return;
    const now = measure(event.target);
    stick = keepsToEnd(last, now, stick);
    last = now;
    lookBelow();
  }, true);
}

/** Tells a screen reader, once, that something has happened. */
export function announce(words) {
  // The same words again are only heard when the text differs.
  S.chat.said = S.chat.said === words ? `${words}\u00a0` : words;
  paint('.cmx .said', esc(S.chat.said));
}
