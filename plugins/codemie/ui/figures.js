// What CodeMie's reports say, as figures. A figure knows its unit, whether it is only a part, and
// whether there is one at all: null is “no figure” and is never drawn as 0. Tables and metrics are
// read by id, so a column that moved, came or went changes nothing else. No DOM, no state.
import { compact, esc, num, usd } from './parts.js';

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
  money: n => minus(n, size => usd(size).replace(/\d+(?=\.)/, whole => num(Number(whole)))),
  percent: n => (n > 0 && n < 0.05 ? 'under 0.1%' : `${minus(Number(n.toFixed(1)), String)}%`),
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
const written = f => WRITE[f.kind](f.value).replaceAll(' ', '\u00a0');
/** A figure as HTML. */
export const show = f => (f.value === null ? dash(f.why) : `${f.partial ? '<span class="an-least">at least</span> ' : ''}${written(f)}`);
/** A figure as plain words, for a note, a label or a tooltip. */
export const say = f => (f.value === null ? (f.why.startsWith('Not ') ? 'not reported' : 'no figure') : `${f.partial ? 'at least ' : ''}${written(f)}`);

/** The sum of figures of one unit: a part of the whole when one of them is missing. */
export function addUp(figs) {
  const known = figs.filter(f => f.value !== null);
  return fig(known.length ? known.reduce((n, f) => n + f.value, 0) : null, figs[0]?.kind, { partial: known.length < figs.length || known.some(f => f.partial) });
}
/** How much of `whole` a figure is, as text; '' unless both are known in full. */
export const share = (part, whole) => (part.value === null || part.partial || whole.value === null || whole.partial || whole.value <= 0 ? '' : WRITE.percent(part.value / whole.value * 100));

// ---------------------------------------------------------------- reports
/** The figure `id` of a report of metrics. */
export function metric(answer, id, kind) {
  const m = listOf(answer?.data?.metrics).find(x => x.id === id);
  return fig(m?.spend_unavailable ? null : m?.value, m?.format ? kindOf(m.format) : kind, { partial: m?.spend_partial });
}

/** A table over one or more of its pages: `rows`, `has(id)`, `cell(row, id)`, `total(id)`, whether
 *  it is `cut` (the server has more rows) and about how many rows there are (`count`). */
export function readTable(pages) {
  const known = pages.filter(p => isObject(p?.data));
  const rows = known.flatMap(p => listOf(p.data.rows));
  const formats = new Map(listOf(known[0]?.data.columns).map(c => [c.id, c.format]));
  const page = known.at(-1)?.page;
  const cut = page?.has_more === true;
  const cell = (row, id) => fig(row[`${id}_spend_unavailable`] ? null : row[id], kindOf(formats.get(id)), { partial: row[`${id}_spend_partial`] });
  const totals = known[0]?.data.totals;
  return {
    rows, cut, cell, count: isNum(page?.total_count) ? page.total_count : null,
    has: id => (formats.size ? formats.has(id) : rows.some(r => r[id] !== undefined)),
    // A total of the rows at hand is the report's only when they are all of them.
    total: id => (isObject(totals) && isNum(totals[id]) ? cell(totals, id) : cut || !rows.length ? fig(null, kindOf(formats.get(id))) : addUp(rows.map(r => cell(r, id)))),
  };
}
/** The same for AI Attribution, whose rows come without columns and keep their paging inside. */
export function readList(pages, key = 'rows') {
  const known = pages.filter(p => isObject(p?.data));
  const paging = known.at(-1)?.data.pagination ?? {};
  const { total_count: people, total } = known.at(-1)?.data ?? {};
  const rows = known.flatMap(p => listOf(p.data[key]));
  const count = [paging.total_count, people, total].find(isNum) ?? null;
  return { rows, count, cut: typeof paging.has_more === 'boolean' ? paging.has_more : count !== null && listOf(known.at(-1).data[key]).length > 0 && count > rows.length };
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
export const today = () => new Date().toISOString().slice(0, 10);
export const addDays = (day, n) => new Date(Date.parse(day) + n * DAY).toISOString().slice(0, 10);
export const daysBetween = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / DAY);
const thisYear = y => (y === new Date().getFullYear() ? '' : ` ${y}`);
/** “18 Dec”, with the year when it isn't this one. */
export const dayName = day => (isDay(day) ? `${Number(day.slice(8, 10))} ${MONTHS[Number(day.slice(5, 7)) - 1]}${thisYear(Number(day.slice(0, 4)))}` : '');
const moment = v => { const d = new Date(typeof v === 'string' || typeof v === 'number' ? v : NaN); return Number.isNaN(d.getTime()) ? null : d; };
/** “15:58”, on this Mac's clock. */
export const clock = v => { const d = moment(v); return d ? `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` : ''; };
/** The day of a moment, on this Mac's clock. */
export const dayAt = v => { const d = moment(v); return d ? `${d.getDate()} ${MONTHS[d.getMonth()]}${thisYear(d.getFullYear())}` : ''; };
export const when = v => (moment(v) ? `${dayAt(v)}, ${clock(v)}` : '');
/** “42 min”, “1 h 5 min”, “20 s”. */
export function lasted(ms) {
  if (!isNum(ms) || ms < 0) return '';
  if (ms < 60_000) return `${Math.round(ms / 1000)} s`;
  const min = Math.round(ms / 60_000);
  return min < 60 ? `${min} min` : `${num(Math.floor(min / 60))} h${min % 60 ? ` ${min % 60} min` : ''}`;
}
