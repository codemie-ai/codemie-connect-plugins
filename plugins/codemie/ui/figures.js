// What CodeMie's reports say, as figures. A figure knows its unit, whether it is only a part, and
// whether there is one at all: null is “no figure” and is never drawn as 0. Tables and metrics are
// read by id, so a column that moved, came or went changes nothing else. No DOM, no state.
import { clock, compact, esc, num, took, usd } from './parts.js';

const isNum = v => typeof v === 'number' && Number.isFinite(v);
const isObject = v => !!v && typeof v === 'object' && !Array.isArray(v);
export const listOf = v => (Array.isArray(v) ? v.filter(isObject) : []);

// ---------------------------------------------------------------- units
const minus = (n, write) => (n < 0 ? `−${write(-n)}` : write(n));
/** One way to write each unit, everywhere in Analytics. */
const WRITE = {
  count: n => minus(n, num),
  lines: n => (n > 0 ? `+${num(n)}` : minus(n, num)),
  tokens: n => minus(n, compact),
  money: n => minus(n, usd),
  // Nearly nothing isn't nothing, and nearly all isn't all.
  percent: n => (n > 0 && n < 0.05 ? 'under 0.1%' : n >= 99.95 && n < 100 ? 'over 99.9%' : `${minus(Number(n.toFixed(1)), String)}%`),
};
/** The server's names for units; a column without one holds plain numbers. */
const KINDS = { currency: 'money', percentage: 'percent' };
const kindOf = format => KINDS[format] ?? 'count';

/** A figure: `kind` is a unit above, `partial` says that some of it is missing, `why` is what a
 *  dash means when there is none. */
export const fig = (value, kind = 'count', { partial = false, why = 'No figure from CodeMie' } = {}) => ({ value: isNum(value) ? value : null, kind, partial: !!partial && isNum(value), why });
/** A dash that says why it is one, on hover and to a screen reader. */
export const dash = why => `<span class="an-none" title="${esc(why)}"><span aria-hidden="true">–</span><span class="sr"> ${esc(why)}</span></span>`;
/** A figure stays in one line. */
const oneLine = text => text.replaceAll(' ', '\u00a0');
/** A figure as `[what goes before it, itself]`. What is under a limit and a part besides is only
 *  known to be more than nothing; “over” says by itself that there may be more; “at least” nothing
 *  would say nothing. */
function written({ value, kind, partial }) {
  const text = WRITE[kind](value);
  if (!partial || text.startsWith('over ')) return ['', oneLine(text)];
  if (value === 0) return ['so far', oneLine(text)];
  return text.startsWith('under ') ? ['more than', oneLine(WRITE[kind](0))] : ['at least', oneLine(text)];
}
/** A short count of tokens has its whole number on hover. */
const whole = (f, text) => (f.kind === 'tokens' && Math.abs(f.value) >= 1000 ? `<span title="${num(f.value)}">${text}</span>` : text);
/** A figure of which a part is missing, with a quiet mark in place of “at least”. */
export const marked = f => show({ ...f, partial: false }) + (f.partial ? '<span class="an-star" title="CodeMie doesn’t know all of it yet"><span aria-hidden="true">*</span><span class="sr"> (not all known)</span></span>' : '');
/** A figure as HTML. */
export function show(f) {
  if (f.value === null) return dash(f.why);
  if (f.value === 0 && f.partial) return marked(f);
  const [before, text] = written(f);
  return `${before && `<span class="an-least">${before}</span> `}${whole(f, text)}`;
}
/** A figure as plain words, for a note, a label or a tooltip. */
export const say = f => (f.value === null ? (f.why.startsWith('Not ') ? 'not reported' : 'no figure') : written(f).filter(Boolean).join(' '));

/** A real zero: known, and in full. */
export const isZero = f => f.value === 0 && !f.partial;
/** The sum of figures of one unit: a part of the whole when one of them is missing. */
export function addUp(figs) {
  const known = figs.filter(f => f.value !== null);
  return fig(known.length ? known.reduce((n, f) => n + f.value, 0) : null, figs[0]?.kind, { partial: known.length < figs.length || known.some(f => f.partial) });
}
/** How much of `whole` a figure is, as text; '' unless both are known in full. */
export const share = (part, whole) => (part.value === null || part.partial || whole.value === null || whole.partial || whole.value <= 0 ? '' : WRITE.percent(part.value / whole.value * 100));

// ---------------------------------------------------------------- reports
/** Money's two flags mean the same beside a value: a part of its sum is unknown, so it is a lower
 *  bound. No figure at all is a value of null. `before`: what stands before the flags' names. */
export const isPart = (o, before = '') => !!(o?.[`${before}spend_partial`] || o?.[`${before}spend_unavailable`]);
/** The figure `id` of a report of metrics. The server's unit decides when it is one of money or
 *  percentages; it calls everything else a number, and `kind` knows better. */
export function metric(answer, id, kind = 'count') {
  const m = listOf(answer?.data?.metrics).find(x => x.id === id);
  return fig(m?.value, KINDS[m?.format] ?? kind, { partial: isPart(m) });
}
/** Whether a report holds a list at all, be it an empty one. */
const holds = (pages, key) => Array.isArray(pages[0]?.data?.[key]);

/** A table over one or more of its pages: `rows` (`known`: the report has them), `has(id)`,
 *  `cell(row, id)`, `total(id)`, whether it is `cut` (the server has more rows) and about how many
 *  rows there are (`count`). */
export function readTable(pages) {
  const known = pages.filter(p => isObject(p?.data));
  const rows = known.flatMap(p => listOf(p.data.rows));
  const formats = new Map(listOf(known[0]?.data.columns).map(c => [c.id, c.format]));
  const page = known.at(-1)?.page;
  const cut = page?.has_more === true;
  const cell = (row, id) => fig(row[id], kindOf(formats.get(id)), { partial: isPart(row, `${id}_`) });
  const totals = known[0]?.data.totals;
  const whole = holds(pages, 'rows') && !cut;
  const gaps = id => rows.some(r => { const c = cell(r, id); return c.partial || c.value === null; });
  return {
    rows, cut, cell, known: holds(pages, 'rows'), count: isNum(page?.total_count) ? page.total_count : null,
    has: id => (formats.size ? formats.has(id) : rows.some(r => r[id] !== undefined)),
    // A total of the rows at hand is the report's only when they are all of them.
    total: id => (isObject(totals) && isNum(totals[id]) ? fig(totals[id], kindOf(formats.get(id)), { partial: isPart(totals, `${id}_`) || gaps(id) }) : rows.length && whole ? addUp(rows.map(r => cell(r, id))) : fig(whole ? 0 : null, kindOf(formats.get(id)))),
  };
}
/** Connect asks for so many rows a page. */
const PAGE = 100;
/** The same for AI Attribution, whose rows come without columns and keep their paging inside. Not
 *  every list tells how long it is: a full page may be the last then, and `cut` is 'maybe'. */
export function readList(pages, key = 'rows') {
  const known = pages.filter(p => isObject(p?.data));
  const paging = known.at(-1)?.data.pagination ?? {};
  const { total_count: people, total } = known.at(-1)?.data ?? {};
  const rows = known.flatMap(p => listOf(p.data[key]));
  const count = [paging.total_count, people, total].find(isNum) ?? null;
  const got = listOf(known.at(-1)?.data[key]).length;
  const told = paging.has_more ?? (count === null ? null : got > 0 && count > rows.length);
  return { rows, count, cut: told === null ? got >= PAGE && 'maybe' : told === true, known: holds(pages, key) };
}

/** An estimate of AI Attribution, from catalogue prices: a model without a price makes it a part. */
export const estimate = (row, id = 'cost_usd', incomplete = row?.cost_incomplete) =>
  fig(row?.cost_unknown === true || row?.cost_available === false ? null : row?.[id], 'money', { partial: incomplete });
export const lines = v => fig(v, 'lines', { why: 'Not reported' });
/** The four kinds of tokens of a row, together. */
export const tokensOf = row => addUp(['input_tokens', 'output_tokens', 'cache_read_tokens', 'cache_creation_tokens'].map(id => fig(row?.[id], 'tokens')));

// ---------------------------------------------------------------- days and times
const DAY = 86_400_000;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const isDay = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v) && !Number.isNaN(Date.parse(v.slice(0, 10)));
/** A day of the server, which counts them in UTC, as `YYYY-MM-DD`. */
export const today = (at = Date.now()) => new Date(at).toISOString().slice(0, 10);
export const addDays = (day, n) => new Date(Date.parse(day) + n * DAY).toISOString().slice(0, 10);
export const daysBetween = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / DAY);
const thisYear = y => (y === new Date().getFullYear() ? '' : ` ${y}`);
/** “18 Dec”, with the year when it isn't this one. */
export const dayName = day => (isDay(day) ? `${Number(day.slice(8, 10))} ${MONTHS[Number(day.slice(5, 7)) - 1]}${thisYear(Number(day.slice(0, 4)))}` : '');
const moment = v => { const d = new Date(typeof v === 'string' || typeof v === 'number' ? v : NaN); return Number.isNaN(d.getTime()) ? null : d; };
/** The day of a moment, on this Mac's clock. */
export const dayAt = v => { const d = moment(v); return d ? `${d.getDate()} ${MONTHS[d.getMonth()]}${thisYear(d.getFullYear())}` : ''; };
export const when = v => (moment(v) ? `${dayAt(v)}, ${clock(v)}` : '');
/** A duration CodeMie gives in milliseconds; '' for none. */
export const lasted = ms => (isNum(ms) && ms >= 0 ? took(ms / 1000) : '');
