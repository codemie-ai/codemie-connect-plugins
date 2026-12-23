// The tables and ranked lists of Analytics. CodeMie gives rows in one order and a page at a time,
// so sorting and searching happen here over what is loaded, and the foot says how much that is.
// Where the server can search or sort by itself (AI Attribution), the page asks it instead.
import { atEnd, btn, data, esc, on, redraw, S, search } from './kit.js';
import { dash, show } from './figures.js';
import { bars } from './charts.js';
import { update } from './reports.js';

const MORE = 25;
const TYPED = 300;
/** What the user did with the list `id`: sorted by, searched for, how far it is open. */
export function listState(id) {
  const all = S.analytics.lists;
  if (!all.has(id)) all.set(id, { by: null, down: true, q: '', asked: '', shown: 0, pages: 1 });
  return all.get(id);
}
/** Another filter or another level: the lists start from their top again, sorted as they were. */
export const rewind = (...ids) => { for (const [id, l] of S.analytics.lists) if (!ids.length || ids.includes(id)) Object.assign(l, { shown: 0, pages: 1, ...(ids.length ? { q: '', asked: '' } : {}) }); };
/** The report once for each page of it that is open. */
export const pagesOf = (id, report, args) => Array.from({ length: listState(id).pages }, (_, page) => [report, { ...args, ...(page ? { page } : {}) }]);

/** How much of the list is on screen, and the way to the rest. `answers`: its pages; `single`: the
 *  report has no more than the one; `cut` is 'maybe' when nobody said whether there are more rows. */
function foot(id, { shown, found, loaded, cut, count, size, answers, sorts, single }) {
  const next = answers.at(-1);
  const waits = answers.length > 1 && next.state !== 'done';
  if (found <= size && !cut) return '';
  const whole = !cut ? `${shown} of ${found}` : !found && loaded ? `None of the first ${loaded}` : found < loaded ? `${shown} of ${found} found` : shown < loaded ? `${shown} of the first ${loaded}` : count ? `${shown} of about ${count}` : `${shown}, and there ${cut === 'maybe' ? 'may be' : 'are'} more`;
  const failed = answers.length > 1 && next.fault && !next.at;
  const button = shown < found || (cut && !single) ? btn(waits ? 'Loading…' : failed ? 'Try again' : 'Show more', failed ? 'an-again' : 'an-more', { cls: 'sm', data: { w: id, from: shown, found }, disabled: waits }) : '';
  return `<div class="an-foot"><span>${whole}${cut && sorts ? '. Sorting and search cover the loaded rows only' : ''}${failed ? `. ${esc(next.fault.title)}` : ''}</span>${button}</div>`;
}
/** The list whose “Show more” had the keyboard: that button goes with the last rows, and the part
 *  takes its place. Called after each redraw. */
let pressed = null;
export function afterMore(main) {
  if (!pressed || main.querySelector(`[data-w=${pressed}] .an-foot button`)) return;
  if (document.activeElement === document.body) main.querySelector(`.an-part[data-w=${pressed}]`)?.focus({ preventScroll: true });
  pressed = null;
}
on('an-more', el => {
  pressed = el.dataset.w;
  const l = listState(el.dataset.w);
  const [from, found] = [Number(el.dataset.from), Number(el.dataset.found)];
  if (from < found) { l.shown = Math.min(from + MORE, found); redraw(); return; }
  Object.assign(l, { pages: l.pages + 1, shown: from + MORE });
  update();
});

/** Ranked bars, the first `size` of them: `rows` as `bars()` takes them. */
export function ranking(id, { rows, cut = false, count = null, size = 8, answers = [], single = false }) {
  const l = listState(id);
  const shown = Math.min(Math.max(l.shown, size), rows.length);
  return bars(rows.slice(0, shown)) + foot(id, { shown, found: rows.length, loaded: rows.length, cut, count, size, answers, single });
}

const compare = (a, b) => (typeof a === 'string' && typeof b === 'string' ? a.localeCompare(b) : a - b);
/** A table. `columns`: `{id, head, fig(row)}` for a figure, or `{id, head, text(row), html?(row)}`
 *  for words, sorted by `value(row)` when that isn't the text. Its heads sort unless `fixed` (the
 *  server did); `find` is its search box's label, such as “Find a person”. */
export function grid(id, { label, columns, rows, sort, fixed = false, find, cut = false, count = null, size = 8, answers = [], empty = '' }) {
  const l = listState(id);
  const by = columns.find(c => c.id === (l.by ?? sort));
  const down = l.by ? l.down : true;
  const q = l.q.trim().toLowerCase();
  const found = q && find && !fixed ? rows.filter(r => columns.some(c => c.text?.(r)?.toLowerCase().includes(q))) : rows;
  const valueOf = r => (by.fig ? by.fig(r).value : (by.value ?? by.text)(r) || null);
  const list = fixed || !by ? found : [...found].sort((a, b) => {
    const [x, y] = [valueOf(a), valueOf(b)];
    // What isn't known is neither the most nor the least: it stays at the end.
    if (x === null || y === null) return (x === null) - (y === null);
    return down ? compare(y, x) : compare(x, y);
  });
  const shown = Math.min(Math.max(l.shown, size), list.length);
  const head = c => {
    const on = !fixed && c === by;
    const words = fixed ? esc(c.head) : `<button type="button" class="an-sort" data-act="an-sort"${data({ w: id, id: c.id, down: (on ? !down : c.fig) ? '' : null })}>${esc(c.head)}${on ? `<span aria-hidden="true"> ${down ? '↓' : '↑'}</span>` : ''}</button>`;
    return `<th scope="col"${c.fig ? ' class="r"' : ''}${on ? ` aria-sort="${down ? 'descending' : 'ascending'}"` : ''}>${words}</th>`;
  };
  const cell = (c, r, i) => { const html = c.fig ? show(c.fig(r)) : c.html?.(r) ?? (esc(c.text(r)) || dash('Not reported')); return i ? `<td${c.fig ? ' class="r"' : ''}>${html}</td>` : `<th scope="row">${html}</th>`; };
  return `${find && !fixed && (rows.length > 1 || q) ? `<div class="an-find">${findBox(id, find)}</div>` : ''}${list.length ? `<div class="tbl-wrap an-table"><table class="tbl" aria-label="${esc(label)}"><thead><tr>${columns.map(head).join('')}</tr></thead><tbody>${list.slice(0, shown).map(r => `<tr>${columns.map((c, i) => cell(c, r, i)).join('')}</tr>`).join('')}</tbody></table></div>` : q && rows.length ? `<p class="an-empty">No ${esc(find.split(' ').at(-1))} matches.</p>` : empty}
    ${foot(id, { shown, found: list.length, loaded: rows.length, cut, count, size, answers, sorts: !fixed })}`;
}
on('an-sort', el => {
  const { w, id, down } = el.dataset;
  Object.assign(listState(w), { by: id, down: down !== undefined });
  redraw();
});

/** The search box of a list; `server`: CodeMie looks, once the typing rests. */
export const findBox = (id, label, server) => search('an-find', label, listState(id).q, { w: id, server: server ? '' : null });
let typing = null;
on('an-find', el => {
  const { w, server } = el.dataset;
  const l = listState(w);
  l.q = el.value;
  l.shown = 0;
  if (server === undefined) { redraw(); return; }
  clearTimeout(typing);
  typing = setTimeout(() => {
    if (l !== S.analytics.lists.get(w) || l.asked === l.q.trim()) return;
    Object.assign(l, { asked: l.q.trim(), pages: 1 });
    update();
  }, TYPED);
  redraw();
});
/** The page left the screen, or the plugin ends. */
export const stopTyping = () => { clearTimeout(typing); pressed = null; };
export const startGrids = () => atEnd(stopTyping);
