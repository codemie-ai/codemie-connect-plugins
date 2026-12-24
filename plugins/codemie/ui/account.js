// Who is signed in: what a page shows instead of itself when nobody is, the plugin's card in
// Settings, and the project menu, which looks further for an admin or auditor. Connect owns the sign-in: the
// plugin asks for it and never sees a password or the session.
import {
  ask, blank, btn, busy, call, cutWords, esc, exact, face, forget, guard, icon, item, link, on, once, openMenu, paintMenu, pick, redraw, reopen, resting, ROWS, S, search, SEPARATOR, settingsCard, signInEnded, waiting, whenOut,
} from './kit.js';

/** An answer about the account is taken as true for this long. */
const FRESH = 60_000;
const reads = guard();
let asked = null;
let checked = 0;
/** Whose data the pages hold: `{origin, person}`, `person` being a user name or, where the server gives none,
 *  null; or null for nobody's. */
let owner = null;
/** The account as the host half knows it, in one line; null before the first answer. */
let heard = null;

/** Begins with nothing known; called once, when the plugin starts. */
export function startAccount() {
  reads.drop();
  asked = null;
  owner = null;
  heard = null;
  // Signed out elsewhere: the account itself says so, and what the pages hold of that person goes.
  whenOut(read);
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
 *  again; true when that happened. `byUser`: the user just answered Connect's dialog. */
function take(account, byUser = false) {
  const { state, origin, username } = account;
  // Only a user name says who somebody is, and it is one server's own. Who signs in without one may be
  // anybody, so they are never taken for the one before. An ended session may come without one: the same
  // person's, then.
  const person = username || null;
  const isSame = () => origin === owner.origin && (state === 'in' ? person !== null && person === owner.person : person === null || person === owner.person);
  const other = owner !== null && (state === 'out' || !isSame());
  if (other) { forget(); owner = null; }
  if (state === 'in' || (state !== 'out' && person)) owner = { origin, person };
  if (S.account.state === 'in' && state !== 'in') signInEnded();
  S.account = account;
  checked = Date.now();
  // The host half reads the account itself at the start; what changes later it hears from here.
  const now = JSON.stringify([state, origin, owner?.person]);
  if (byUser || (heard !== null && (other || heard !== now))) ask('account').catch(() => {});
  heard = now;
  if (other) reopen(); else redraw();
  return other;
}
/** Connect's dialog ended with another answer: an older one still on its way counts no more. */
async function change(op) {
  const account = await call(op);
  reads.drop();
  asked = null;
  if (!take(account, true)) reopen();
}

export const signInButton = (cls = '') => btn(busy('sign-in') ? 'Waiting for Connect…' : 'Sign in', 'sign-in', { cls: `primary ${cls}`.trim(), disabled: busy('sign-in') });
const again = () => btn('Try again', 'again', { cls: 'primary', ic: 'refresh' });
const mac = () => btn('Skills on this Mac', 'on-this-mac');

/** What a page shows when nobody is signed in or that can't be told; '' when the page can be drawn. The
 *  keyboard goes on from there when it was in what the page showed before. */
export function gate() {
  const { state, fault } = S.account;
  if (state === 'in') return '';
  if (state === 'loading') return waiting('Looking for your CodeMie account…');
  const isGate = true;
  return state === 'trouble' ? trouble(fault, { isGate })
    : state === 'expired' ? blank('lock', 'Your CodeMie sign-in has ended', 'Sign in again to load this page. Nothing you installed is affected.', signInButton() + mac(), { isGate })
      : `${blank('cloud', 'Sign in to use CodeMie here', 'Your assistants, chats and skills live in your company’s CodeMie. Connect opens your browser and asks you to sign in there.', signInButton() + mac(), { isGate })}
    <p class="under">${icon('shield')}The plugin never sees your password or your sign-in.</p>`;
}

const ICONS = { offline: 'cloud', permission: 'lock', not_found: 'search', unavailable: 'minus', slow: 'clock' };
/** A failure as a page's content, with its way on. `back` is `[label, route]` of the page before. */
export function trouble(fault, { back, title, text, isGate } = {}) {
  const ways = (['signed_out', 'expired'].includes(fault.code) ? signInButton() : again())
    + (fault.code === 'offline' ? mac() : '') + (back ? btn(back[0], 'go', { data: { to: back[1] } }) : '');
  return blank(ICONS[fault.code] ?? 'alert', title ?? fault.title, text ?? fault.text, ways, { isGate })
    + (fault.said ? `<p class="under">${esc(fault.said)}</p>` : '');
}

on('sign-in', () => once('sign-in', () => change('account.signIn')));
on('sign-out', () => once('sign-in', () => change('account.signOut')));

/** The address of a page of CodeMie's own: `codemieUrl('assistants', id, 'edit')`. '' when there is
 *  none to open: Connect takes `https:` only, and asks the user before it opens one. */
export const codemieUrl = (...path) => (String(S.account.origin).startsWith('https://') ? `${S.account.origin}/${path.map(encodeURIComponent).join('/')}` : '');
/** A button that opens such a page in the browser. */
export const webLink = (label, title, ...path) => (codemieUrl() ? `<a class="btn" href="${exact(codemieUrl(...path))}" title="${esc(title)}">${icon('external')}<span>${esc(label)}</span></a>` : '');
/** The same as a menu's row; `words` is its second line. */
export const webItem = (label, words, ...path) => (codemieUrl() ? item(label, '', { ic: 'external', note: words, href: codemieUrl(...path) }) : '');

// ---------------------------------------------------------------- the project menu
const titleOf = p => p.title || p.name;
export const projectTitle = name => titleOf(S.account.projects?.find(p => p.name === name) ?? { name });
/** The button that says which project a list is limited to. Its choice runs `project` with
 *  `data-page` and `data-name` ('' for all). */
export const projectButton = (id, value) => `<button type="button" class="btn pick-btn" data-act="pick-project" data-page="${exact(id)}"`
  + ` aria-haspopup="dialog" aria-label="Project: ${esc(value ? projectTitle(value) : 'all projects')}">`
  + `<span>${esc(value ? projectTitle(value) : 'All projects')}</span>${icon('chevron-down')}</button>`;

/** These see every project, so the server looks for those too. */
export const seesAll = () => ['admin', 'auditor'].includes(S.account.role);
/** Their search starts here: an empty one can be the whole company. */
export const LETTERS = 2;
/** The most `projects.search` answers. */
export const PROJECTS_MOST = 20;
/** Own projects first. */
const find = { page: '', q: '', more: [], state: '', el: null, turn: guard(), typed: resting() };
/** What a list lacks, or how to find what isn't in it. */
function about(q, listed) {
  if (find.state) return '';
  if (seesAll() && q.length < LETTERS) return 'Type two letters or more to find other projects.';
  if (!listed) return q ? 'No project matches.' : 'You are in no project.';
  if (find.more.length >= PROJECTS_MOST) return `The first ${PROJECTS_MOST}. ${cutWords(q)}`;
  return listed > ROWS ? cutWords(q) : '';
}
function projectRows() {
  const value = S[find.page]?.project ?? '';
  const q = find.q.trim().toLowerCase();
  const own = (S.account.projects ?? []).filter(p => !q || `${p.name} ${p.title}`.toLowerCase().includes(q));
  const all = [...own, ...find.more.filter(p => !own.some(o => o.name === p.name))];
  const row = (name, label) => item(label, 'project', { on: value === name, data: { page: find.page, name } });
  const words = about(q, all.length);
  return `${(S.account.projects ?? []).length > 7 || seesAll() ? search('find-project', 'Find a project', find.q) : ''}
    <div class="pop-list">${q ? '' : row('', 'All projects') + (all.length ? SEPARATOR : '')}${all.slice(0, ROWS).map(p => row(p.name, titleOf(p))).join('')}${words && !all.length ? `<p class="pop-none" role="status">${words}</p>` : ''}
      ${find.state === 'looking' ? '<p class="pop-none" role="status">Looking for more projects…</p>' : ''}`
      + `${find.state === 'failed' ? `<p class="pop-none">Other projects couldn’t be read. ${link('Try again', 'find-project-again')}</p>` : ''}`
      + `</div>${words && all.length ? `<p class="pop-foot">${words}</p>` : ''}`;
}
const paintProjects = () => paintMenu(find.el, projectRows());
on('pick-project', el => {
  Object.assign(find, { page: el.dataset.page, q: '', more: [], state: '' });
  find.el = openMenu(el, projectRows(), { label: 'Project', role: 'dialog', width: 280, onClose: () => { find.typed.drop(); find.turn.drop(); }, find: { state: () => find.state, now: find.typed.now } });
});
function look() {
  find.typed.drop();
  const mine = find.turn.take();
  const q = find.q.trim();
  find.state = seesAll() && q.length >= LETTERS ? 'looking' : '';
  paintProjects();
  if (!find.state) return;
  find.typed.set(async () => {
    const more = await call('projects.search', { search: q }).catch(() => null);
    if (!mine()) return;
    Object.assign(find, more ? { more, state: '' } : { state: 'failed' });
    paintProjects();
  }, 250);
}
on('find-project', el => { find.q = el.value; find.more = []; look(); });
on('find-project-again', () => { find.el?.querySelector('input')?.focus(); look(); });

// ---------------------------------------------------------------- Settings
const ROLES = { member: 'Member', project_admin: 'Project admin', auditor: 'Auditor', admin: 'Admin' };
const STEPS = [['hidden', 'Hidden: only the answer'], ['summary', 'Summary: one line that opens'], ['full', 'Full: every step of the newest answers']];
/** Reads the plugin's settings from its host half. */
async function loadSettings() {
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
  const list = [...S.main.offered];
  if (chosen && !list.some(a => a.id === chosen)) list.unshift({ id: chosen, name: S.main.name ?? 'The one you chose' });
  return [['', 'The one you used last'], ...list.map(a => [a.id, a.name || 'Untitled'])];
}
const offers = guard();
/** Reads them each time the card opens: a star may have changed. */
async function offer() {
  const mine = offers.take();
  const s = S.main;
  if (!(await ready()) || !mine()) return;
  try {
    const { items } = await call('assistants.list', { scope: starred() ? 'favorites' : 'project' });
    const chosen = S.settings.assistant;
    const name = chosen && !items.some(a => a.id === chosen) ? (await call('assistants.get', { id: chosen }).catch(() => null))?.name ?? null : null;
    if (mine()) Object.assign(s, { offered: items, name, failed: false });
  } catch {
    if (mine()) s.failed = true;
  }
  if (mine()) redraw();
}
const starred = () => S.account.features?.favorites !== false;

function accountRow() {
  const { state, name, role, origin, fault } = S.account;
  const where = origin ? origin.replace(/^https?:\/\//, '') : '';
  if (state === 'loading') return '<div class="set-line" role="status"><span class="spin"></span><p>Looking for your CodeMie account…</p></div>';
  if (state === 'trouble') return `<div class="set-line">${icon('alert')}<div class="grow"><b>${esc(fault.title)}</b><p>${esc(fault.text)}</p></div>${btn('Try again', 'again')}</div>`;
  if (state !== 'in') return `<div class="set-line">${icon('lock')}`
    + `<div class="grow"><b>${state === 'expired' ? 'Your CodeMie sign-in has ended' : 'Not signed in'}</b><p>${esc(where || 'Connect opens your browser and asks you to sign in there.')}</p></div>`
    + `${signInButton()}</div>`;
  return `<div class="set-line">${face(name, { round: true })}<div class="grow"><b>${esc(name || 'Signed in')}</b><p>${esc([ROLES[role], where].filter(Boolean).join(' · '))}</p></div>${btn('Sign out', 'sign-out', { disabled: busy('sign-in') })}</div>`;
}

/** The plugin's card in Settings → Plugins → CodeMie; Connect draws the two notices' switches under it. */
export const addSettings = () => settingsCard('main', {
  settings: [{ key: 'assistant', draw: false }, { key: 'steps', draw: false }, 'notify', 'budget'],
  changed: () => loadSettings(),
  state: () => ({ offered: [], name: null, failed: false }), open: offer, close: () => offers.drop(),
  view() {
    const { failed } = S.main;
    const words = ['out', 'expired'].includes(S.account.state) ? 'Sign in to see your assistants here.'
      : failed ? `${starred() ? 'Your favorites' : 'Your projects’ assistants'} couldn’t be read. ${link('Try again', 'again')}`
      : starred() ? 'Your favorite assistants are listed here.' : 'Assistants of your projects are listed here.';
    return `<section class="cmx set" tabindex="-1" aria-label="CodeMie">
      <div class="panel">${accountRow()}</div>
      <div class="panel">
        <div class="set-line"><div class="grow"><b>Start a new chat with</b><p>${words}</p></div>${pick('setting', 'Start a new chat with', choices(), S.settings.assistant, { key: 'assistant' })}</div>
        <div class="set-line"><div class="grow"><b>What an assistant did before it answered</b><p>The tools it used, in the chat above its answer.</p></div>`
        + `${pick('setting', 'What an assistant did before it answered', STEPS, S.settings.steps, { key: 'steps' })}</div>
      </div></section>`;
  },
});
