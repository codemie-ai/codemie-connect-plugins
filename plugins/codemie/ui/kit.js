// What every page of the plugin stands on: its state, its pages, one listener for clicks, calls to
// CodeMie with their errors in words, the menu, the sheet and the clipboard. `start(ctx)` begins
// it; nothing here touches the document before that, so the pages can be tested as text.
import { esc, ibtn, prose } from './parts.js';

export * from './parts.js';

/** The plugin's state. `S.account`, `S.settings` and `S.draft` are shared; a page's own is `S[id]`.
 *  Set in place: everything of it goes when another account signs in. */
export const S = {};

let ctx = null;
const pages = new Map();
const handlers = new Map();
/** The page on screen, as `{id, route, top}` (`top`: where it is scrolled to); null while Connect
 *  shows something else. */
let here = null;
let moved = false;
/** The new page's title still has to get the focus: `{had}`, the element that had it before. */
let title = null;
/** Who gets the focus once the element that has it has gone: `{had, was, to}`, see `handOn`. */
let heir = null;
const scrolled = new Map();
const hasPage = () => typeof document !== 'undefined';

// ---------------------------------------------------------------- pages
/**
 * A page of the plugin in Connect's sidebar.
 *   label            its name there
 *   state(was)       its own state at the start, kept in `S[id]`; `was`: the one before, when
 *                    another account signed in
 *   view(route)      its HTML from the state; called at each redraw, so it only reads
 *   open(route)      it came on screen, or its route changed: load what is missing
 *   close()          it left the screen: drop what runs, stop timers
 *   after(main)      after a redraw, with the element that holds it
 *   editing()        true while a redraw would disturb it
 *   badge()          a count or a mark beside its name
 */
export function page(id, def) {
  ctx.activities.add({ ...drawn(id, def), ...(def.editing ? { editing: def.editing } : {}), ...(def.badge ? { badge: def.badge } : {}) });
}
/** A section of the plugin's in Connect's Settings: as `page`, without a route, with Connect's
 *  own `settings`, `settingsAt` and `changed(key)`. */
export function section(id, { settings, settingsAt, changed, ...def }) {
  ctx.settings.section({ ...drawn(id, { ...def, section: true }), settings, settingsAt, changed });
}
function drawn(id, def) {
  S[id] = def.state?.() ?? {};
  pages.set(id, def);
  return { id, label: def.label, render: () => show(id), after: main => { settled(main); def.after?.(main); } };
}

function show(id) {
  const def = pages.get(id);
  const route = def.section ? '' : String(ctx.where().route || '');
  if (here?.id !== id || here.route !== route) {
    const left = here;
    remember();
    here = { id, route, top: 0 };
    moved = true;
    closeMenu();
    if (left && left.id !== id) pages.get(left.id)?.close?.();
    def.open?.(route);
  }
  return def.view(route);
}

/** The page left the screen: its `close()` runs once. */
export function leave() {
  if (!here) return;
  const left = here;
  remember();
  here = null;
  title = null;
  heir = null;
  closeMenu();
  pages.get(left.id)?.close?.();
}

/** Runs the shown page's `open` again, after a sign-in or a “Try again”. The button that asked for
 *  it mostly goes: the keyboard goes on from the page's title then, in Settings from the section. */
export function reopen() {
  if (here) {
    if (hasPage()) handOn(document.activeElement, () => document.querySelector('.cmx h1[tabindex],.cmx.set'));
    pages.get(here.id).open?.(here.route);
  }
  redraw();
}
/** Every page's state as at the start: nothing of one account stays for the next. */
export function forget() {
  for (const [id, def] of pages) { def.close?.(); S[id] = def.state?.(S[id]) ?? {}; }
  Object.assign(S, { draft: null, icons: null, diagrams: null });
}
/** Draws the page on screen again, soon; only what differs is changed in it. */
export const redraw = () => ctx.render();
/** Draws `html` in the elements `selector` finds, at once, and leaves the rest of the page alone. */
export function paint(selector, html) {
  const el = hasPage() && document.querySelector(selector);
  if (!el) return;
  ctx.ui.patch(el, html);
  moor();
  inherit();
  tellDrawn();
}
/** Has `fn` called after the page, a part of it or a menu was drawn. */
export const onDrawn = fn => drawings.push(fn);
const drawings = [];
const tellDrawn = () => { for (const fn of drawings) fn(); };
/** Goes to a page and its route: `go('assistants/as-1')`. Connect does nothing when that is on
 *  screen already, so the page's `open` runs again (but not for `{replace: true}`). */
export function go(route, opts) {
  const same = here && route === (here.route ? `${here.id}/${here.route}` : here.id);
  ctx.go(route, opts);
  if (same && !opts?.replace) reopen();
}

/** Where each page was scrolled to, so “back” finds the place again. It is kept while the page
 *  scrolls: when the page hears that it left, Connect has emptied it already. */
function remember() {
  if (here) scrolled.set(`${here.id}/${here.route}`, here.top);
  if (scrolled.size > 50) scrolled.delete(scrolled.keys().next().value);
}
function settled(main) {
  moor();
  if (!here || !hasPage()) return;
  tellDrawn();
  const now = document.activeElement;
  if (moved) {
    moved = false;
    heir = null;
    here.top = scrolled.get(`${here.id}/${here.route}`) ?? 0;
    if (document.scrollingElement) document.scrollingElement.scrollTop = here.top;
    // The button that led here is gone: the keyboard goes on from the new page's title.
    title = document.hasFocus() && !pages.get(here.id).section && (now === document.body || main.contains(now)) ? { had: now } : null;
  }
  // The title may come with a later answer; who went on by themselves meanwhile stays there.
  if (title && now !== document.body && now !== title.had) title = null;
  // The notice that nobody is signed in stands for a title.
  const h1 = title && main.querySelector('h1[tabindex],.gate');
  if (h1) { title = null; h1.focus({ preventScroll: true }); }
  inherit();
}
/** What a button stands for. Connect draws by position: the same element can be another button later. */
const what = ({ dataset: d }) => JSON.stringify([d.act, d.id, d.name, d.kind, d.key]);
const is = (el, was) => what(el) === was;
/** The button of the list `selector` that stands for `was` now. */
const nowAt = (selector, was) => [...document.querySelectorAll(`${selector} [data-act]`)].find(el => is(el, was)) ?? null;
/** For the button `el` on its click: once it has left the page, or has become another button, the
 *  keyboard goes on from the element `to()` gives. Not when the button never had the keyboard (a
 *  mouse in Safari), nor when the user clicked or went on elsewhere meanwhile. */
export function handOn(el, to) { heir = document.activeElement === el ? { had: el, was: what(el), to } : null; }
/** For a row `el` of the list `selector` that moves: the keyboard goes along, and to `spare()` when the
 *  row has gone. */
export function goAlong(el, selector, spare) {
  const was = what(el);
  handOn(el, () => nowAt(selector, was) ?? spare());
}
/** The same for the row that has the keyboard, before its list is drawn. A button that was pressed has
 *  said already where it goes. */
export function keepRow(selector, spare) {
  const row = hasPage() && document.activeElement;
  if (!heir && row?.closest?.(selector)) goAlong(row, selector, spare);
}
function inherit() {
  // Another window's focus is not taken; it may come back.
  if (!heir || !document.hasFocus()) return;
  const { had, was, to } = heir;
  if (document.activeElement !== (had.isConnected ? had : document.body)) { heir = null; return; }
  // The sign-in may have ended meanwhile: its notice stands where the button was.
  const next = had.isConnected && is(had, was) ? null : to() ?? document.querySelector('.cmx .gate');
  if (!next) return;
  // The same button drawn anew may go later.
  heir = is(next, was) ? { had: next, was, to } : null;
  next.focus({ preventScroll: true });
  // A row that moved out of sight comes back for a key; under a mouse the list stays as it is.
  if (next.closest('.pop,.rail') && next.matches(':focus-visible')) next.scrollIntoView({ block: 'nearest' });
}
/** For a “Show more”: gives the first of `selector` that isn't here now, or null. */
export function newIn(selector) {
  const all = () => [...document.querySelectorAll(selector)];
  const known = new Set(all().map(el => el.dataset.id));
  return () => all().find(el => !known.has(el.dataset.id)) ?? null;
}

// ---------------------------------------------------------------- actions
/** `on('name', (el, event) => …)` answers a click on `[data-act=name]`, a change of such a select
 *  or checkbox, and typing in `[data-input=name]`. A failure in it is told in Connect's words. */
export const on = (name, fn) => { handlers.set(name, fn); };
export function dispatch(name, el, event) {
  try {
    Promise.resolve(handlers.get(name)?.(el, event)).catch(told);
  } catch (e) {
    told(e);
  }
}
/** Why something failed, as a sentence: in the service's own words where it has some, else the title. */
export const whyOf = fault => (fault.said || fault.title).replace(/[.\s]*$/, '.');
/** Says a failure once; a dialog the user cancelled needs no words. */
export function told(e) {
  const f = e instanceof Fault ? e : new Fault(e?.code, e?.message);
  if (f !== e && f.code === 'unknown') report('an action', e);
  if (f.code !== 'cancelled') toast(f.said ? whyOf(f) : f.message);
}
/** Passes on a failure that has no words of its own. One that came with a code came through
 *  Connect: only its code is named, since its text may be CodeMie's. */
const report = (where, e) => console.error('CodeMie plugin:', where, e?.code ? `failed with “${String(e.code).slice(0, 60)}”` : e);
/** The parts that couldn't be drawn, each with its cause: told once, not at every redraw. */
const failed = new Set();
/** A part of a page. One that can't be drawn says so in its place: the rest, and the way out, stay.
 *  Thrown from a timer, the cause is listed under Settings → Plugins, and Connect leaves the page alone. */
export function safe(draw) {
  try {
    return draw();
  } catch (e) {
    const key = `${draw.name}: ${e}`;
    if (!failed.has(key)) { failed.add(key); if (e?.code) report(draw.name, e); else setTimeout(() => { throw e; }); }
    return '<p class="failed muted small">This part can’t be shown. What you typed is kept.</p>';
  }
}

/** Listens to the page's document as long as the plugin runs; for a page's own keys and paste. */
export const listenTo = (type, fn, capture = false) => ctx.listen(type, fn, capture);
/** `fn` runs when the plugin is switched off or loaded anew: for timers and loops. */
export const atEnd = fn => ctx.onUnload(fn);
/** `fn` gets the files dropped on the page, as `[{file, name, size}]`: handles, never paths. */
export const onFiles = fn => ctx.onFileDrop(fn);

const FIELD = 'select,textarea,input:not([type=button])';
function listen() {
  // Who clicks or goes on elsewhere has the keyboard where they want it, and doesn't wait for a search.
  ctx.listen('mousedown', () => { title = null; heir = null; if (menu) menu.wants = false; }, true);
  ctx.listen('focusin', event => { if (event.target !== heir?.had) heir = null; if (menu) menu.wants = false; }, true);
  ctx.listenWindow('focus', inherit);
  ctx.listen('click', event => {
    if (menu) menu.wants = false;
    const el = event.target.closest?.('[data-act]');
    if (el && !el.matches(FIELD) && el.getAttribute('aria-disabled') !== 'true') dispatch(el.dataset.act, el, event);
  });
  // A link in a menu: Connect has its address by now, and its dialog opens over the page.
  ctx.listenWindow('click', event => { if (menu?.el.contains(event.target) && event.target.closest('a[href]')) closeMenu(); });
  ctx.listen('change', event => { const el = event.target.closest?.('[data-act]'); if (el?.matches(FIELD)) dispatch(el.dataset.act, el, event); });
  ctx.listen('input', event => { if (menu) menu.wants = false; const el = event.target.closest?.('[data-input]'); if (el) dispatch(el.dataset.input, el, event); });
  ctx.listen('mousedown', event => { if (menu && !menu.el.contains(event.target) && !menu.anchor.contains(event.target)) closeMenu(); });
  // On the window, before Connect's own listener: Escape in a menu is not for the sheet under it.
  ctx.listenWindow('keydown', keys, true);
  ctx.listen('scroll', () => { if (here) here.top = document.scrollingElement?.scrollTop ?? 0; });
  ctx.listenWindow('resize', () => closeMenu());
  // Who scrolls a menu's button away has done with the menu. A redraw, an answer that grows and the
  // keyboard scroll too, without the wheel; and the wheel may be for the menu's own list.
  ctx.listen('wheel', () => { if (menu) menu.wheel = Date.now(); }, true);
  ctx.listen('scroll', event => {
    if (menu?.el.contains(event.target)) menu.wheel = 0;
    else if (menu && Date.now() - menu.wheel < 500 && event.target.contains(menu.anchor)) closeMenu();
  }, true);
  ctx.listen('visibilitychange', tellShown);
  // With its menu goes what a search in it waits for.
  ctx.onUnload(() => closeMenu());
  if (typeof MutationObserver === 'undefined') return;
  // Connect empties a hidden page and tells it nothing else: the frame's `data-view` says so.
  const watch = new MutationObserver(() => { if (here && document.body.getAttribute('data-view') !== (pages.get(here.id).section ? 'section' : 'activity')) leave(); });
  watch.observe(document.body, { attributes: true, attributeFilter: ['data-view'] });
  ctx.onUnload(() => watch.disconnect());
}
/** What Return was pressed on last. While it is down its repeats press that button again and
 *  no other: not the one under a menu that closed, nor the one the keyboard went on to; and none in a menu. */
let pressed = null;
/** The arrow keys: from tab to tab, and from row to row of the menu; and Return in its search. */
function keys(event) {
  // The Return that ends an input method's composition isn't one; Safari says so by its code only.
  const isReturn = event.key === 'Enter' && !event.isComposing && event.keyCode !== 229;
  if (isReturn) {
    if (!event.repeat) pressed = what(event.target);
    else if (menu || !is(event.target, pressed)) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
  }
  const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[event.key];
  if (menu) {
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closeMenu(true); return; }
    if (event.key === 'Tab') { closeMenu(true); return; }
    if (isReturn && event.target.dataset?.input && menu.el.contains(event.target)) {
      event.preventDefault();
      if (event.target.value.trim() || menu.find.any) pickFirst();
      return;
    }
    menu.wants = false;
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const rows = [...menu.el.querySelectorAll('input,button:not([disabled]),a[href]')];
    rows[(rows.indexOf(document.activeElement) + step + rows.length) % rows.length]?.focus();
    event.preventDefault();
  } else if (step && event.target.closest?.('[role=tab]') && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
    const all = [...event.target.closest('[role=tablist]').querySelectorAll('[role=tab]')];
    const next = all[(all.indexOf(event.target.closest('[role=tab]')) + step + all.length) % all.length];
    next.focus();
    next.click();
    event.preventDefault();
  }
}

// ---------------------------------------------------------------- CodeMie
const host = () => (S.account?.origin ? S.account.origin.replace(/^https?:\/\//, '') : 'CodeMie');
/** What each of the service's errors means to a person: a title and what to do. */
const WORDS = {
  signed_out: () => ['Sign in to use CodeMie here', 'Your assistants, chats and skills live in your company’s CodeMie.'],
  expired: () => ['Your CodeMie sign-in has ended', 'Sign in again to go on. Nothing you installed is affected.'],
  offline: () => [`Can’t reach ${host()}`, 'Check your network or VPN. Skills on this Mac keep working.'],
  permission: () => ['Your account can’t open this', 'Somebody who manages the project can give you access.'],
  not_found: () => ['This isn’t there any more', 'It was deleted, or your account can no longer see it.'],
  unavailable: () => ['This is turned off', 'Your company’s CodeMie doesn’t have this feature on.'],
  slow: () => ['CodeMie takes too long to answer', 'It may be busy. Try again in a moment.'],
  limit: () => ['That is too much at once', 'CodeMie or Connect has a limit here. Try with less, or a little later.'],
  busy: () => ['CodeMie is still busy with this', 'Try again in a moment.'],
  cancelled: () => ['Cancelled', 'Nothing was changed.'],
  bad: () => ['Connect didn’t take this request', 'Try again. If it stays, update the plugin and Connect.'],
  server: () => ['CodeMie had a problem', 'The server couldn’t answer. Try again in a moment.'],
  unknown: () => ['That didn’t work', 'Try again. If it stays, restart Connect.'],
};
/** The host half's own codes that the service has another word for. */
const HOST_CODES = { timeout: 'slow' };
/** Why it failed only the service's own words say. */
const SAID = new Set(['bad', 'server', 'limit', 'permission', 'busy', 'not_found']);
/** What Connect says when it knows no more than the code: the words above are clearer. */
const GENERAL = new Set(['CodeMie is still busy with this', "CodeMie doesn't have this, or has it no more"]);
/** A failure in words: `code`, `title`, `text`, `message` (both); `detail`, the service's own, and
 *  `said`, the same where it tells more than the code. */
export class Fault extends Error {
  constructor(code, detail = '') {
    const known = Object.hasOwn(WORDS, code) ? code : Object.hasOwn(HOST_CODES, code) ? HOST_CODES[code] : 'unknown';
    const [title, text] = WORDS[known]();
    super(`${title}. ${text}`);
    const own = String(detail ?? '').trim().slice(0, 300);
    Object.assign(this, { code: known, title, text, detail: own, said: SAID.has(known) && !GENERAL.has(own) ? own : '' });
  }
}

/** `fn` runs when a call finds nobody signed in though somebody was. */
export const whenOut = fn => { signedOut = fn; };
let signedOut = () => {};
/** Calls CodeMie through Connect; a failure is a `Fault`. A sign-in that ended shows at once. */
export async function call(op, args = {}) {
  try {
    const answer = await ctx.codemie.call(op, args);
    for (const fn of hearing) fn(answer);
    return answer;
  } catch (e) {
    const fault = new Fault(e?.code, e?.message);
    if (fault.code === 'unknown') report(op, e);
    const state = { signed_out: 'out', expired: 'expired' }[fault.code];
    if (state && S.account.state === 'in') { S.account = { ...S.account, state }; signInEnded(); redraw(); if (state === 'out') signedOut(); }
    throw fault;
  }
}
/** Has `fn` hear every answer of CodeMie's before the page has it. */
export const onAnswer = fn => hearing.push(fn);
const hearing = [];
/** Most of the page goes for the notice that says so: who was in it goes on from there. */
export function signInEnded() { if (hasPage() && !heir) handOn(document.activeElement, () => null); }
/** Runs one of the host half's commands (main.js). */
export const ask = (command, args = {}) => ctx.call(command, args);

/** Lets only the newest of several requests count: `const mine = g.take(); … if (!mine()) return;`.
 *  `g.drop()` (a page closed) lets none. */
export function guard() {
  let now = 0;
  return { take: () => { const id = ++now; return () => id === now; }, drop: () => { now += 1; } };
}
const running = new Set();
export const busy = key => running.has(key);
/** Runs `fn` unless one with this key still runs; `busy(key)` turns its button off meanwhile. */
export async function once(key, fn) {
  if (running.has(key)) return undefined;
  running.add(key);
  redraw();
  try {
    return await fn();
  } finally {
    running.delete(key);
    redraw();
  }
}

let shown = null;
/** The chat on screen, or null: the host half gives no notice about it. */
export function showing(chat) { shown = chat; tellShown(); }
function tellShown() { ask('showing', { chat: hasPage() && document.hidden ? null : shown }).catch(() => {}); }

// ---------------------------------------------------------------- Connect's own pieces
/** A line in Connect's window. */
export const toast = text => ctx.ui.notice(prose(text));
/** Connect cuts a copied text there. */
const COPY_MAX = 10_000;
/** Copies `text`, on a click only. Nothing in it turns it around where it is pasted; code goes through
 *  `plainText` first. */
export function copy(text) {
  const all = prose(text);
  ctx.ui.copy(all);
  toast(all.length > COPY_MAX ? 'Copied the first 10 000 characters. Connect copies no more at once.' : 'Copied.');
}
on('copy-code', el => copy(el.closest('.code')?.querySelector('code')?.textContent));
on('go', el => go(el.dataset.to));
on('again', () => reopen());
/** A date as a day, and a time as “5 min ago”; nothing for a missing one. */
export const day = iso => (iso && !Number.isNaN(Date.parse(iso)) ? ctx.ui.relDay(iso) : '');
export const ago = iso => (iso && !Number.isNaN(Date.parse(iso)) ? ctx.ui.ago(iso) : '');

/** The open sheet, as an object that is no other one's; null when there is none. */
let opened = null;
/** Opens Connect's sheet over the page: `body` and `foot` are HTML. One that is open already is drawn anew.
 *  Gives `isOpen()`: whether this one is still there, not closed in any way and no other in its place. What
 *  comes later asks that before it draws. A field to write in has the keyboard. */
export function sheet(title, body, { foot = '' } = {}) {
  closeMenu();
  const isNew = !hasSheet();
  const mine = opened = {};
  const el = ctx.ui.sheet(`<div class="cmx sheet"><header><h2>${esc(title)}</h2>${ibtn('close', 'Close', 'close-sheet')}</header><div class="sheet-body">${body}</div>${foot ? `<footer>${foot}</footer>` : ''}</div>`, { label: title, onClose: () => { opened = null; } });
  const field = isNew && el.querySelector('.field:not([readonly])');
  if (field) { field.focus(); field.select(); }
  return () => opened === mine && hasSheet();
}
/** A sheet is open: what comes by itself doesn't take its place, for there may be words in it. */
export const hasSheet = () => !!document.querySelector('.plug-sheet');
export const closeSheet = () => { opened = null; ctx.ui.closeSheet(); };
/** A style sheet for what is only known later: `add(rule)` at its end, `drop(n)`, `clear()`. */
export function rules() {
  const { sheet: css } = ctx.ui.style('/* CodeMie */');
  return { add: rule => css.insertRule(rule, css.cssRules.length), drop: n => css.deleteRule(n), clear() { while (css.cssRules.length) css.deleteRule(0); } };
}
on('close-sheet', closeSheet);
/** The button `el` still stands for what it did: its sheet wasn't closed or changed meanwhile. */
export const isStill = (el, d) => el.isConnected && Object.entries(d).every(([k, v]) => (el.dataset[k] ?? '') === (v ?? ''));

/** The open menu: `{el, anchor, was, at, right, above, onClose, find, wants, wheel}`; `was`: what its button
 *  stands for; `at`: where that was when the menu opened, and there the menu stays, under the mouse, whatever
 *  moves on the page; `wants`: a Return waits for what is looked for; `wheel`: when that last turned. One at a time. */
let menu = null;
const isTicked = row => row.getAttribute('role') === 'menuitemcheckbox' && row.getAttribute('aria-checked') === 'true';
/** Return in a menu's search picks the first row, among several choices the first that isn't made
 *  yet. The rows of an older search are not meant: it waits for the answer to what is typed, and
 *  the next letter, key or click forgets it. After a search that failed it picks nothing. */
function pickFirst() {
  const state = menu.find.state?.() ?? '';
  menu.wants = state === 'looking';
  if (menu.wants) menu.find.now?.();
  else if (!state) [...menu.el.querySelectorAll('.pop-list .menu-item')].find(row => !isTicked(row))?.click();
}
/** Runs a search once the typing rests, or `now()`; `drop()` forgets it. */
export function resting() {
  let timer = null;
  let run = null;
  const drop = () => { clearTimeout(timer); run = null; };
  const now = () => { const fn = run; drop(); fn?.(); };
  return { set(fn, ms) { drop(); run = fn; timer = setTimeout(now, ms); }, now, drop };
}
/** Opens a menu of `html` (rows from `item()`) at the button `anchor`; the same button closes it.
 *  `right` lines it up with the button's right edge, `above` puts it over the button, `onClose`
 *  hears that it closed. `find` is about a search in it: `state()` is 'looking' until the answer to
 *  what is typed is in, 'failed', or '' when its rows are the ones; `now()` asks without a pause;
 *  `any`: Return picks with nothing typed too. Gives the menu's element, for `paintMenu`. */
export function openMenu(anchor, html, { label = 'Menu', width = 240, right = false, above = false, role = 'menu', onClose, find = {} } = {}) {
  const same = menu?.anchor === anchor;
  closeMenu();
  if (same || !hasPage()) return null;
  const el = document.createElement('div');
  el.className = 'cmx pop';
  el.setAttribute('role', role);
  el.setAttribute('aria-label', label);
  el.style.width = `${width}px`;
  ctx.ui.patch(el, html);
  // In a sheet the menu lives in it, where the sheet keeps the Tab key.
  (anchor.closest('.plug-sheet') ?? document.body).append(el);
  menu = { el, anchor, was: what(anchor), at: anchor.getBoundingClientRect(), right, above, onClose, find, wants: false, wheel: 0 };
  place();
  tellDrawn();
  anchor.setAttribute('aria-expanded', 'true');
  (el.querySelector('input,[aria-checked=true]') ?? el.querySelector('button,a[href]'))?.focus({ preventScroll: true });
  return el;
}
/** Where the keyboard begins in the open menu. */
export const inMenu = () => document.querySelector('.pop input,.pop button');
/** Draws the menu `el` anew, where it is, if it is still the open one. */
export function paintMenu(el, html) {
  if (!menu || menu.el !== el) return;
  // Under the keyboard would be another row, which Return would pick: it goes back to the search.
  if (!heir) handOn(document.activeElement, inMenu);
  ctx.ui.patch(el, html);
  place();
  tellDrawn();
  inherit();
  if (menu.wants && menu.find.state() !== 'looking') pickFirst();
}
/** After a draw: the menu belongs to its button, wherever that is now, and goes with it. */
function moor() {
  if (!menu) return;
  const { anchor, was } = menu;
  const now = anchor.isConnected && is(anchor, was) ? anchor : nowAt('.cmx', was);
  if (!now) { closeMenu(); return; }
  menu.anchor = now;
  now.setAttribute('aria-expanded', 'true');
}
export function closeMenu(focus = false) {
  if (!menu) return;
  const { el, anchor, was, onClose } = menu;
  menu = null;
  onClose?.();
  const inside = el.contains(document.activeElement);
  el.remove();
  anchor.removeAttribute('aria-expanded');
  if (!focus && !inside) return;
  // What its button stood for may be gone, and the button another one's: the keyboard never lands on that.
  const to = anchor.isConnected && is(anchor, was) ? anchor : document.querySelector('.cmx .gate') ?? document.querySelector('.cmx [type=search]') ?? document.querySelector('.cmx h1[tabindex]');
  to?.focus({ preventScroll: true });
}
function place() {
  const { el, at: a, right, above } = menu;
  const [w, h] = [el.offsetWidth, el.offsetHeight];
  const under = a.bottom + 6;
  const over = a.top - h - 6;
  const top = above ? (over >= 8 ? over : under) : (under + h <= innerHeight - 8 || over < 8 ? under : over);
  el.style.top = `${Math.max(8, Math.min(top, innerHeight - h - 8))}px`;
  el.style.left = `${Math.max(8, Math.min(right ? a.right - w : a.left, innerWidth - w - 8))}px`;
}

// ---------------------------------------------------------------- start
/** The settings as they are before the host half told them. */
const SETTINGS = { assistant: '', steps: 'summary', notify: true, budget: true };
/** Begins the plugin over Connect's `ctx`: called once, before any page is added. */
export function start(context) {
  ctx = context;
  for (const key of Object.keys(S)) delete S[key];
  Object.assign(S, { account: { state: 'loading' }, settings: { ...SETTINGS }, draft: null });
  pages.clear();
  running.clear();
  failed.clear();
  drawings.length = 0;
  hearing.length = 0;
  here = null;
  shown = null;
  menu = null;
  opened = null;
  title = null;
  heir = null;
  pressed = null;
  scrolled.clear();
  listen();
  tellShown();
}
