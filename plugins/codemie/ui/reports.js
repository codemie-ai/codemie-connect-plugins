// The parts of an analytics page and their reports. A page is a list of parts; each names the
// reports it needs, waits, fails and is tried again by itself. What is in view is asked for first,
// four at a time, and nothing while the page is hidden. Answers live in the page's state only.
//
// A part: {id, title, sub, asks: [[report, args], …], draw(…answers), twin?(…answers), wide, bare,
// actions, off}. The first ask decides whether there is something to draw; `twin` is the same as a
// table; `off`: CodeMie has the feature behind it turned off, so nothing is asked for. Figures stand
// under the words of their own question only: another filter shows that it loads, and just the same
// question asked again keeps the old figures meanwhile.
import { atEnd, call, esc, Fault, ibtn, icon, link, listenTo, on, redraw, S, whyOf } from './kit.js';

const AT_ONCE = 4;
/** The service keeps an answer as long. */
const FRESH = 5 * 60_000;
const SLOW = 10_000;
/** How many answers that no part needs now are kept: the filter or tab before comes back at once. */
const SPARE = 30;

/** The page's parts as its state asks for them now; analytics.js says how. */
let partsNow = () => [];
const box = () => S.analytics.reports;
/** The page's own part of `S.analytics`. An answer is `{key, report, args, state, at, data, meta,
 *  page, fault, slow}`: `at` is 0 until there is one, `state` is waiting, asked or done. */
export const noReports = () => ({ answers: new Map(), parts: [], tables: new Set(), running: 0, timers: new Set(), open: false });

const keyOf = ask => JSON.stringify(ask);
export const answerTo = ask => box().answers.get(keyOf(ask));
const asksOf = parts => parts.flatMap(p => (p.off ? [] : p.asks));

/** Says which parts are on screen now, in the order of the page: what they lack is asked for soon,
 *  what no part needs any more is not asked for. `again`: the failed ones as well. */
export function need(parts, { again = false } = {}) {
  const b = box();
  b.open = true;
  b.parts = parts;
  const keep = new Set(asksOf(parts).map(keyOf));
  const spare = [...b.answers.values()].filter(a => !keep.has(a.key) && a.state !== 'asked');
  const kept = spare.filter(a => a.at).slice(-SPARE);
  for (const a of spare) if (kept.includes(a)) a.state = 'done'; else b.answers.delete(a.key);
  for (const [report, args] of asksOf(parts)) {
    const key = keyOf([report, args]);
    const a = b.answers.get(key);
    const old = a?.at && Date.now() - a.at > FRESH;
    if (!a) b.answers.set(key, { key, report, args, state: 'waiting', at: 0, data: null, meta: null, page: null, fault: null, slow: false, refresh: false });
    else if (a.state === 'done' && (old || (a.fault && again))) a.state = 'waiting';
  }
}
/** The page's state changed: asks for what it needs now, and draws it. */
export function update(opts) { need(partsNow(), opts); redraw(); }
/** The page left the screen: what still waits is not asked for. */
export function rest() {
  const b = box();
  b.open = false;
  b.parts = [];
  for (const t of b.timers) clearTimeout(t);
  b.timers.clear();
  for (const a of b.answers.values()) if (a.state === 'waiting') a.state = 'done';
  for (const [key, a] of b.answers) if (a.state === 'done' && !a.at) b.answers.delete(key);
}
/** Everything on screen anew, past what the service keeps. */
export function refresh() {
  for (const ask of asksOf(box().parts)) {
    const a = answerTo(ask);
    if (a.state === 'done') Object.assign(a, { state: 'waiting', refresh: true });
  }
  redraw();
}

function inView(id) {
  const r = document.querySelector(`[data-w=${id}]`)?.getBoundingClientRect();
  return !!r && r.bottom >= 0 && r.top <= innerHeight;
}
/** Asks for what waits; called after each redraw, when the parts have their places. */
export function pump() {
  const b = box();
  while (b.open && !document.hidden && b.running < AT_ONCE) {
    const waiting = b.parts.filter(p => !p.off && p.asks.some(ask => answerTo(ask)?.state === 'waiting'));
    const part = waiting.find(p => inView(p.id)) ?? waiting[0];
    if (!part) return;
    askFor(b, answerTo(part.asks.find(ask => answerTo(ask)?.state === 'waiting')));
  }
}
async function askFor(b, a) {
  b.running += 1;
  a.state = 'asked';
  const timer = setTimeout(() => { a.slow = true; if (b === box() && b.open) redraw(); }, SLOW);
  b.timers.add(timer);
  const got = await call('analytics.get', { report: a.report, ...a.args, ...(a.refresh ? { refresh: true } : {}) }).catch(fault => ({ fault }));
  clearTimeout(timer);
  b.timers.delete(timer);
  b.running -= 1;
  Object.assign(a, { state: 'done', slow: false, refresh: false }, got?.fault ? { fault: got.fault } : { fault: null, at: Date.now(), data: got?.data ?? null, meta: got?.meta ?? null, page: got?.page ?? null });
  // Another account signed in meanwhile, or the filter changed: nobody waits for this any more.
  if (b !== box()) return;
  if (!asksOf(b.parts).some(ask => keyOf(ask) === a.key)) b.answers.delete(a.key);
  redraw();
}
/** Begins the loading; called once, when the plugin starts. `parts()` gives those of the page. */
export function startReports(parts) {
  partsNow = parts;
  listenTo('visibilitychange', () => { if (!document.hidden && S.analytics) pump(); });
  atEnd(() => { for (const t of S.analytics?.reports.timers ?? []) clearTimeout(t); });
}

on('an-again', el => {
  // The link goes while the report is asked for: its part keeps the keyboard's place.
  el.closest('.an-part')?.focus({ preventScroll: true });
  for (const ask of box().parts.find(p => p.id === el.dataset.w)?.asks ?? []) { const a = answerTo(ask); if (a?.fault) a.state = 'waiting'; }
  redraw();
});
on('an-view', el => { const { tables } = box(); if (!tables.delete(el.dataset.id)) tables.add(el.dataset.id); redraw(); });

// ---------------------------------------------------------------- drawing
/** The first words of a part that has nothing yet. */
const waitingFor = a => `<div class="an-wait"><span class="spin"></span><p>${a?.slow ? 'CodeMie is still working on this. A long period can take a minute or two.' : 'Loading…'}</p></div>`;
const failed = (id, fault) => `<div class="an-fail">${icon(fault.code === 'permission' ? 'lock' : fault.code === 'unavailable' ? 'minus' : 'alert')}`
  + `<div><b>${esc(fault.title)}</b><p>${esc(fault.said ? whyOf(fault) : fault.text)}</p>${link('Try again', 'an-again', { w: id })}</div></div>`;

function draw(part, answers) {
  try {
    return (part.twin && box().tables.has(part.id) ? part.twin : part.draw)(...answers);
  } catch (e) {
    console.error('CodeMie plugin:', part.id, e);
    return '<p class="an-empty">CodeMie sent this in a shape the plugin doesn’t know. Update the plugin.</p>';
  }
}
/** A part whose feature is off: there is nothing to try again. */
function turnedOff() { const { title, text } = new Fault('unavailable'); return `<div class="an-fail">${icon('minus')}<div><b>${esc(title)}</b><p>${esc(text)}</p></div></div>`; }
/** A part as HTML, whatever state its reports are in. */
export function drawPart(part, h = 'h3') {
  const answers = part.asks.map(answerTo);
  const [first] = answers;
  const waits = first?.state !== 'done';
  const old = answers.find(a => a?.at && a.fault && a.state === 'done');
  let body;
  if (part.off) body = turnedOff();
  else if (first?.at) body = (old ? `<p class="an-old">${icon('alert')}`
    + `<span><b>${esc(whyOf(old.fault))}</b> ${old === first ? 'This' : 'Some of this'} is what was read before. ${link('Try again', 'an-again', { w: part.id })}</span></p>` : '') + draw(part, answers);
  else body = waits ? waitingFor(first) : failed(part.id, first.fault);
  const busy = waits && first?.at;
  const table = box().tables.has(part.id);
  const toggle = part.twin && first?.at ? ibtn(table ? 'chart' : 'table', table ? 'Show the chart' : 'Show as a table', 'an-view', { cls: 'sm', data: { id: part.id } }) : '';
  const head = part.title ? `<div class="panel-head"><div class="grow"><${h}>${esc(part.title)}</${h}>${part.sub ? `<p>${esc(part.sub)}</p>` : ''}</div>`
    + `${busy ? `<span class="spin" title="${first?.slow ? 'CodeMie is still working on this' : 'Loading'}"></span>` : ''}`
    + `${part.actions ?? ''}${toggle}</div>` : '';
  return `<section class="an-part${part.bare ? '' : ' panel'}${part.wide ? ' wide' : ''}" data-w="${esc(part.id)}" tabindex="-1"${busy ? ' aria-busy="true"' : ''}>${head}<div class="an-body">${body}</div></section>`;
}
/** One line for a screen reader about what is still on its way. */
export function progress() {
  const some = asksOf(box().parts).some(ask => (answerTo(ask)?.state ?? 'waiting') !== 'done');
  return `<p class="sr" role="status">${some ? 'Loading figures…' : ''}</p>`;
}
