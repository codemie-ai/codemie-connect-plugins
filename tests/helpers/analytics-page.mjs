// A page of Analytics over canned reports (codemie-reports.mjs), read the way a person reads it:
// each tile, table cell, bar and mark by the words beside it, never by its place.
import assert from 'node:assert/strict';
import { fakeCodemie } from './fake-codemie.mjs';
import { openFrame, settle } from './fake-frame.mjs';
import { reports } from './codemie-reports.mjs';

export const wait = ms => new Promise(r => setTimeout(r, ms));
/** The page's words: tags out, white space folded. */
export const words = html => html.replace(/<[^>]*>/g, ' ').replace(/&#39;/g, '’').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&amp;/g, '&').replace(/\s+/g, ' ');
export const plain = html => words(html).trim();
/** The words of one part of the page: the card, tiles or table with this id. */
export const part = (frame, id) => {
  const el = frame.doc.querySelector(`[data-w=${id}]`);
  assert.ok(el, `no part “${id}” on screen`);
  return words(el.innerHTML);
};
export const drawn = (frame, id) => !!frame.doc.querySelector(`[data-w=${id}]`);
export const asked = (codemie, report) => codemie.asked('analytics.get').filter(a => a.report === report);
export const last = (codemie, report) => asked(codemie, report).at(-1);

/** The tiles of a part: `{name: 'figure | note'}`. */
export const tilesOf = (frame, id) => Object.fromEntries(frame.doc.querySelectorAll(`[data-w=${id}] .an-tiles div`).map(el => [
  plain(el.querySelector('dt').innerHTML), el.querySelectorAll('dd').map(d => plain(d.innerHTML)).join(' | '),
]));
/** The rows of a part's table by the words under the head `key`, the first one's unless named:
 *  `{words: {head: cell}}`. */
export const rowsOf = (frame, id, key) => {
  const heads = frame.doc.querySelectorAll(`[data-w=${id}] thead th`).map(h => plain(h.innerHTML).replace(/ [↓↑]$/, ''));
  return Object.fromEntries(frame.doc.querySelectorAll(`[data-w=${id}] tbody tr`).map(tr => {
    const { [key ?? heads[0]]: name, ...cells } = Object.fromEntries(tr.querySelectorAll('th,td').map((c, i) => [heads[i], plain(c.innerHTML)]));
    return [name, cells];
  }));
};
/** The ranked bars of a part: `['name | figure | note']`. */
export const barsOf = (frame, id) => frame.doc.querySelectorAll(`[data-w=${id}] .an-bars li`).map(li => ['.an-name', 'b', 'small'].map(s => plain(li.querySelector(s).innerHTML)).filter(Boolean).join(' | '));
/** Columns with their figures printed above them: `['name: figure']`. */
export const printedOf = (frame, id) => frame.doc.querySelectorAll(`[data-w=${id}] .an-col`).map(c => `${plain(c.querySelector('.an-x').innerHTML)}: ${plain(c.querySelector('b').innerHTML)}`);
/** What the marks of a part's chart say. */
export const marksOf = (frame, id) => frame.doc.querySelectorAll(`[data-w=${id}] [data-tip]`).map(m => m.getAttribute('aria-label').replaceAll('\u00a0', ' '));
/** What stands under the axis of a part's chart, and beside it. */
export const underOf = (frame, id) => frame.doc.querySelectorAll(`[data-w=${id}] .an-x`).map(x => plain(x.innerHTML));
export const besideOf = (frame, id) => frame.doc.querySelectorAll(`[data-w=${id}] .an-y span`).map(x => plain(x.innerHTML));
/** The names in a part's legend, with what is said about them. */
export const legendOf = (frame, id) => frame.doc.querySelectorAll(`[data-w=${id}] .an-legend li`).map(li => plain(li.innerHTML));

/** The second without another change of a filter, after which the long reports are asked for. */
export const calm = async t => { t.mock.timers.tick(1000); await settle(); };
/** A frame on a page of Analytics; `more` changes the canned reports. It is 22 Dec 2026, 14:00 UTC. `isStill`: no time
 *  passes by itself, for `calm()`. */
export async function analytics(t, { role = 'admin', route = 'insights', features, more = {}, isStill = false } = {}) {
  t.mock.timers.reset();
  t.mock.timers.enable({ apis: ['Date', ...(isStill ? ['setTimeout'] : [])], now: Date.UTC(2026, 11, 22, 14) });
  const codemie = fakeCodemie(t, { role, features });
  codemie.data.reports = { ...reports(), ...more };
  const frame = await openFrame(t, { codemie });
  let html = await frame.show('analytics', route);
  await settle();
  html = frame.html();
  assert.doesNotMatch(html, /in a shape/, 'every report could be drawn');
  return { frame, codemie, html, text: words(html) };
}
