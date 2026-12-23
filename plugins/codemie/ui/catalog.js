// Assistants and Skills: the two lists, their tabs, filters, search and cards. What one of them
// shows when it is opened is in details.js, and “On this Mac” in installed.js.
import {
  atEnd, blank, btn, busy, call, closeMenu, esc, face, frame, go, guard, handOn, heading, isLast, link, mark, note, newIn, on, once, page, pick, prose, redraw, resting, S, search, stat, tabPanel, tabs, tag, told,
} from './kit.js';
import { gate, projectButton, projectTitle, ready, trouble, webLink } from './account.js';
import { newChat } from './draft.js';
import { assistantDetail, by, closeOne, openOne, skillDetail, star } from './details.js';
import { installButton, installedTab, loadInstalled, placesOf } from './installed.js';

/** A list is read again after this long, with the old one on screen meanwhile. */
const FRESH = 60_000;
const TYPING = 300;
const turns = { assistants: guard(), skills: guard() };
const typed = { assistants: resting(), skills: resting() };
const emptyList = () => ({ items: [], page: 0, isLast: true, total: null, state: 'idle', scope: '', key: '', at: 0, fault: null });
const fresh = () => ({ tab: 'project', q: '', project: '', category: '', sort: 'usage', list: emptyList(), categories: [], one: null });

const WORDS = {
  assistants: {
    title: 'Assistants', intro: 'The ones your projects share and the ones published for everyone.', find: 'Search assistants', none: 'No assistant matches',
    empty: 'No assistants here yet', add: 'New assistant',
  },
  skills: {
    title: 'Skills', intro: 'Use a skill in a chat, or install it for the coding agent you work with.', find: 'Search skills', none: 'No skill matches',
    empty: 'No skills here yet', add: 'New skill',
  },
};

// ---------------------------------------------------------------- reading
function question(id) {
  const s = S[id];
  const market = s.tab === 'marketplace';
  return {
    scope: s.tab, ...(s.q.trim() ? { search: s.q.trim() } : {}), ...(s.project && !market ? { project: s.project } : {}),
    ...(s.category ? { category: s.category } : {}), ...(market && id === 'assistants' ? { sort: s.sort } : {}),
  };
}
async function load(id, { more = false } = {}) {
  const { list } = S[id];
  const ask = question(id);
  const key = JSON.stringify(ask);
  const mine = turns[id].take();
  // Another tab starts empty; another filter keeps the old cards, dimmed, until its answer is in.
  const other = key !== list.key;
  if (ask.scope !== list.scope) Object.assign(list, emptyList());
  Object.assign(list, { key, scope: ask.scope, state: more ? 'more' : 'loading', failed: more ? 'more' : 'all', fault: null });
  redraw();
  try {
    const got = await call(`${id}.list`, { ...ask, page: more ? list.page + 1 : 0 });
    if (!mine()) return;
    // The server's list may have moved between two pages: nothing is shown twice.
    const had = new Set(more ? list.items.map(x => x.id) : []);
    Object.assign(list, { items: [...(more ? list.items : []), ...got.items.filter(x => !had.has(x.id))], page: got.page, isLast: isLast(got), total: got.total, state: 'ready', at: Date.now() });
  } catch (fault) {
    if (!mine()) return;
    Object.assign(list, { state: 'error', fault }, other ? { items: [], total: null } : {});
  }
  redraw();
}
async function loadCategories(id) {
  if (S[id].categories.length) return;
  const s = S[id];
  s.categories = await call(`${id}.categories`).catch(() => []);
  redraw();
}

function open(id) {
  return async route => {
    const mine = turns[id].take();
    typed[id].drop();
    const s = S[id];
    if (!(await ready())) {
      // What is on this Mac needs nobody signed in.
      if (id === 'skills' && !route && S.skills.tab === 'installed') loadInstalled();
      return;
    }
    if (!mine() || S[id] !== s) return;
    if (id === 'skills') loadInstalled({ check: !route && s.tab === 'installed' });
    else if (route && !S.skills.installed.items) loadInstalled();
    if (route) { openOne(id, route); return; }
    closeOne(id);
    if (s.tab === 'installed') return;
    loadCategories(id);
    if (s.list.state !== 'ready' || s.list.key !== JSON.stringify(question(id)) || Date.now() - s.list.at > FRESH) load(id);
  };
}
function close(id) {
  return () => {
    turns[id].drop();
    typed[id].drop();
    closeOne(id);
    const { list } = S[id];
    if (list.state !== 'ready') Object.assign(list, { state: 'idle', fault: null });
  };
}

// ---------------------------------------------------------------- cards
const card = (id, x, face_, foot) => `<article class="card"><div class="card-top">${face_}`
  + `<div class="grow"><button type="button" class="card-title" data-act="open" data-page="${id}" data-id="${esc(x.id)}"><span>${esc(x.name || 'Untitled')}</span></button>${by(x.by)}</div>`
  + `${star(id, x, 'sm')}</div>
  <p class="card-about">${esc(prose(x.about))}</p><div class="card-foot">${foot}</div></article>`;

const CARD = {
  assistants(a) {
    const market = S.assistants.tab === 'marketplace';
    const left = market ? stat('thumb-up', a.likes, 'Likes') + stat('people', a.users, 'People who use it')
      : (a.project ? tag(projectTitle(a.project)) : '') + (a.shared === false && !a.global ? tag('Only you', '', 'lock') : '');
    return card('assistants', a, face(a.name, { id: a.id }), `${left}<span class="grow"></span>${btn('Chat', 'chat-with', { ic: 'chat', cls: 'sm', data: { id: a.id } })}`);
  },
  skills(s) {
    const here = placesOf('skill', s.id);
    const state = here.some(i => i.state === 'update') ? tag('Update ready', 'warn') : here.length ? tag('Installed', 'ok') : '';
    return card('skills', s, mark('skill'), `${stat('thumb-up', s.likes, 'Likes')}${stat('chat', s.usedBy, 'Assistants that use it')}${state}<span class="grow"></span>${installButton(s.id, here.length ? 'Install elsewhere…' : 'Install…', 'sm')}`);
  },
};

const waitingCards = () => `<div class="cards" role="status" aria-label="Loading">${'<div class="card wait"><i></i><i></i><i></i></div>'.repeat(6)}</div>`;
function cardList(id) {
  const s = S[id];
  const { items, state, fault, failed, total, isLast: whole } = s.list;
  if (!items.length) {
    if (state === 'error') return trouble(fault);
    if (state !== 'ready') return waitingCards();
    const words = WORDS[id];
    // A project is chosen for the user's own ones: the Marketplace isn't asked for it.
    if (s.q.trim() || (s.project && s.tab !== 'marketplace') || s.category) return blank('search', words.none, 'Try fewer filters or another word.', btn('Clear filters', 'clear', { data: { page: id } }));
    if (s.tab === 'favorites') return blank('star', 'No favorites yet', `Press the star on ${id === 'skills' ? 'a skill' : 'an assistant'} to keep it here.`);
    return blank(id === 'skills' ? 'skill' : 'chat', words.empty,
      s.tab === 'project' ? 'Nobody shared one with your projects. Look in the Marketplace.' : 'Nobody published one yet.',
      s.tab === 'project' ? btn('Marketplace', 'tab', { data: { page: id, id: 'marketplace' } }) : '');
  }
  return `<div class="cards"${state === 'loading' ? ' aria-busy="true"' : ''}>${items.map(CARD[id]).join('')}</div>
    ${state === 'error' ? note('warn', 'alert', `<b>${esc(fault.title)}.</b> ${esc(fault.text)} ${failed === 'more' ? '' : link('Try again', 'again')}`) : ''}
    ${whole || state === 'loading' ? '' : `<div class="more">${btn(state === 'more' ? 'Loading…' : 'Show more', 'more', { data: { page: id }, disabled: state === 'more' })}<span class="muted">${esc(`${items.length} of ${total ?? 'many'}`)}</span></div>`}`;
}

// ---------------------------------------------------------------- the page
function listPage(id) {
  const s = S[id];
  const words = WORDS[id];
  const mac = s.tab === 'installed';
  const top = heading(words.title, words.intro, webLink(words.add, 'Opens CodeMie in your browser', id, 'new'));
  const all = [['project', 'My projects'], ['marketplace', 'Marketplace'], ...(S.account.features?.favorites === false ? [] : [['favorites', 'Favorites']]), ...(id === 'skills' ? [['installed', 'On this Mac']] : [])]
    .map(([tab, label]) => [tab, label, tab === 'installed' ? S.skills.installed.items?.length : tab === s.tab ? s.list.total : null]);
  const bar = tabs('tab', words.title, all, s.tab, { page: id });
  const closed = gate();
  const shown = html => tabPanel('tab', s.tab, html);
  if (mac) return frame(`${top}${bar}${shown(installedTab())}`);
  // What is on this Mac stays in reach with nobody signed in.
  if (closed) return frame(`${top}${id === 'skills' ? bar + shown(closed) : closed}`);
  return frame(`${top}${bar}${shown(`<div class="filters">${search('find', words.find, s.q, { page: id })}
      ${s.tab === 'marketplace' ? '' : projectButton(id, s.project)}
      ${s.categories.length ? pick('filter', 'Category', [['', 'All categories'], ...s.categories.map(c => [c.id, c.name || c.id])], s.category, { page: id, name: 'category' }) : ''}
      ${s.tab === 'marketplace' && id === 'assistants' ? pick('filter', 'Order', [['usage', 'Most used'], ['name', 'Name']], s.sort, { page: id, name: 'sort' }) : ''}
    </div>
    ${cardList(id)}`)}`);
}
const view = (id, detail) => route => (route ? frame(gate() || detail()) : listPage(id));

export function addAssistants() {
  page('assistants', { label: 'Assistants', state: fresh, view: view('assistants', assistantDetail), open: open('assistants'), close: close('assistants') });
  atEnd(typed.assistants.drop);
}
export function addSkills() {
  page('skills', {
    label: 'Skills', view: view('skills', skillDetail), open: open('skills'), close: close('skills'),
    // “On this Mac” is the computer's, whoever signs in or out.
    state: was => ({ ...fresh(), tab: was?.tab === 'installed' ? 'installed' : 'project', installed: { items: null, state: 'idle', fault: null } }),
  });
  atEnd(typed.skills.drop);
}

// ---------------------------------------------------------------- what a click does
const again = id => open(id)('');
// A button that goes with its own click hands the keyboard on: to the tab it chose, or the search.
on('tab', el => {
  const { page: id, id: tab } = el.dataset;
  S[id].tab = tab;
  if (el.getAttribute('role') !== 'tab') document.querySelector(`.cmx [role=tab][data-id=${tab}]`)?.focus({ preventScroll: true });
  redraw();
  return again(id);
});
on('filter', el => { S[el.dataset.page][el.dataset.name] = el.value; return again(el.dataset.page); });
on('project', el => { closeMenu(true); S[el.dataset.page].project = el.dataset.name; redraw(); return again(el.dataset.page); });
on('clear', el => {
  Object.assign(S[el.dataset.page], { q: '', project: '', category: '' });
  const field = document.querySelector('.cmx [data-input=find]');
  // A redraw leaves the words of the field that has the focus.
  if (field) { field.value = ''; field.focus({ preventScroll: true }); }
  return again(el.dataset.page);
});
on('more', el => {
  // The button is drawn anew under the note of a failure, and goes with the last page.
  const fresh = newIn('.cmx .card-title');
  handOn(el, () => document.querySelector('.cmx [data-act=more]') ?? fresh() ?? document.querySelector('.cmx [data-input=find]'));
  return load(el.dataset.page, { more: true });
});
on('find', el => {
  const id = el.dataset.page;
  S[id].q = el.value;
  typed[id].set(() => load(id), TYPING);
});
on('open', el => go(`${el.dataset.page}/${el.dataset.id}`));
on('chat-with', el => newChat({ assistant: el.dataset.id }));

/** The star turns at once, and back when CodeMie refuses. */
on('fav', async el => {
  const { page: id, id: which } = el.dataset;
  const all = [...S[id].list.items, ...(S[id].one?.item ? [S[id].one.item] : [])].filter(x => x.id === which);
  if (!all.length || busy(`fav:${which}`)) return;
  const want = !all[0].favorite;
  const set = value => { for (const x of all) x.favorite = value; redraw(); };
  set(want);
  await once(`fav:${which}`, () => call(`${id}.favorite`, { id: which, on: want })).catch(e => { set(!want); told(e); });
});
