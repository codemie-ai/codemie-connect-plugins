// Who is signed in: what a page shows instead of itself when nobody is, the plugin's part of
// Settings, and the project menu, which looks further for an admin. Connect owns the sign-in: the
// plugin asks for it and never sees a password or the session.
import {
  ask, blank, btn, busy, call, esc, face, forget, guard, icon, item, on, once, openMenu, paintMenu, pick, redraw, reopen, S, search, SEPARATOR, waiting,
} from './kit.js';

/** An answer about the account is taken as true for this long. */
const FRESH = 60_000;
const reads = guard();
let asked = null;
let checked = 0;
let offered = null;

/** Begins with nothing known; called once, when the plugin starts. */
export function startAccount() {
  reads.drop();
  asked = null;
  offered = null;
  loadSettings();
}
/** Reads the account when it isn't known or a minute old; true when somebody is signed in. */
export async function ready() {
  if (S.account.state !== 'in') return read();
  if (Date.now() - checked > FRESH) read();
  return true;
}
function read() {
  if (asked) return asked;
  if (S.account.state === 'trouble') { S.account = { ...S.account, state: 'loading' }; redraw(); }
  const mine = reads.take();
  const isIn = () => S.account.state === 'in';
  const done = call('account.get')
    .then(account => { if (mine()) take(account); }, fault => {
      // What is known stays when it can't be read again.
      if (mine() && !isIn()) { S.account = { ...S.account, state: 'trouble', fault }; redraw(); }
    })
    .then(isIn)
    .finally(() => { if (asked === done) asked = null; });
  asked = done;
  return done;
}
/** The account as Connect told it. Of another account nothing stays, and the page on screen opens
 *  again; true when that happened. */
function take(account) {
  const known = S.account.username ?? null;
  const other = known !== null && (account.username ?? null) !== known;
  if (other) forget();
  S.account = account;
  checked = Date.now();
  if (other) reopen(); else redraw();
  return other;
}
/** Connect's dialog ended with another answer: an older one still on its way counts no more. */
async function change(op) {
  const account = await call(op);
  reads.drop();
  asked = null;
  ask('account').catch(() => {});
  if (!take(account)) reopen();
}

export const signInButton = (cls = '') => btn(busy('sign-in') ? 'Waiting for Connect…' : 'Sign in', 'sign-in', { cls: `primary ${cls}`.trim(), disabled: busy('sign-in') });
const again = () => btn('Try again', 'again', { cls: 'primary', ic: 'refresh' });
const mac = () => btn('Skills on this Mac', 'on-this-mac');

/** What a page shows when nobody is signed in or that can't be told; '' when the page can be drawn. */
export function gate() {
  const { state, fault } = S.account;
  if (state === 'in') return '';
  if (state === 'loading') return waiting('Looking for your CodeMie account…');
  if (state === 'trouble') return trouble(fault);
  if (state === 'expired') return blank('lock', 'Your CodeMie sign-in has ended', 'Sign in again to load this page. Nothing you installed is affected.', signInButton() + mac());
  return `${blank('cloud', 'Sign in to use CodeMie here', 'Your assistants, chats and skills live in your company’s CodeMie. Connect opens your browser and asks you to sign in there.', signInButton())}
    <p class="under">${icon('shield')}The plugin never sees your password or your sign-in.</p>`;
}

const ICONS = { offline: 'cloud', permission: 'lock', not_found: 'search', unavailable: 'minus', slow: 'clock' };
/** A failure as a page's content, with its way on. `back` is `[label, route]` of the page before. */
export function trouble(fault, { back, title, text } = {}) {
  const ways = (['signed_out', 'expired'].includes(fault.code) ? signInButton() : again())
    + (fault.code === 'offline' ? mac() : '') + (back ? btn(back[0], 'go', { data: { to: back[1] } }) : '');
  return blank(ICONS[fault.code] ?? 'alert', title ?? fault.title, text ?? fault.text, ways)
    + (fault.detail && ['bad', 'server', 'limit'].includes(fault.code) ? `<p class="under">${esc(fault.detail)}</p>` : '');
}

on('sign-in', () => once('sign-in', () => change('account.signIn')));
on('sign-out', () => once('sign-in', () => change('account.signOut')));

/** A link to CodeMie in the browser: Connect asks before it opens one, and takes `https:` only. */
export const codemieUrl = () => (String(S.account.origin).startsWith('https://') ? `${S.account.origin}/` : '');
export const webLink = (label, title) => (codemieUrl() ? `<a class="btn" href="${esc(codemieUrl())}" title="${esc(title)}">${icon('external')}<span>${esc(label)}</span></a>` : '');
/** The same as a menu's row. */
export const webItem = (label, words) => (codemieUrl() ? item(label, '', { ic: 'external', note: words, href: codemieUrl() }) : '');

// ---------------------------------------------------------------- the project menu
const titleOf = p => p.title || p.name;
export const projectTitle = name => titleOf(S.account.projects?.find(p => p.name === name) ?? { name });
/** The button that says which project a list is limited to. Its choice runs `project` with
 *  `data-page` and `data-name` ('' for all). */
export const projectButton = (id, value) => `<button type="button" class="btn pick-btn" data-act="pick-project" data-page="${esc(id)}" aria-haspopup="dialog" aria-label="Project: ${esc(value ? projectTitle(value) : 'all projects')}"><span>${esc(value ? projectTitle(value) : 'All projects')}</span>${icon('chevron-down')}</button>`;

/** Own projects first; an admin sees every project, so the server looks for those too. */
const find = { page: '', q: '', more: [], turn: guard(), timer: null };
function projectRows() {
  const value = S[find.page]?.project ?? '';
  const q = find.q.trim().toLowerCase();
  const own = (S.account.projects ?? []).filter(p => !q || `${p.name} ${p.title}`.toLowerCase().includes(q));
  const all = [...own, ...find.more.filter(p => !own.some(o => o.name === p.name))];
  const row = (name, label) => item(label, 'project', { on: value === name, data: { page: find.page, name } });
  return `${(S.account.projects ?? []).length > 7 || S.account.role === 'admin' ? search('find-project', 'Find a project', find.q) : ''}
    <div class="pop-list">${q ? '' : row('', 'All projects') + (all.length ? SEPARATOR : '')}${all.slice(0, 100).map(p => row(p.name, titleOf(p))).join('')}${q && !all.length ? '<p class="pop-none">No project by that name.</p>' : ''}</div>`;
}
on('pick-project', el => {
  Object.assign(find, { page: el.dataset.page, q: '', more: [] });
  openMenu(el, projectRows(), { label: 'Project', role: 'dialog', width: 280 });
});
on('find-project', el => {
  find.q = el.value;
  find.more = [];
  paintMenu(projectRows());
  clearTimeout(find.timer);
  const mine = find.turn.take();
  if (S.account.role !== 'admin' || !find.q.trim()) return;
  find.timer = setTimeout(async () => {
    const more = await call('projects.search', { search: find.q.trim() }).catch(() => []);
    if (mine()) { find.more = more; paintMenu(projectRows()); }
  }, 250);
});

// ---------------------------------------------------------------- Settings
const ROLES = { member: 'Member', project_admin: 'Project admin', admin: 'Admin' };
const STEPS = [['hidden', 'Hidden: only the answer'], ['summary', 'Summary: one line that opens'], ['full', 'Full: every step']];
/** Reads the plugin's settings from its host half. */
export async function loadSettings() {
  Object.assign(S.settings, await ask('settings').catch(() => ({})));
  redraw();
}
on('setting', async el => {
  const { key } = el.dataset;
  const was = S.settings[key];
  S.settings[key] = el.value;
  try {
    Object.assign(S.settings, await ask('set', { key, value: el.value }));
  } catch (e) {
    S.settings[key] = was;
    throw e;
  } finally {
    redraw();
  }
});

/** The assistants a new chat may start with: the favorites, and the one chosen now. */
function choices() {
  const chosen = S.settings.assistant;
  const list = [...(offered?.list ?? [])];
  if (chosen && !list.some(a => a.id === chosen)) list.unshift({ id: chosen, name: offered?.name ?? 'The one you chose' });
  return [['', 'The one you used last'], ...list.map(a => [a.id, a.name || 'Untitled'])];
}
async function offer() {
  offered = { of: S.account, list: [], name: null };
  const mine = offered;
  const { items } = await call('assistants.list', S.account.features?.favorites ? { scope: 'favorites' } : { scope: 'project' }).catch(() => ({ items: [] }));
  mine.list = items;
  const chosen = S.settings.assistant;
  if (chosen && !items.some(a => a.id === chosen)) mine.name = (await call('assistants.get', { id: chosen }).catch(() => null))?.name;
  redraw();
}

function accountRow() {
  const { state, name, role, origin, fault } = S.account;
  const where = origin ? origin.replace(/^https?:\/\//, '') : '';
  if (state === 'loading') return waiting('Looking for your CodeMie account…');
  if (state === 'trouble') return `<div class="set-line">${icon('alert')}<div class="grow"><b>${esc(fault.title)}</b><p>${esc(fault.text)}</p></div>${btn('Try again', 'account-again')}</div>`;
  if (state !== 'in') return `<div class="set-line">${icon('lock')}<div class="grow"><b>${state === 'expired' ? 'Your sign-in has ended' : 'Not signed in'}</b><p>${esc(where || 'Connect opens your browser and asks you to sign in there.')}</p></div>${signInButton()}</div>`;
  return `<div class="set-line">${face(name, { round: true })}<div class="grow"><b>${esc(name || 'Signed in')}</b><p>${esc([ROLES[role], where].filter(Boolean).join(' · '))}</p></div>${btn('Sign out', 'sign-out', { disabled: busy('sign-in') })}</div>`;
}
on('account-again', () => { S.account = { ...S.account, state: 'loading' }; redraw(); return read(); });

/** The plugin's part of Connect's Settings; Connect draws the two notices' switches under it. */
export const settingsSection = {
  id: 'main', label: 'Account and chat', settings: [{ key: 'assistant', draw: false }, { key: 'steps', draw: false }, 'notify', 'budget'], settingsAt: 'bottom',
  changed: () => loadSettings(),
  render() {
    if (S.account.state === 'loading') read();
    else if (S.account.state === 'in' && offered?.of?.username !== S.account.username) offer();
    return `<section class="cmx set">
      <div class="panel">${accountRow()}</div>
      <div class="panel">
        <div class="set-line"><div class="grow"><b>Start a new chat with</b><p>${S.account.features?.favorites === false ? 'Assistants of your projects are listed here.' : 'Your favorite assistants are listed here.'}</p></div>${pick('setting', 'Start a new chat with', choices(), S.settings.assistant, { key: 'assistant' })}</div>
        <div class="set-line"><div class="grow"><b>What an assistant did before it answered</b><p>The tools it used, in the chat above its answer.</p></div>${pick('setting', 'What an assistant did before it answered', STEPS, S.settings.steps, { key: 'steps' })}</div>
      </div></section>`;
  },
};
