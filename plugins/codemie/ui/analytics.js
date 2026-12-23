// Analytics: three tabs over one row of filters. This module knows the addresses, the state and the
// frame around the parts; what each tab shows is in insights.js, cli.js, attribution.js and one.js.
//
//   analytics/insights · analytics/cli · analytics/ai/overview|people|repositories|sessions
//   analytics/ai/person/<id> · analytics/ai/session/<id>
import { blank, btn, esc, Fault, frame, go, guard, heading, note, on, page, redraw, S, tabPanel, tabs } from './kit.js';
import { gate, ready } from './account.js';
import { checkTip, hideTip, startTips } from './charts.js';
import { dayName } from './figures.js';
import { closeLook, daysShown, during, filterRow, narrowed, noFilter, overMost, seesOthers, widen, wrongDates } from './filters.js';
import { rewind, startGrids, stopTyping } from './grid.js';
import { answerTo, drawPart, need, noReports, progress, pump, rest, startReports } from './reports.js';
import { insights, noUse } from './insights.js';
import { cliInsights, noSessions } from './cli.js';
import { afterStep, attributionOverview, attributionPeople, attributionPlaces, attributionSessions, crumbs, noTraces } from './attribution.js';
import { personAt, personHead, personParts, sessionHead, sessionParts } from './one.js';

const TABS = [['insights', 'Insights', 'insights'], ['cli', 'CLI Insights', 'cliInsights'], ['ai', 'AI Attribution', 'attribution']];
const SUBS = [['overview', 'Overview'], ['people', 'People'], ['repositories', 'Repositories'], ['sessions', 'Sessions']];
const PARTS = { insights, cli: cliInsights, overview: attributionOverview, people: attributionPeople, repositories: attributionPlaces, sessions: attributionSessions };
/** The part of a page that tells whether anything happened at all, and how to say that it didn't. */
const EMPTY = { insights: ['summary', noUse, 'No use of CodeMie'], cli: ['cli-summary', noSessions, 'No coding sessions'], overview: ['overview', noTraces, 'No coding sessions'] };

const isOn = feature => S.account.features?.[feature] !== false;
const offered = () => TABS.filter(([, , feature]) => isOn(feature));
/** An address as `{tab, sub, id}`: `sub` is a tab of AI Attribution, `person` or `session`. */
function placeOf(route) {
  const [first, sub, id] = String(route || '').split('/');
  const tab = TABS.some(t => t[0] === first) ? first : offered()[0]?.[0] ?? 'insights';
  if (tab !== 'ai') return { tab };
  if (sub === 'session' && /^[A-Za-z0-9_-]{1,128}$/.test(id ?? '')) return { tab, sub, id };
  // A member sees nobody else, whatever the address says.
  if (sub === 'person' && id && seesOthers()) return { tab, sub, id };
  return { tab, sub: SUBS.some(s => s[0] === sub) && (sub !== 'people' || seesOthers()) ? sub : 'overview' };
}
const turnedOff = ({ tab }) => !isOn(TABS.find(t => t[0] === tab)[2]);

/** What the page on screen consists of: sections of parts, or none while it can't be asked for. */
function sections() {
  const at = placeOf(S.analytics.route);
  if (S.account.state !== 'in' || turnedOff(at)) return [];
  if (at.sub === 'session') return sessionParts(at.id);
  if (wrongDates()) return [];
  if (at.sub === 'person') return personAt(at.id) ? personParts(at.id) : [];
  return PARTS[at.sub ?? at.tab]();
}
const parts = () => sections().flatMap(s => s.parts);

/** How deep a page lies; from a deeper one, “Back” leads to where the user came from. */
const depth = route => { const { sub } = placeOf(route); return sub === 'session' ? 2 : sub === 'person' ? 1 : 0; };
const turns = guard();
async function open(route) {
  const s = S.analytics;
  const was = s.route;
  if (was !== null && was !== route) {
    if (depth(route) > depth(was)) s.from[depth(route)] = was;
    if (depth(route) === 1 && depth(was) !== 2) rewind('sessions-of', 'repos-of', 'models-of');
  }
  // From tab to tab the keyboard's focus stays on the tabs.
  s.byTab = was !== null && was !== route && !depth(route) && !depth(was);
  s.route = route;
  const mine = turns.take();
  if (S.account.state === 'in') need(parts(), { again: true });
  if (!(await ready()) || !mine()) return;
  need(parts());
  redraw();
}

// ---------------------------------------------------------------- drawing
const section = ({ title, sub, actions = '', parts: list }) => `<section class="an-sec">${title ? `<div class="an-head"><div class="grow"><h2>${esc(title)}</h2>${sub ? `<p>${esc(sub)}</p>` : ''}</div>${actions}</div>` : ''}<div class="an-grid">${list.map(part => drawPart(part, title ? 'h3' : 'h2')).join('')}</div></section>`;
function emptyNote(at, list) {
  const [id, none, words] = EMPTY[at.sub ?? at.tab] ?? [];
  const part = id && list.flatMap(s => s.parts).find(p => p.id === id);
  return part && none(answerTo(part.asks[0])) ? note('info', 'info', `<b>${words} ${esc(during(at.tab === 'ai') + narrowed())}.</b> ${widen(at.tab === 'ai')}`) : '';
}
/** What AI Attribution's numbers are, and what they leave out. */
function about() {
  const { from, to } = daysShown();
  return `${overMost() ? note('info', 'clock', `<b>AI Attribution goes back 90 days at most.</b> You see ${esc(dayName(from))} to ${esc(dayName(to))}, not the whole period you chose.`) : ''}
    <p class="an-sees">Money here is an estimate from catalogue prices, so it differs from Insights. Sessions marked personal aren’t counted.</p>`;
}
function view(route) {
  const { byTab, from } = S.analytics;
  const at = placeOf(route);
  const closed = gate();
  if (closed) return frame(heading('Analytics', 'What AI use costs and what it delivers.') + closed);
  const list = sections();
  if (at.sub === 'session') return frame(sessionHead(at.id, from[2] ?? 'ai/sessions') + list.map(section).join('') + progress());
  if (at.sub === 'person') {
    if (!personAt(at.id)) return frame(heading('Analytics', '') + blank('person', 'Open this person from the list', 'Connect was loaded anew, and the address doesn’t say who it was.', btn('People', 'go', { cls: 'primary', data: { to: 'analytics/ai/people' } })));
    return frame(personHead(at.id, from[1] ?? 'ai/people') + filterRow({ people: false }) + (wrong() || about() + list.map(section).join('')) + progress());
  }
  const top = heading('Analytics', 'What AI use costs and what it delivers.', '', { stays: byTab }) + tabs('an-tab', 'Analytics', offered().map(([id, words]) => [id, words]), at.tab);
  const shown = html => tabPanel('an-tab', at.tab, html);
  if (turnedOff(at)) { const { title, text } = new Fault('unavailable'); return frame(top + shown(blank('minus', title, text))); }
  const subs = at.tab === 'ai' ? tabs('an-sub', 'AI Attribution', SUBS.filter(s => s[0] !== 'people' || seesOthers()), at.sub) : '';
  const all = wrong() || (at.tab === 'ai' ? about() : '') + (at.sub === 'repositories' ? crumbs() : '') + emptyNote(at, list) + list.map(section).join('');
  return frame(top + shown(filterRow() + subs + (subs ? tabPanel('an-sub', at.sub, all) : all)) + progress());
}
const wrong = () => { const words = wrongDates(); return words && blank('clock', words, 'Change the dates above.', btn('Clear filters', 'an-clear')); };

on('an-tab', el => go(`analytics/${el.dataset.id}${el.dataset.id === 'ai' ? '/overview' : ''}`));
on('an-sub', el => go(`analytics/ai/${el.dataset.id}`));

/** Everything the user set here, and the answers. `path`: the way down in AI Attribution; `from`:
 *  where “Back” leads, by depth; `known`: people whose address is only a short name. */
const state = () => ({
  filter: noFilter(), reports: noReports(), lists: new Map(), route: null, byTab: false, from: {}, known: new Map(),
  path: [], order: { sort: 'recent', framework: '' }, by: 'projects', what: 'country', measure: 'people',
});
export function addAnalytics() {
  startTips();
  startReports(parts);
  startGrids();
  page('analytics', {
    label: 'Analytics', state, view, open,
    close() { turns.drop(); stopTyping(); closeLook(); hideTip(); rest(); },
    after(main) { checkTip(); afterStep(main); pump(); },
  });
}
