// Diagrams: a ```mermaid block of a finished answer shows the picture that CodeMie draws of it, or its
// code. A picture is asked for once, when the block is on screen: CodeMie keeps a file of the user's for
// each. It is kept here by its code, and so is that a code can't be drawn. As with the icons, a rule of a
// style sheet holds the picture: the page's HTML, which is made anew at each redraw, stays small.
import { btn, call, esc, Fault, handOn, link, on, onDrawn, plainText, rules, S, sheet } from './kit.js';
import { isNotNow, isTooLarge, load, onSight } from './pictures.js';

/** Connect takes no longer code. */
const LONGEST = 20_000;
/** So many characters of pictures are kept together, and so many diagrams of one answer are asked for by themselves. */
const KEPT = 40_000_000;
const MOST = 30;
/** The highest a diagram stands in an answer; it opens larger. */
const HIGH = 420;
const PNG = /^data:image\/png;base64,[A-Za-z0-9+/=]+$/;
const WHY = { bad: 'CodeMie can’t draw this diagram.', server: 'CodeMie can’t draw this diagram.', limit: 'This diagram is too large to draw.' };

/** A code that looks as if it could hold an address. CodeMie draws in a browser, or has a service on the web do it,
 *  and either may load what stands there: so that is asked for with a click only. This is a hurdle and can't be
 *  certain, as it has to guess how Mermaid reads a text: what protects is a server that draws without a way to the
 *  internet. What is only like it is taken out first: the
 *  colour that ends a line of a style, a line break, and a class's <<interface>>. */
const COLOUR = /^([ \t]*(?:style|classDef|linkStyle)\b[^\n;]*)#[0-9a-f]{3,8};?[ \t]*$/gim;
const HARMLESS = /<\/?br\s*\/?>|<<[\w ]+>>/gi;
const ADDRESS = /\/\/|https?:|\\(?!n)|\/\\|@\{|url\s*\(|%%\s*\{|^[^\S\n\r\u2028\u2029]*---|&#|[#&]\w+;|<[a-z/!?]|ﬂ°|¶ß|&(?:quot|lt|gt|amp)/im;
/** The same without what Mermaid or the browser may take out of an address, and the words that load something. */
const APART = /\\n|[\s;\p{C}\p{Default_Ignorable_Code_Point}]/gu;
const LOADS = /\/\/|https?:|"icon"|image-set|url\(|src\(|@import/i;
/** CSS can load something in more ways than can be listed. So a line with CSS in it has nothing but what a plain
 *  style needs: words, numbers, and colours. In a sequence diagram, JSON says what an icon or a link is. */
const CSS = /classDef|linkStyle|todayMarker|\bstyle\s+\S+\s/i;
const COLOURS = /\b(?:rgb|hsl)a?\([\w\s.,%/+-]*\)/gi;
const PLAIN = /^[\p{L}\p{M}\p{N}\s_.,:;#%!*+-]*$/u;
function isOdd(line) {
  const from = line.search(CSS);
  const style = from >= 0 && line.includes(':', from) ? line.slice(from) : '';
  return !PLAIN.test(style.replace(COLOURS, ' ')) || (/\b(?:properties|links)\s/i.test(line) && /:\s*\{/.test(line));
}
/** Behind a space Mermaid reads such a line on in the next one. */
const GOES_ON = /\b(classDef|linkStyle|todayMarker|style|properties|links)\s+(\S*)\s*/gi;
function looksLoading(code) {
  const text = code.replace(COLOUR, '$1 ').replace(HARMLESS, ' ');
  return ADDRESS.test(text) || LOADS.test(text.replace(APART, '')) || code.split('\n').some(isOdd);
}
const mayLoad = code => looksLoading(code) || looksLoading(code.replace(GOES_ON, '$1 $2 '));

let css = null;
let changed = null;
let look = null;
/** Grows when a block has to be drawn anew: the HTML of a finished answer is kept (`textOf` in live.js). */
let version = 0;
export const diagramsAt = () => version;
/** `by`: by its code `{n, code, state, isCode, why, way, isRefused, data}`, and in `all` by its number `n`. `state`:
 *  off (a click asks for it), new, asked, there or failed; `why` it isn't a picture, and `way`, the link that asks
 *  again. `shown`: whose the rules of the style sheet are, in their order. */
const diagrams = () => S.diagrams ??= (css.clear(), { by: new Map(), all: new Map(), shown: [] });
const at = n => diagrams().all.get(Number(n));

/** What makes the blocks of one answer: `(code)` gives its HTML. */
export function diagramsOf() {
  const codes = new Set();
  return code => diagramHtml(code, codes.add(code).size > MOST);
}
function diagramHtml(code, isMany) {
  const { by, all } = diagrams();
  let d = by.get(code);
  if (!d) {
    d = { n: all.size + 1, code, state: 'new', isCode: false, why: '', way: '', isRefused: false, data: '' };
    if (code.length > LONGEST) Object.assign(d, { state: 'failed', why: WHY.limit });
    else if (mayLoad(code)) Object.assign(d, { state: 'off', why: 'Drawing it may load something from the web.', way: 'Draw it' });
    else if (isMany) Object.assign(d, { state: 'off', why: `This answer has more than ${MOST} diagrams.`, way: 'Draw it' });
    by.set(code, d);
    all.set(d.n, d);
  }
  const isPicture = d.state === 'there' && !d.isCode;
  const key = { key: d.n };
  return `<div class="code diagram" data-key="${d.n}"><div class="code-head"><span>${isPicture ? 'diagram' : 'mermaid'}</span>`
    + `<span class="code-acts"><span>${d.state === 'there' ? link(isPicture ? 'Show code' : 'Show diagram', 'diagram-turn', key) : ''}</span>${link('Copy', 'copy-code')}</span></div>`
    + `<pre${isPicture ? ' hidden' : ''}><code>${esc(plainText(code))}</code></pre>`
    + `${isPicture ? `<div class="plate"><button type="button" class="drawing" data-act="diagram-open" data-key="${d.n}" aria-label="Diagram: open it larger" title="Open larger"></button></div>` : ''}`
    + `${d.why ? `<p class="code-foot">${esc(d.why)}${d.way && ` ${link(d.way, 'diagram-again', key)}`}</p>` : ''}</div>`;
}

async function ask(n) {
  const all = diagrams();
  const d = at(n);
  d.state = 'asked';
  try {
    const { data } = await call('files.diagram', { code: d.code }) ?? {};
    if (!PNG.test(data)) throw new Fault('server');
    const img = await load(data).catch(() => { throw new Fault('server'); });
    const [w, h] = [img.naturalWidth, img.naturalHeight];
    if (isTooLarge(w, h)) throw new Fault('limit');
    if (S.diagrams !== all) return;
    Object.assign(d, { state: 'there', data });
    show(d, w, h);
  } catch (fault) {
    if (S.diagrams !== all) return;
    // Connect's word for “not on screen” is also CodeMie's for “not allowed”: a second time it is that.
    const isNo = fault.code === 'permission';
    if (isNotNow(fault) && !(isNo && d.isRefused)) { d.state = 'new'; d.isRefused ||= isNo; throw fault; }
    Object.assign(d, { state: 'failed', why: WHY[fault.code] ?? 'The diagram couldn’t be drawn.', way: WHY[fault.code] ? '' : 'Try again' });
  }
  draw();
}
function show(d, w, h) {
  const { shown } = diagrams();
  shown.push(d);
  css.add(`.cmx .drawing[data-key="${d.n}"]{width:min(100%,${Math.min(w, Math.round(HIGH * w / h))}px);aspect-ratio:${w}/${h};background-image:url("${d.data}")}`);
  // The oldest go, but none that is in sight: it would be asked for again at once.
  let size = shown.reduce((sum, x) => sum + x.data.length, 0);
  for (const x of [...shown]) {
    if (size <= KEPT) break;
    if (x === d || look.sees(x.n)) continue;
    css.drop(shown.indexOf(x));
    shown.splice(shown.indexOf(x), 1);
    size -= x.data.length;
    Object.assign(x, { state: 'new', data: '' });
  }
}
/** The blocks have changed: the page is drawn, and the reader stays where they are. */
function draw() { version += 1; changed(); }

on('diagram-turn', el => { const d = at(el.dataset.key); d.isCode = !d.isCode; draw(); });
on('diagram-again', el => {
  // The link goes with its click.
  const block = el.closest('.diagram');
  handOn(el, () => block.querySelector('[data-act=copy-code]'));
  Object.assign(at(el.dataset.key), { state: 'new', why: '', way: '' });
  draw();
});
on('diagram-open', el => {
  const { data } = at(el.dataset.key);
  sheet('Diagram', `<div class="plate all" tabindex="0" role="group" aria-label="Diagram"><img src="${data}" alt="Diagram"></div>`, { foot: btn('Done', 'close-sheet', { cls: 'primary' }) });
});

/** Begins; once, at the start. `redrawn` draws the page anew. */
export function startDiagrams(redrawn) {
  css = rules();
  changed = redrawn;
  look = onSight({ selector: '.diagram', key: el => Number(el.dataset.key), waits: n => S.account.state === 'in' && at(n)?.state === 'new', ask, most: 2 });
  onDrawn(() => { if (diagrams().all.size) look(); });
}
