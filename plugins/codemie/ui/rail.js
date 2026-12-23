// The list of chats beside the thread: search, pinned, folders and days, what a chat's ⋯ menu does,
// and the marks of answers that are under way in other chats.
import {
  btn, call, closeMenu, closeSheet, esc, face, go, guard, handOn, ibtn, icon, isStill, item, keepRow, link, mark, more, newIn, on, once, openMenu, paint, paintMenu, redraw, resting, S, safe, search, SEPARATOR, sheet, toast,
} from './kit.js';
import { webItem } from './account.js';
import { asFault, itemOf, nameOf, NEW } from './chat-state.js';
import { letGo, unsent } from './unsent.js';

/** The first page is read again when it is older than this. */
const FRESH = 20_000;
const TYPING = 300;
/** `chat.search` finds nothing for less. */
const SEARCH_MIN = 3;
/** While an answer is under way in another chat, its state is asked for this often. */
const LOOK = 4_000;
const reads = guard();
const finds = guard();
const looks = guard();
let isOpen = false;
const typing = resting();
let looking = null;

// ---------------------------------------------------------------- the list
const foundOf = id => S.chat.rail.hits?.find(c => c.id === id);
/** A chat as the list has it, as it was found, or as it was read: an older one isn't in the list. */
const anyOf = id => itemOf(id) ?? foundOf(id) ?? S.chat.kept.get(id) ?? null;
/** A chat's name; one CodeMie hasn't named yet has its first words. */
export const titleOf = c => c?.name || c?.words || itemOf(c?.id)?.words || 'New chat';

/** The page came on screen, or a chat was opened. Ends once the list is here. */
export async function freshen() {
  isOpen = true;
  const { rail } = S.chat;
  look();
  if (isUnasked(rail)) find();
  if (rail.state !== 'ready' || Date.now() - rail.at > FRESH) await refreshChats();
}
/** What is searched for was never asked of CodeMie: the page was left before. */
const isUnasked = ({ q, hits, failed, looking }) => q.trim().length >= SEARCH_MIN && !hits && !failed && !looking;
export function leaveRail() {
  isOpen = false;
  reads.drop();
  finds.drop();
  looks.drop();
  typing.drop();
  clearTimeout(looking);
  const { rail } = S.chat;
  if (rail.state !== 'ready') rail.state = rail.items.length ? 'ready' : 'idle';
  rail.looking = false;
}
/** Reads the newest chats and the folders. */
export async function refreshChats() {
  const s = S.chat;
  const { rail } = s;
  const mine = reads.take();
  Object.assign(rail, { state: rail.items.length ? 'again' : 'loading', fault: null });
  redraw();
  try {
    const [list, folders] = await Promise.all([call('chat.list', { page: 0 }), call('chat.folders').catch(() => rail.folders)]);
    if (!mine() || S.chat !== s) return;
    const ids = new Set(list.items.map(c => c.id));
    const fresh = list.items.map(c => ({ ...c, words: itemOf(c.id)?.words }));
    // Pages read before stay below; so does a chat that was made or changed here and that the list hasn't yet.
    const rest = rail.items.filter(c => !ids.has(c.id) && (rail.page > 0 || c.isNew));
    Object.assign(rail, { items: [...rest.filter(c => c.isNew), ...fresh, ...rest.filter(c => !c.isNew)], folders, more: rail.page > 0 ? rail.more : list.more, state: 'ready', at: Date.now() });
  } catch (e) {
    if (!mine() || S.chat !== s) return;
    Object.assign(rail, { state: 'error', fault: asFault(e) });
  }
  redraw();
}
async function nextPage() {
  const { rail } = S.chat;
  const mine = reads.take();
  rail.state = 'more';
  redraw();
  try {
    const got = await call('chat.list', { page: rail.page + 1 });
    if (!mine()) return;
    const had = new Set(rail.items.map(c => c.id));
    Object.assign(rail, { items: [...rail.items, ...got.items.filter(c => !had.has(c.id))], page: rail.page + 1, more: got.more, state: 'ready' });
  } catch (e) {
    if (mine()) Object.assign(rail, { state: 'error', fault: asFault(e) });
  }
  redraw();
}
const rowOf = ({ name, folder, pinned, assistants: [first] }, known) => ({
  assistant: first ? { id: first.id, name: (first.name ?? nameOf(first.id)) || null } : known?.assistant ?? null, name: name ?? known?.name ?? null, folder, pinned,
});
/** What a chat that was read or written in says about itself; `now`: it goes to the top. */
export function noteChat(one, { now = false } = {}) {
  const { rail } = S.chat;
  const known = itemOf(one.id);
  const words = String(one.turns[0]?.user?.text ?? '').trim().split('\n')[0].slice(0, 80) || known?.words || '';
  if (!known && !now) return;
  const next = { ...(known ?? { id: one.id, isNew: true, updated: null }), ...rowOf(one, known), words, ...(now ? { updated: new Date().toISOString() } : {}) };
  if (known) Object.assign(known, next);
  if (now) rail.items = [known ?? next, ...rail.items.filter(c => c.id !== one.id)];
}

/** Chats by the day they were used, as `[label, chats]`, newest first. */
export function byDay(items, now = new Date()) {
  const start = back => new Date(now.getFullYear(), now.getMonth(), now.getDate() - back).getTime();
  const steps = [[start(0), 'Today'], [start(1), 'Yesterday'], [start(6), 'Last 7 days'], [start(29), 'Last 30 days']];
  const groups = new Map();
  for (const c of items) {
    const at = Date.parse(c.updated);
    const label = Number.isNaN(at) ? 'Older' : steps.find(([from]) => at >= from)?.[1] ?? 'Older';
    groups.set(label, [...(groups.get(label) ?? []), c]);
  }
  return [...steps.map(([, label]) => label), 'Older'].filter(label => groups.has(label)).map(label => [label, groups.get(label)]);
}

// ---------------------------------------------------------------- answers in other chats
/** Asks Connect which answers are under way: once now, and again only while the page is seen and
 *  one runs in a chat that isn't on screen. */
async function look() {
  clearTimeout(looking);
  if (document.hidden) return;
  const s = S.chat;
  const mine = looks.take();
  const running = await call('chat.running').catch(() => null);
  if (!isOpen || !mine() || S.chat !== s) return;
  if (running) {
    const now = new Map(running.filter(r => ['running', 'waiting'].includes(r.state) && !s.over.has(r.stream)).map(r => [r.chat, { stream: r.stream, state: r.state }]));
    // The chat on screen knows more than this answer, which is on its way for a while.
    if (s.one?.stream && s.running.has(s.one.id)) now.set(s.one.id, s.running.get(s.one.id));
    for (const { chat, stream, state } of running) {
      if (s.running.get(chat)?.stream === stream && !now.has(chat) && state !== 'stopped' && chat !== s.at.id) s.unread.set(chat, state);
    }
    s.running = now;
    paintRail();
  }
  if ([...s.running.keys()].some(chat => chat !== s.at.id)) looking = setTimeout(look, LOOK);
}
/** An answer began in a chat that isn't on screen. */
export const watch = () => { if (isOpen) look(); };
/** The window is seen again. */
export const seenAgain = () => { if (isOpen && !document.hidden) look(); };

// ---------------------------------------------------------------- drawing
function row(c, inFolder = false) {
  const { at, running, unread } = S.chat;
  const here = c.id === at.id;
  const state = running.get(c.id)?.state;
  const sign = state === 'waiting' ? '<span class="dot wait" role="img" aria-label="Waits for your OK" title="Waits for your OK"></span>'
    : state ? '<span class="spin" role="img" aria-label="Answering" title="Answering"></span>'
      : unread.get(c.id) === 'error' ? '<span class="dot bad" role="img" aria-label="The answer failed" title="The answer failed"></span>'
        : unread.has(c.id) ? '<span class="dot" role="img" aria-label="New answer" title="New answer"></span>' : '';
  const name = titleOf(c);
  return `<div class="rail-item${here ? ' on' : ''}${inFolder ? ' in' : ''}">`
    + `<button type="button" class="rail-chat" data-act="chat" data-id="${esc(c.id)}"${here ? ' aria-current="page"' : ''} title="${esc(name)}">`
    + `${c.assistant ? face(c.assistant.name, { size: 's', key: c.assistant.id }) : mark('chat', 's')}`
    + `<span class="cut grow">${esc(name)}</span>${sign}</button>`
    + `${more(`More for ${name}`, 'chat-menu', { cls: 'sm', data: { id: c.id } })}</div>`;
}
/** A message that waits in a new chat; it opens there. */
function unsentRow({ assistant, words }) {
  const name = assistant ? nameOf(assistant) || 'Assistant' : '';
  return `<div class="rail-item">`
    + `<button type="button" class="rail-chat" data-act="${assistant ? 'new-with' : 'new-chat'}"${assistant ? ` data-id="${esc(assistant)}"` : ''} title="${esc(`Not sent${name ? ` to ${name}` : ''}: ${words}`)}">`
    + `${assistant ? face(name, { size: 's', key: assistant }) : mark('chat', 's')}<span class="cut grow">${esc(words)}</span></button></div>`;
}
const part = (title, html, action = '') => `<section><h2>${title}${action}</h2>${html}</section>`;
const unsentPart = () => { const waiting = unsent(); return waiting.length ? part('Not sent', waiting.map(unsentRow).join('')) : ''; };
/** The list has the newest chats only: what an open folder may not have yet. */
const folderNote = (some, isMore) => {
  const say = !isMore ? some ? '' : 'No chat is in here yet.' : some ? 'Older chats of this folder come with “Show more”.' : 'None of the newest chats is in here. Older ones come with “Show more”.';
  return say && `<p class="rail-note in">${say}</p>`;
};
function rows() {
  const { rail } = S.chat;
  const { items, folders, q, hits, state, fault } = rail;
  const find = q.trim().toLowerCase();
  if (find) {
    const own = items.filter(c => `${titleOf(c)} ${c.assistant?.name ?? ''}`.toLowerCase().includes(find));
    const all = [...own, ...(hits ?? []).filter(h => !own.some(c => c.id === h.id)).map(h => itemOf(h.id) ?? h)];
    return `${all.map(c => row(c)).join('')}${rail.looking || isUnasked(rail) ? '<p class="rail-note" role="status">Looking in all chats…</p>'
      : rail.failed ? `<p class="rail-note">${esc(rail.failed.title)}. Only the chats listed here were searched. ${link('Try again', 'find-chat-again')}</p>`
        : all.length ? '' : `<p class="rail-note" role="status">No chat matches.${find.length < SEARCH_MIN ? ` Type ${SEARCH_MIN} letters to look in all chats.` : ''}</p>`}`;
  }
  if (!items.length && state === 'error') return `<p class="rail-note">${esc(fault.title)}. ${link('Try again', 'chats-again')}</p>`;
  if (!items.length && state !== 'ready') return '<p class="rail-note" role="status">Loading your chats…</p>';
  const pinned = items.filter(c => c.pinned);
  const names = [...new Set([...folders, ...items.map(c => c.folder).filter(Boolean)])];
  const loose = items.filter(c => !c.pinned && !c.folder);
  const folder = name => {
    const inside = items.filter(c => c.folder === name);
    const open = rail.open.has(name);
    return `<div class="rail-item"><button type="button" class="rail-chat" data-act="folder" data-name="${esc(name)}" aria-expanded="${open}">${icon('folder')}<span class="cut grow">${esc(name)}</span>${icon('chevron-right', 'chev')}</button></div>
      ${open ? inside.map(c => row(c, true)).join('') + folderNote(inside.length > 0, rail.more) : ''}`;
  };
  return `${pinned.length ? part('Pinned', pinned.map(c => row(c)).join('') + (rail.more ? '<p class="rail-note">Older pinned chats come with “Show more”.</p>' : '')) : ''}
    ${part('Folders', names.map(folder).join('') || '<p class="rail-note">None yet.</p>', ibtn('plus', 'New folder', 'new-folder', { cls: 'sm' }))}
    ${byDay(loose).map(([label, list]) => part(label, list.map(c => row(c)).join(''))).join('')}
    ${items.length ? '' : '<p class="rail-note">Your chats will be listed here.</p>'}
    ${state === 'error' ? `<p class="rail-note">${esc(fault.title)}. ${link('Try again', 'chats-again')}</p>` : ''}
    ${rail.more ? `<div class="rail-more">${btn(state === 'more' ? 'Loading…' : 'Show more', 'chats-more', { cls: 'sm ghost', disabled: state === 'more' })}</div>` : ''}`;
}
const chatRows = () => `<div class="slot">${unsentPart()}</div>${rows()}`;
export function railHtml() {
  // A row that comes or goes above the one with the keyboard would leave that on another chat, which
  // Return would open.
  keepRow('.cmx .rail-list', field);
  return `<div class="rail-top">${btn('New chat', 'new-chat', { ic: 'plus', cls: 'primary' })}${search('find-chat', 'Search chats', S.chat.rail.q)}</div>`
    + `<nav class="rail-list" aria-label="Chats">${safe(chatRows)}</nav>`;
}
/** Draws the list alone. */
function paintRail() { paint('.cmx .rail', railHtml()); }

// ---------------------------------------------------------------- what a click does
on('new-chat', () => { S.chat.narrow = false; letGo(); go(`chat/${NEW}`); });
on('chat', el => { S.chat.narrow = false; go(`chat/${el.dataset.id}`); });
const field = () => document.querySelector('.cmx [data-input=find-chat]');
on('chats-more', el => {
  // The button is drawn anew when a day or a note comes above it, and goes with the last page.
  const fresh = newIn('.cmx .rail [data-act=chat]');
  handOn(el, () => (S.chat.rail.state === 'error' ? null : document.querySelector('.cmx [data-act=chats-more]')) ?? fresh() ?? field());
  return nextPage();
});
// These two go with their click: the search beside them takes the keyboard.
on('chats-again', () => { field()?.focus({ preventScroll: true }); return refreshChats(); });
on('folder', el => { const { open } = S.chat.rail; if (!open.delete(el.dataset.name)) open.add(el.dataset.name); paintRail(); });
function find() {
  const { rail } = S.chat;
  typing.drop();
  const mine = finds.take();
  const q = rail.q.trim();
  Object.assign(rail, { hits: null, failed: null, looking: q.length >= SEARCH_MIN });
  paintRail();
  if (!rail.looking) return;
  typing.set(async () => {
    const got = await call('chat.search', { query: q }).then(hits => ({ hits }), failed => ({ failed }));
    if (!mine()) return;
    Object.assign(rail, { looking: false }, got);
    paintRail();
  }, TYPING);
}
on('find-chat', el => { S.chat.rail.q = el.value; find(); });
on('find-chat-again', () => { field()?.focus({ preventScroll: true }); find(); });

/** The rows every menu of a chat has. */
export const chatItems = c => `${item(c.pinned ? 'Unpin' : 'Pin', 'pin-chat', { ic: 'pin', data: { id: c.id } })}`
  + `${item('Rename…', 'rename-chat', { ic: 'edit', data: { id: c.id } })}`
  + `${item('Move to a folder', 'move-chat', { ic: 'folder', data: { id: c.id } })}`
  + `${webItem('Open in CodeMie', '', 'chats', c.id)}
  ${SEPARATOR}${item('Delete…', 'delete-chat', { ic: 'trash', data: { id: c.id }, danger: true })}`;
let menu = null;
/** Opens a menu that “Move to a folder” may draw anew. */
export const chatMenu = (el, html, opts) => { menu = openMenu(el, html, opts); };
on('chat-menu', el => { const c = anyOf(el.dataset.id); if (c) chatMenu(el, chatItems(c), { label: titleOf(c), right: true, width: 210 }); });

/** Changes a chat here at once, and back when CodeMie refuses. */
async function change(id, op, args, next) {
  const s = S.chat;
  // One that was found, or opened by its address, comes into the list: its new place is shown there.
  const one = s.kept.get(id);
  if (!itemOf(id)) s.rail.items.push({ id, isNew: true, updated: null, assistant: null, ...foundOf(id), ...(one?.state === 'ready' ? rowOf(one) : {}) });
  const was = Object.fromEntries(Object.keys(next).map(k => [k, anyOf(id)?.[k]]));
  // The list may have been read anew meanwhile, as it was before.
  const set = values => { for (const c of [itemOf(id), s.kept.get(id)]) if (c) Object.assign(c, values); redraw(); };
  set(next);
  try {
    await call(op, { chat: id, ...args });
  } catch (e) {
    if (S.chat === s) set(was);
    throw e;
  }
  if (S.chat === s) set(next);
}
on('pin-chat', el => { closeMenu(true); const { id } = el.dataset; const pinned = !anyOf(id)?.pinned; return change(id, 'chat.pin', { on: pinned }, { pinned }); });
/** The folders a chat can go to. */
function folderRows(id) {
  const now = anyOf(id)?.folder ?? null;
  return `<div class="pop-title">Move to</div>`
    + `<div class="pop-list">${S.chat.rail.folders.map(name => item(name, 'move-to', { ic: 'folder', on: name === now, data: { id, name } })).join('')}`
    + `${item('No folder', 'move-to', { ic: 'list', on: !now, data: { id, name: '' } })}</div>${SEPARATOR}`
    + `${item('New folder…', 'new-folder', { ic: 'plus', data: { id } })}`;
}
on('move-chat', el => { paintMenu(menu, folderRows(el.dataset.id)); menu?.querySelector('button')?.focus(); });
on('folder-menu', el => openMenu(el, folderRows(el.dataset.id), { label: 'Folder' }));
function moveTo(id, name) {
  if (name) S.chat.rail.open.add(name);
  return change(id, 'chat.move', { folder: name }, { folder: name || null });
}
on('move-to', el => { closeMenu(true); return moveTo(el.dataset.id, el.dataset.name); });

/** A sheet that asks for a name; Return saves it (chat.js hears the key). */
const nameSheet = (title, value, act, d) => sheet(title, `<label class="form"><span>Name</span><input class="field" type="text" dir="auto" value="${esc(value)}" maxlength="80" data-enter="${act}" autocomplete="off"></label>`,
  { foot: btn('Cancel', 'close-sheet') + btn('Save', act, { cls: 'primary', data: d }) });
const typedName = () => document.querySelector('.plug-sheet input')?.value.trim() ?? '';
on('rename-chat', el => { const { id } = el.dataset; closeMenu(); nameSheet('Rename chat', titleOf(anyOf(id)), 'save-name', { id }); });
/** The name stays in its field until CodeMie has it; then the sheet closes, if it is still this one. */
const saving = (el, fn) => once('name', async () => { const { act, id } = el.dataset; await fn(); if (isStill(el, { act, id })) closeSheet(); });
on('save-name', el => { const name = typedName(); const { id } = el.dataset; return name ? saving(el, () => change(id, 'chat.rename', { name }, { name })) : undefined; });
on('new-folder', el => { closeMenu(); nameSheet('New folder', '', 'save-folder', { id: el.dataset.id }); });
on('save-folder', el => {
  const name = typedName();
  const { id } = el.dataset;
  const { rail } = S.chat;
  if (!name) return undefined;
  return saving(el, async () => {
    if (!rail.folders.includes(name)) {
      await call('chat.newFolder', { name });
      rail.folders = [...rail.folders, name];
      redraw();
    }
    if (id) await moveTo(id, name);
  });
});
on('delete-chat', async el => {
  const { id } = el.dataset;
  const s = S.chat;
  closeMenu(true);
  await once('delete', () => call('chat.remove', { chat: id }));
  if (S.chat !== s) return;
  s.rail.items = s.rail.items.filter(c => c.id !== id);
  s.rail.hits = s.rail.hits?.filter(c => c.id !== id) ?? null;
  for (const map of [s.kept, s.units, s.running, s.ends]) map.delete(id);
  toast('The chat was deleted.');
  if (s.at.id !== id) { redraw(); return; }
  // The user may have left the page meanwhile: they stay where they are.
  if (isOpen) go(`chat/${NEW}`, { replace: true }); else s.at = { id: null, assistant: null };
});
