// The filters of Analytics: a period or own dates, projects, people. Who may choose what follows
// the account: a member has only their own use, in their own projects; a project admin the people of
// theirs; an admin looks in all of CodeMie. The server decides again whose numbers it gives.
import {
  btn, call, esc, guard, icon, item, link, on, openMenu, paintMenu, pick, S, search, SEPARATOR,
} from './kit.js';
import { addDays, dayName, daysBetween, isDay, today } from './figures.js';
import { rewind } from './grid.js';
import { refresh, update } from './reports.js';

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
export const seesOthers = () => ['admin', 'project_admin'].includes(S.account.role);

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
const daysChosen = () => { const f = F(); return f.own ? daysBetween(f.from, f.to || today()) + 1 : PERIODS.find(p => p[0] === f.period)[2]; };
export const overMost = () => daysChosen() > MOST;
/** The first and the last day AI Attribution shows. */
export function daysShown() {
  const f = F();
  const to = f.own && f.to && f.to < today() ? f.to : today();
  const from = f.own ? f.from : addDays(to, -daysChosen());
  return { from: overMost() ? addDays(to, -MOST) : from, to };
}
/** “in the last 30 days”; `ai`: as AI Attribution shows it. */
export function during(ai = false) {
  const f = F();
  if (f.own) return f.to ? `from ${dayName(f.from)} to ${dayName(f.to)}` : `since ${dayName(f.from)}`;
  return ai && overMost() ? `in the last ${MOST} days` : `in the ${PERIODS.find(p => p[0] === f.period)[1].toLowerCase()}`;
}
/** The way out of an empty page: a longer period, or without the projects and people. */
export function widen(ai = false) {
  const f = F();
  const at = f.own ? 1 : PERIODS.findIndex(p => p[0] === f.period);
  const next = f.own ? (daysChosen() < 30 ? PERIODS[2] : null) : PERIODS[at + 1];
  return (next ? btn(ai && next[2] > MOST ? `Show the last ${MOST} days` : `Show the ${next[1].toLowerCase()}`, 'an-longer', { data: { id: next[0] } }) : '')
    + (f.projects.length || f.people.length ? btn('Clear all filters', 'an-clear') : '');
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
const date = (id, label) => `<input class="field an-date" type="date" min="${SINCE}" max="${today()}" value="${esc(F()[id])}" data-act="an-date" data-id="${id}" aria-label="${label}" title="${label}">`;
const SEES = {
  member: 'You see your own usage.', admin: 'You see everyone’s usage.',
  project_admin: 'You see everyone in the projects you manage, and your own usage elsewhere.',
};
/** `people: false` on the page of one person. */
export function filterRow({ people = true } = {}) {
  const f = F();
  const set = f.own || f.period !== 'last_30_days' || f.projects.length || (people && f.people.length);
  return `<div class="filters an-filters" role="group" aria-label="Filters">${pick('an-period', 'Period', [...PERIODS.map(p => [p[0], p[1]]), ['own', 'Own dates']], f.own ? 'own' : f.period)}
      ${f.own ? `${date('from', 'Start date, UTC')}<span class="faint">to</span>${date('to', 'End date, UTC')}` : ''}${chooser('projects')}${people && seesOthers() ? chooser('people') : ''}${set ? link('Clear all filters', 'an-clear') : ''}
      <span class="grow"></span>${btn('Refresh', 'an-refresh', { ic: 'refresh', title: 'CodeMie’s answers are kept for five minutes. This asks again.' })}</div>
    ${people ? `<p class="an-sees">${esc(SEES[S.account.role] ?? '')}</p>` : ''}`;
}

/** The filter changed: lists start from their top, and everything on screen is asked for anew. */
function change(more) {
  const f = F();
  // Another project may have no such repository: the way down starts again.
  if (more.projects) { S.analytics.path = []; S.analytics.order.framework = ''; }
  Object.assign(f, more);
  rewind();
  update();
}
on('an-period', el => {
  if (el.value !== 'own') { change({ period: el.value, own: false }); return; }
  const { from } = daysShown();
  change({ own: true, from, to: '' });
});
/** A date field tells each digit of a year as it is typed: “0002” is no date yet. */
on('an-date', el => { if (!el.value || (isDay(el.value) && el.value >= SINCE)) change({ [el.dataset.id]: el.value }); });
/** A button that goes with its own click hands the keyboard to the first filter. */
const hand = () => document.querySelector('[data-act=an-period]')?.focus({ preventScroll: true });
on('an-longer', el => { change({ period: el.dataset.id, own: false }); hand(); });
on('an-clear', () => { change(noFilter()); hand(); });
on('an-refresh', () => refresh());
/** Only this project or person: a click on a row that names it. */
export const only = (kind, one) => change({ [kind]: [one] });

// ---------------------------------------------------------------- the menus
/** What the open menu offers: `found` by the search `q`; `state`: looking, failed or ''. */
const menu = { kind: 'projects', q: '', found: [], state: '', el: null, turn: guard(), timer: null };
const same = (a, b) => a.id === b.id || (!!a.email && a.email === b.email);
/** The server takes names in one value and parts them at commas. */
const usable = p => p.id && !String(p.id).includes(',');
const asProject = p => ({ id: p.name, name: p.title || p.name });
const own = () => (S.account.projects ?? []).map(asProject);
/** Projects of others and people come from CodeMie; own projects are known. */
const looks = () => menu.kind === 'people' || (S.account.role === 'admin' && !!menu.q.trim());

function rows() {
  const { kind, state } = menu;
  const q = menu.q.trim().toLowerCase();
  const fits = p => !q || `${p.name} ${p.id} ${p.email ?? ''}`.toLowerCase().includes(q);
  const picked = F()[kind];
  // An admin's search also knows people by a user name that isn't shown; the others' is done here.
  const found = kind === 'people' && S.account.role === 'admin' ? menu.found : menu.found.filter(fits);
  const all = [...picked.filter(fits)];
  for (const p of [...(kind === 'projects' ? own().filter(fits) : []), ...found]) if (usable(p) && !all.some(x => same(x, p))) all.push(p);
  const row = p => item(p.name || p.email || p.id, 'an-toggle', { many: true, on: picked.some(x => same(x, p)), data: { id: p.id }, note: p.email && p.email !== p.name ? p.email : '' });
  const waits = state === 'looking' ? `<p class="pop-none">${kind === 'people' ? 'Looking for people…' : 'Looking for more projects…'}</p>` : '';
  const failed = state === 'failed' ? `<p class="pop-none">${kind === 'people' ? 'People' : 'Other projects'} couldn’t be read. ${link('Try again', 'an-look-again')}</p>` : '';
  const none = !all.length && !state ? `<p class="pop-none">${q ? 'Nothing by that name.' : kind === 'people' ? 'Nobody was active in this period.' : 'You are in no project.'}</p>` : '';
  const hint = kind === 'projects' && S.account.role === 'admin' && !q ? '<p class="pop-none">Type a name to find other projects.</p>' : '';
  return `${kind === 'people' || own().length > 7 || S.account.role === 'admin' ? search('an-look', KINDS[kind].find, menu.q) : ''}
    <div class="pop-list">${picked.length && !q ? item(KINDS[kind].all, 'an-all', {}) + SEPARATOR : ''}${all.slice(0, 100).map(row).join('')}${none}${hint}${waits}${failed}</div>`;
}
const paint = () => paintMenu(menu.el, rows());
function look(delay) {
  clearTimeout(menu.timer);
  const mine = menu.turn.take();
  menu.state = looks() ? 'looking' : '';
  if (!menu.state) { paint(); return; }
  paint();
  const ask = async () => {
    const [q, f] = [menu.q.trim(), F()];
    const list = await (menu.kind === 'projects' ? call('projects.search', { search: q }).then(l => l.map(asProject))
      : call('analytics.people', { search: q, ...(f.projects.length ? { projects: f.projects.map(p => p.id) } : {}), ...(f.own ? {} : { period: f.period }) }).then(l => l.map(p => ({ id: p.id || p.email, name: p.name || p.email, email: p.email })))).catch(() => null);
    if (!mine()) return;
    Object.assign(menu, list ? { found: list, state: '' } : { state: 'failed' });
    paint();
  };
  if (delay) menu.timer = setTimeout(ask, delay); else ask();
}
export const closeLook = () => { clearTimeout(menu.timer); menu.turn.drop(); };
on('an-choose', el => {
  Object.assign(menu, { kind: el.dataset.kind, q: '', found: [], state: '' });
  menu.el = openMenu(el, rows(), { label: KINDS[menu.kind].label, role: 'dialog', width: 300, onClose: closeLook });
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
  paint();
});
