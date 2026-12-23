// Diagrams: a ```mermaid block of a finished answer shows the picture that CodeMie draws of it, or its
// code. A picture is asked for once, when the block is on screen: CodeMie keeps a file of the user's for
// each. It is kept here by its code, and so is that a code can't be drawn. As with the icons, a rule of a
// style sheet holds the picture: the page's HTML, which is made anew at each redraw, stays small.
import { btn, call, esc, Fault, link, on, onDrawn, plainText, rules, S, sheet } from './kit.js';
import { isNotNow, load, onSight } from './pictures.js';

/** Connect takes no longer code. */
const LONGEST = 20_000;
/** So many pixels at the most, and so many characters of pictures together. */
const LARGEST = 64_000_000;
const KEPT = 40_000_000;
/** The highest a diagram stands in an answer; it opens larger. */
const HIGH = 420;
const PNG = /^data:image\/png;base64,[A-Za-z0-9+/=]+$/;
const WHY = { bad: 'CodeMie can’t draw this diagram.', server: 'CodeMie can’t draw this diagram.', limit: 'This diagram is too large to draw.' };

let css = null;
let changed = null;
/** Grows when a block has to be drawn anew: the HTML of a finished answer is kept (`textOf` in live.js). */
let version = 0;
export const diagramsAt = () => version;
/** `by`: by its code `{n, code, state, isCode, why, canRetry, data}`, `state`: new, asked, there or failed;
 *  `made`: how many there were; `shown`: whose the rules of the style sheet are, in their order. */
const diagrams = () => S.diagrams ??= (css.clear(), { by: new Map(), made: 0, shown: [] });
const at = n => [...diagrams().by.values()].find(d => d.n === Number(n));

/** The block of `code` in HTML. */
export function diagramHtml(code) {
  const all = diagrams();
  let d = all.by.get(code);
  if (!d) {
    d = { n: all.made += 1, code, state: 'new', isCode: false, why: '', canRetry: false, data: '' };
    if (code.length > LONGEST) Object.assign(d, { state: 'failed', why: WHY.limit });
    all.by.set(code, d);
  }
  const isPicture = d.state === 'there' && !d.isCode;
  const key = { key: d.n };
  return `<div class="code diagram" data-key="${d.n}"><div class="code-head"><span>${isPicture ? 'diagram' : 'mermaid'}</span>`
    + `<span class="code-acts"><span>${d.state === 'there' ? link(isPicture ? 'Show code' : 'Show diagram', 'diagram-turn', key) : ''}</span>${link('Copy', 'copy-code')}</span></div>`
    + `<pre${isPicture ? ' hidden' : ''}><code>${esc(plainText(code))}</code></pre>`
    + `${isPicture ? `<div class="plate"><button type="button" class="drawing" data-act="diagram-open" data-key="${d.n}" aria-label="Diagram: open it larger" title="Open larger"></button></div>` : ''}`
    + `${d.why ? `<p class="code-foot">${esc(d.why)}${d.canRetry ? ` ${link('Try again', 'diagram-again', key)}` : ''}</p>` : ''}</div>`;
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
    if (!(w * h > 0 && w * h <= LARGEST)) throw new Fault('limit');
    if (S.diagrams !== all) return;
    Object.assign(d, { state: 'there', data });
    show(d, w, h);
  } catch (fault) {
    if (S.diagrams !== all) return;
    if (isNotNow(fault)) { d.state = 'new'; throw fault; }
    Object.assign(d, { state: 'failed', why: WHY[fault.code] ?? 'The diagram couldn’t be drawn.', canRetry: !WHY[fault.code] });
  }
  draw();
}
function show(d, w, h) {
  const { shown } = diagrams();
  shown.push(d);
  css.add(`.cmx .drawing[data-key="${d.n}"]{width:min(100%,${Math.min(w, Math.round(HIGH * w / h))}px);aspect-ratio:${w}/${h};background-image:url("${d.data}")}`);
  // The oldest go, but none that is on the page: it would be asked for again at once.
  let size = shown.reduce((sum, x) => sum + x.data.length, 0);
  for (const x of [...shown]) {
    if (size <= KEPT) break;
    if (x === d || document.querySelector(`.diagram[data-key="${x.n}"]`)) continue;
    css.drop(shown.indexOf(x));
    shown.splice(shown.indexOf(x), 1);
    size -= x.data.length;
    Object.assign(x, { state: 'new', data: '' });
  }
}
/** The blocks have changed: the page is drawn, and the reader stays where they are. */
function draw() { version += 1; changed(); }

on('diagram-turn', el => { const d = at(el.dataset.key); d.isCode = !d.isCode; draw(); });
on('diagram-again', el => { Object.assign(at(el.dataset.key), { state: 'new', why: '', canRetry: false }); draw(); });
on('diagram-open', el => {
  const { data } = at(el.dataset.key);
  sheet('Diagram', `<div class="plate all" tabindex="0" role="group" aria-label="Diagram"><img src="${data}" alt="Diagram"></div>`, { foot: btn('Done', 'close-sheet', { cls: 'primary' }) });
});

/** Begins; once, at the start. `redrawn` draws the page anew. */
export function startDiagrams(redrawn) {
  css = rules();
  changed = redrawn;
  const look = onSight({ selector: '.diagram', key: el => Number(el.dataset.key), waits: n => S.account.state === 'in' && at(n)?.state === 'new', ask, most: 2 });
  onDrawn(() => { if (diagrams().made) look(); });
}
