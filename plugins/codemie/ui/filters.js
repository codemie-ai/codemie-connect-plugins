// The filters of Analytics: a period or own dates, projects, people. Who may choose what follows
// the account: a member has only their own use, in their own projects; a project admin the people of
// theirs; an admin or an auditor looks in all of CodeMie. The server decides again whose numbers
// it gives. The words for a period are here too: they name what the answer covers, not more.
import {
  btn, call, cutWords, esc, exact, goAlong, guard, icon, inMenu, item, link, on, openMenu, paintMenu, pick, resting, ROWS, S, search, SEPARATOR,
} from './kit.js';
import { LETTERS, PROJECTS_MOST, seesAll } from './account.js';
import { addDays, dayName, daysBetween, isDay, today } from './figures.js';
import { rewind } from './grid.js';
import { endFilter, refresh, updateFiltered } from './reports.js';

/** The periods CodeMie knows, with their days; its days begin at midnight UTC. */
const PERIODS = [['last_24_hours', 'Last 24 hours', 1], ['last_7_days', 'Last 7 days', 7], ['last_30_days', 'Last 30 days', 30], ['last_60_days', 'Last 60 days', 60], ['last_year', 'Last year', 365]];
/** AI Attribution looks at so many days at most and doesn't say that it cut the rest. */
const MOST = 90;
const SINCE = '2020-01-01';
const CHOSEN_MOST = 200;

/** `projects`: `[{id: name, name: title}]`; `people`: `[{id, name, email}]`, `id` is an e-mail for
 *  somebody CodeMie gave no id for. */
export const noFilter = () => ({ period: 'last_30_days', own: false, from: '', to: '', projects: [], people: [] });
const F = () => S.analytics.filter;
export const seesOthers = () => seesAll() || S.account.role === 'project_admin';
/** Sessions without a project: CodeMie keeps them from everybody else. */
export const seesStray = seesAll;

const chosen = f => ({ ...(f.projects.length ? { projects: f.projects.map(p => p.id) } : {}), ...(f.people.length ? { people: f.people.map(p => p.id) } : {}) });
/** The filters as the service takes them; `more` replaces some of them. */
export const filters = more => { const f = F(); return { ...(f.own ? { from: f.from, ...(f.to ? { to: f.to } : {}) } : { period: f.period }), ...chosen(f), ...more }; };
/** What is wrong with the user's own dates, or ''. */
export function wrongDates() {
  const { own, from, to } = F();
  if (!own) return '';
  if (!from) return 'Choose a start date';
  if (from > today()) return 'The start date is in the future';
  return to && to < from ? 'The end date is before the start date' : '';
}
const known = period => PERIODS.find(p => p[0] === period);
const named = period => `in the ${known(period)[1].toLowerCase()}`;
/** The end of own dates, or '' when that is today or still to come: CodeMie counts up to now then. */
const ended = () => { const f = F(); return f.own && f.to && f.to < today() ? f.to : ''; };
const daysChosen = () => { const f = F(); return f.own ? daysBetween(f.from, ended() || today()) + 1 : known(f.period)[2]; };
export const overMost = () => daysChosen() > MOST;
/** The first and the last day AI Attribution shows; `now`: the day it was asked. A window that ends
 *  now begins in the middle of its first day, one of whole days has just as many of them. */
export function daysShown(now = today()) {
  const f = F();
  const to = ended() || now;
  if (overMost()) return { from: addDays(to, ended() ? 1 - MOST : -MOST), to };
  return { from: f.own ? f.from : addDays(to, -daysChosen()), to };
}
/** “in the last 30 days”; `ai`: the days AI Attribution shows, which can be fewer. */
export function during(ai = false) {
  const f = F();
  if (!f.own) return ai && overMost() ? `in the last ${MOST} days` : named(f.period);
  const from = dayName(ai ? daysShown().from : f.from);
  return ended() ? `from ${from} to ${dayName(ended())}` : `since ${from}`;
}
/** Whether the numbers on screen are those of some projects or people only: “ with these filters”.
 *  A person's page has its own person instead of the chosen ones. */
export const narrowed = () => (F().projects.length || (F().people.length && !S.analytics.route?.startsWith('ai/person/')) ? ' with these filters' : '');
/** The way out of an empty page: a longer period, or without the projects and people. */
export function widen(ai = false) {
  const f = F();
  const at = f.own ? 1 : PERIODS.findIndex(p => p[0] === f.period);
  const next = f.own ? (daysChosen() < 30 ? PERIODS[2] : null) : PERIODS[at + 1];
  return (next ? btn(ai && next[2] > MOST ? `Show the last ${MOST} days` : `Show the ${next[1].toLowerCase()}`, 'an-longer', { data: { id: next[0] } }) : '')
    + (f.projects.length || f.people.length ? btn('Clear filters', 'an-clear') : '');
}

// ---------------------------------------------------------------- the row of filters
const KINDS = {
  projects: { all: 'All projects', many: n => `${n} projects`, label: 'Projects', find: 'Find a project' },
  people: { all: 'Everyone', many: n => `${n} people`, label: 'People', find: 'Name or e-mail' },
};
function chooser(kind) {
  const list = F()[kind];
  const { all, many, label } = KINDS[kind];
  const words = !list.length ? all : list.length === 1 ? list[0].name : many(list.length);
  return `<button type="button" class="btn pick-btn" data-act="an-choose" data-kind="${kind}" aria-haspopup="dialog" aria-label="${esc(`${label}: ${words}`)}"><span>${esc(words)}</span>${icon('chevron-down')}</button>`;
}
const date = (id, label) => `<input class="field an-date" type="date" min="${SINCE}" max="${today()}" value="${exact(F()[id])}" data-act="an-date" data-id="${id}" aria-label="${label}" title="${label}">`;
const SEES = {
  member: 'You see your own usage.', admin: 'You see everyone’s usage.', auditor: 'You see everyone’s usage.',
  project_admin: 'You see everyone in the projects you manage, and your own usage elsewhere.',
};
/** `people: false` on the page of one person. */
export function filterRow({ people = true } = {}) {
  const f = F();
  const set = f.own || f.period !== 'last_30_days' || f.projects.length || (people && f.people.length);
  return `<div class="filters an-filters" role="group" aria-label="Filters">${pick('an-period', 'Period', [...PERIODS.map(p => [p[0], p[1]]), ['own', 'Own dates']], f.own ? 'own' : f.period)}
      ${f.own ? `${date('from', 'Start date, UTC')}<span class="muted">to</span>${date('to', 'End date, UTC')}` : ''}${chooser('projects')}${people && seesOthers() ? chooser('people') : ''}${set ? link('Clear filters', 'an-clear') : ''}
      <span class="grow"></span>${btn('Refresh', 'an-refresh', { ic: 'refresh', title: 'CodeMie’s answers are kept for five minutes. This asks again.' })}</div>
    ${people && SEES[S.account.role] ? `<p class="an-sees">${esc(SEES[S.account.role])}</p>` : ''}`;
}

/** The filter changed: lists start from their top, and everything on screen is asked for anew. */
function change(more) {
  const f = F();
  // Another project may have no such repository: the way down starts again.
  if (more.projects) { S.analytics.path = []; S.analytics.order.framework = ''; }
  Object.assign(f, more);
  rewind();
  updateFiltered();
}
on('an-period', el => {
  if (el.value !== 'own') { change({ period: el.value, own: false }); return; }
  change({ own: true, from: addDays(today(), -daysChosen()), to: '' });
});
/** A date field tells each digit of a year as it is typed: “0002” is no date yet. */
on('an-date', el => { if (!el.value || (isDay(el.value) && el.value >= SINCE)) change({ [el.dataset.id]: el.value }); });
/** A button that goes with its own click hands the keyboard to the first filter. */
const hand = () => document.querySelector('[data-act=an-period]')?.focus({ preventScroll: true });
on('an-longer', el => { change({ period: el.dataset.id, own: false }); hand(); });
on('an-clear', () => { change(noFilter()); hand(); });
on('an-refresh', () => refresh());
/** Only this project or person: a click on a row that names it. The row goes, so the keyboard goes
 *  on from the filter it set. */
export function only(kind, one) {
  change({ [kind]: [one] });
  document.querySelectorAll('[data-act=an-choose]').forEach(b => { if (b.dataset.kind === kind) b.focus({ preventScroll: true }); });
}

// ---------------------------------------------------------------- the menus
/** The most a search answers. */
const ANSWERS = { projects: PROJECTS_MOST, people: 50 };
/** What the open menu offers: `found` by the search `q`; `state`: looking, failed, off or ''. */
const menu = { kind: 'projects', q: '', found: [], state: '', el: null, turn: guard(), typed: resting() };
const same = (a, b) => a.id === b.id || (!!a.email && a.email === b.email);
/** The server takes names in one value and parts them at commas. */
const usable = p => p.id && !String(p.id).includes(',');
const asProject = p => ({ id: p.name, name: p.title || p.name });
const own = () => (S.account.projects ?? []).map(asProject);
/** Projects of others and people come from CodeMie; own projects are known. */
const looks = () => (seesAll() ? menu.q.trim().length >= LETTERS : menu.kind === 'people');
/** The shortest period that holds the chosen days: the list of people takes no dates. */
const covering = () => { const f = F(); return f.own ? (PERIODS.slice(1).find(p => addDays(today(), -p[2]) <= f.from) ?? PERIODS.at(-1))[0] : f.period; };
/** What the list covers or lacks, and how to find who isn't in it. */
function about(kind, q, listed) {
  const { state, found } = menu;
  if (state) return '';
  const people = kind === 'people';
  if (seesAll() && !looks()) return `Type two letters or more to find ${people ? 'people' : 'other projects'}.`;
  const within = people && F().projects.length ? ' in the projects you chose' : '';
  const lately = people && !seesAll() ? ` ${named(covering())}` : '';
  // Of a project that somebody else manages the list has nobody, whoever was active there.
  const unseen = people && S.account.role === 'project_admin' && F().projects.some(p => !S.account.projects?.find(x => x.name === p.id)?.admin);
  const only = unseen ? 'You see people only in the projects you manage.' : '';
  if (!listed && only) return q ? `No person matches. ${only}` : only;
  if (!listed && q) return `No ${people ? 'person' : 'project'} matches${within}${lately}.`;
  if (!listed) return people ? `Nobody was active${within}${lately}.` : 'You are in no project.';
  if (looks() && found.length >= ANSWERS[kind]) return `The first ${ANSWERS[kind]}. ${cutWords(q)}`;
  if (listed > ROWS) return cutWords(q);
  return lately && `Active${within}${lately}.${only && ` ${only}`}`;
}

function rows() {
  const { kind, state } = menu;
  const q = menu.q.trim().toLowerCase();
  const fits = p => !q || `${p.name} ${p.id} ${p.email ?? ''}`.toLowerCase().includes(q);
  const picked = F()[kind];
  // CodeMie's answer to this search counts as it is: it also knows people by a user name that isn't
  // shown. While a new one is on its way, the old one is searched here.
  const found = state === '' && seesAll() ? menu.found : menu.found.filter(fits);
  const all = [...picked.filter(fits)];
  for (const p of [...(kind === 'projects' ? own().filter(fits) : []), ...found]) if (usable(p) && !all.some(x => same(x, p))) all.push(p);
  const row = p => item(p.name || p.email || p.id, 'an-toggle', { many: true, on: picked.some(x => same(x, p)), data: { id: p.id }, note: p.email && p.email !== p.name ? p.email : '' });
  const waits = state === 'looking' ? `<p class="pop-none" role="status">${kind === 'people' ? 'Looking for people…' : 'Looking for more projects…'}</p>` : '';
  const failed = state === 'failed' ? `<p class="pop-none">${kind === 'people' ? 'People' : 'Other projects'} couldn’t be read. ${link('Try again', 'an-look-again')}</p>` : '';
  const off = state === 'off' ? '<p class="pop-none">This list is turned off in your company’s CodeMie.</p>' : '';
  const words = about(kind, q, all.length);
  return `${kind === 'people' || own().length > 7 || seesAll() ? search('an-look', KINDS[kind].find, menu.q) : ''}
    <div class="pop-list">${picked.length && !q ? item(KINDS[kind].all, 'an-all', {}) + SEPARATOR : ''}${all.slice(0, ROWS).map(row).join('')}`
    + `${words && !all.length ? `<p class="pop-none" role="status">${esc(words)}</p>` : ''}${waits}${failed}${off}`
    + `</div>${words && all.length ? `<p class="pop-foot">${esc(words)}</p>` : ''}`;
}
const paint = () => paintMenu(menu.el, rows());
function look(delay) {
  menu.typed.drop();
  const mine = menu.turn.take();
  // The list of people hangs on the feature behind the Insights tab.
  menu.state = menu.kind === 'people' && S.account.features?.insights === false ? 'off' : looks() ? 'looking' : '';
  if (menu.state !== 'looking') { menu.found = []; paint(); return; }
  paint();
  const ask = async () => {
    const [q, f] = [menu.q.trim(), F()];
    const list = await (menu.kind === 'projects' ? call('projects.search', { search: q }).then(l => l.map(asProject))
      : call('analytics.people', { search: q, ...(f.projects.length ? { projects: f.projects.map(p => p.id) } : {}), period: covering() }).then(l => l.map(p => ({ id: p.id || p.email, name: p.name || p.email, email: p.email })))).catch(() => null);
    if (!mine()) return;
    Object.assign(menu, list ? { found: list, state: '' } : { state: 'failed' });
    paint();
  };
  if (delay) menu.typed.set(ask, delay); else ask();
}
export const closeLook = () => { menu.typed.drop(); menu.turn.drop(); };
on('an-choose', el => {
  Object.assign(menu, { kind: el.dataset.kind, q: '', found: [], state: '' });
  menu.el = openMenu(el, rows(), { label: KINDS[menu.kind].label, role: 'dialog', width: 300, onClose() { closeLook(); endFilter(); }, find: { state: () => menu.state, now: menu.typed.now } });
  if (menu.el) look(0);
});
on('an-look', el => { menu.q = el.value; look(250); });
on('an-look-again', () => { menu.el?.querySelector('input')?.focus(); look(0); });
on('an-all', () => { change({ [menu.kind]: [] }); paint(); });
on('an-toggle', el => {
  const { kind, found } = menu;
  const list = F()[kind];
  const one = [...list, ...(kind === 'projects' ? own() : []), ...found].find(p => p.id === el.dataset.id);
  if (!one) return;
  const without = list.filter(p => !same(p, one));
  change({ [kind]: without.length < list.length ? without : [...list, one].slice(-CHOSEN_MOST) });
  // What is chosen moves to the top.
  goAlong(el, '.pop', inMenu);
  paint();
});
