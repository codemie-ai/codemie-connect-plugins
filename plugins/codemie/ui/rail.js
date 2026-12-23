// The list of chats beside the thread: search, pinned, folders and days, what a chat's ⋯ menu does,
// and the marks of answers that are under way in other chats.
import {
  btn, call, closeMenu, closeSheet, esc, face, go, guard, ibtn, icon, item, link, mark, more, on, once, openMenu, paint, paintMenu, redraw, S, search, SEPARATOR, sheet, toast,
} from './kit.js';
import { NEW } from './talk.js';

/** The first page is read again when it is older than this. */
const FRESH = 20_000;
const TYPING = 300;
/** `chat.search` finds nothing for less. */
const SEARCH_MIN = 3;
/** While an answer is under way in another chat, its state is asked for this often. */
const LOOK = 4_000;
const reads = guard();
const finds = guard();
let isOpen = false;
let typing = null;
let looking = null;

// ---------------------------------------------------------------- the list
export const itemOf = id => S.chat.rail.items.find(c => c.id === id) ?? null;
/** A chat as the list has it, or as it was read: an older one isn't in the list. */
const anyOf = id => itemOf(id) ?? S.chat.kept.get(id) ?? null;
/** A chat's name; one CodeMie hasn't named yet has its first words. */
export const titleOf = c => c?.name || c?.words || 'New chat';

/** The page came on screen, or a chat was opened. Ends once the list is here. */
export async function freshen() {
  isOpen = true;
  const { rail } = S.chat;
  look();
  if (rail.state !== 'ready' || Date.now() - rail.at > FRESH) await refreshChats();
}
export function leaveRail() {
  isOpen = false;
  reads.drop();
  finds.drop();
  clearTimeout(typing);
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
    // Pages read before stay below; so does a chat made here that the list hasn't yet.
    const rest = rail.items.filter(c => !ids.has(c.id) && (rail.page > 0 || c.isNew));
    Object.assign(rail, { items: [...rest.filter(c => c.isNew), ...fresh, ...rest.filter(c => !c.isNew)], folders, more: rail.page > 0 ? rail.more : list.more, state: 'ready', at: Date.now() });
  } catch (fault) {
    if (!mine() || S.chat !== s) return;
    Object.assign(rail, { state: 'error', fault });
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
  } catch (fault) {
    if (mine()) Object.assign(rail, { state: 'error', fault });
  }
  redraw();
}
/** What a chat that was read or written in says about itself; `now`: it goes to the top. */
export function noteChat(one, { now = false } = {}) {
  const { rail } = S.chat;
  const words = one.turns[0]?.user.text.trim().split('\n')[0].slice(0, 80) || '';
  const known = itemOf(one.id);
  if (!known && !now) return;
  const next = {
    ...(known ?? { id: one.id, isNew: true, updated: null, assistant: one.assistants[0] ? { id: one.assistants[0].id, name: one.assistants[0].name } : null }),
    name: one.name ?? known?.name ?? null, words, folder: one.folder, pinned: one.pinned, ...(now ? { updated: new Date().toISOString() } : {}),
  };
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
  const s = S.chat;
  const running = await call('chat.running').catch(() => null);
  if (!isOpen || S.chat !== s || document.hidden) return;
  if (running) {
    const now = new Map(running.filter(r => ['running', 'waiting'].includes(r.state)).map(r => [r.chat, { stream: r.stream, state: r.state }]));
    for (const { chat, stream, state } of running) {
      if (s.running.get(chat)?.stream === stream && !now.has(chat) && state !== 'stopped' && chat !== s.at.id) s.unread.add(chat);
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
      : unread.has(c.id) ? '<span class="dot" role="img" aria-label="New answer" title="New answer"></span>' : '';
  const name = titleOf(c);
  return `<div class="rail-item${here ? ' on' : ''}${inFolder ? ' in' : ''}"><button type="button" class="rail-chat" data-act="chat" data-id="${esc(c.id)}"${here ? ' aria-current="page"' : ''} title="${esc(name)}">${c.assistant ? face(c.assistant.name, { size: 's', key: c.assistant.id }) : mark('chat', 's')}<span class="cut grow">${esc(name)}</span>${sign}</button>${itemOf(c.id) ? more(`More for ${name}`, 'chat-menu', { cls: 'sm', data: { id: c.id } }) : ''}</div>`;
}
const part = (title, html, action = '') => `<section><h2>${title}${action}</h2>${html}</section>`;
function rows() {
  const { rail } = S.chat;
  const { items, folders, q, hits, state, fault } = rail;
  const find = q.trim().toLowerCase();
  if (find) {
    const own = items.filter(c => `${titleOf(c)} ${c.assistant?.name ?? ''}`.toLowerCase().includes(find));
    const all = [...own, ...(hits ?? []).filter(h => !own.some(c => c.id === h.id)).map(h => itemOf(h.id) ?? h)];
    return `${all.map(c => row(c)).join('')}${rail.looking ? '<p class="rail-note" role="status">Looking in all chats…</p>'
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
      ${open ? inside.map(c => row(c, true)).join('') || `<p class="rail-note in">${rail.more ? 'None of the newest chats is in here.' : 'No chat is in here yet.'}</p>` : ''}`;
  };
  return `${pinned.length ? part('Pinned', pinned.map(c => row(c)).join('')) : ''}
    ${part('Folders', names.map(folder).join('') || '<p class="rail-note">None yet.</p>', ibtn('plus', 'New folder', 'new-folder', { cls: 'sm' }))}
    ${byDay(loose).map(([label, list]) => part(label, list.map(c => row(c)).join(''))).join('')}
    ${items.length ? '' : '<p class="rail-note">Your chats will be listed here.</p>'}
    ${state === 'error' ? `<p class="rail-note">${esc(fault.title)}. ${link('Try again', 'chats-again')}</p>` : ''}
    ${rail.more ? `<div class="rail-more">${btn(state === 'more' ? 'Loading…' : 'Show more', 'chats-more', { cls: 'sm ghost', disabled: state === 'more' })}</div>` : ''}`;
}
export const railHtml = () => `<div class="rail-top">${btn('New chat', 'new-chat', { ic: 'plus', cls: 'primary' })}${search('find-chat', 'Search chats', S.chat.rail.q)}</div><nav class="rail-list" aria-label="Chats">${rows()}</nav>`;
/** Draws the list alone. */
const paintRail = () => paint('.cmx .rail', railHtml());

// ---------------------------------------------------------------- what a click does
on('new-chat', () => { S.chat.narrow = false; go(`chat/${NEW}`); });
on('chat', el => { S.chat.narrow = false; go(`chat/${el.dataset.id}`); });
on('chats-more', nextPage);
on('chats-again', refreshChats);
on('folder', el => { const { open } = S.chat.rail; if (!open.delete(el.dataset.name)) open.add(el.dataset.name); paintRail(); });
function find() {
  const { rail } = S.chat;
  clearTimeout(typing);
  const mine = finds.take();
  const q = rail.q.trim();
  Object.assign(rail, { hits: null, failed: null, looking: q.length >= SEARCH_MIN });
  paintRail();
  if (!rail.looking) return;
  typing = setTimeout(async () => {
    const got = await call('chat.search', { query: q }).then(hits => ({ hits }), failed => ({ failed }));
    if (!mine()) return;
    Object.assign(rail, { looking: false }, got);
    paintRail();
  }, TYPING);
}
on('find-chat', el => { S.chat.rail.q = el.value; find(); });
on('find-chat-again', find);

/** The rows every menu of a chat has. */
export const chatItems = c => `${item(c.pinned ? 'Unpin' : 'Pin', 'pin-chat', { ic: 'pin', data: { id: c.id } })}${item('Rename…', 'rename-chat', { ic: 'edit', data: { id: c.id } })}${item('Move to a folder', 'move-chat', { ic: 'folder', data: { id: c.id } })}
  ${SEPARATOR}${item('Delete…', 'delete-chat', { ic: 'trash', data: { id: c.id }, danger: true })}`;
let menu = null;
/** Opens a menu that “Move to a folder” may draw anew. */
export const chatMenu = (el, html, opts) => { menu = openMenu(el, html, opts); };
on('chat-menu', el => { const c = itemOf(el.dataset.id); if (c) chatMenu(el, chatItems(c), { label: titleOf(c), right: true, width: 210 }); });

/** Changes a chat here at once, and back when CodeMie refuses. */
async function change(id, op, args, next) {
  const s = S.chat;
  const all = [itemOf(id), s.kept.get(id)].filter(Boolean);
  const was = all.map(c => Object.fromEntries(Object.keys(next).map(k => [k, c[k]])));
  const set = values => { all.forEach((c, i) => Object.assign(c, values[i])); redraw(); };
  set(all.map(() => next));
  await call(op, { chat: id, ...args }).catch(e => { set(was); throw e; });
}
on('pin-chat', el => { closeMenu(true); const { id } = el.dataset; const pinned = !anyOf(id)?.pinned; return change(id, 'chat.pin', { on: pinned }, { pinned }); });
/** The folders a chat can go to. */
function folderRows(id) {
  const now = anyOf(id)?.folder ?? null;
  return `<div class="pop-title">Move to</div><div class="pop-list">${S.chat.rail.folders.map(name => item(name, 'move-to', { ic: 'folder', on: name === now, data: { id, name } })).join('')}${item('No folder', 'move-to', { ic: 'list', on: !now, data: { id, name: '' } })}</div>${SEPARATOR}${item('New folder…', 'new-folder', { ic: 'plus', data: { id } })}`;
}
on('move-chat', el => { paintMenu(menu, folderRows(el.dataset.id)); menu?.querySelector('button')?.focus(); });
on('folder-menu', el => openMenu(el, folderRows(el.dataset.id), { label: 'Folder' }));
function moveTo(id, name) {
  if (name) S.chat.rail.open.add(name);
  return change(id, 'chat.move', { folder: name }, { folder: name || null });
}
on('move-to', el => { closeMenu(true); return moveTo(el.dataset.id, el.dataset.name); });

/** A sheet that asks for a name; Return saves it (chat.js hears the key). */
const nameSheet = (title, value, act, d) => sheet(title, `<label class="form"><span>Name</span><input class="field" type="text" value="${esc(value)}" maxlength="80" data-enter="${act}" autocomplete="off"></label>`,
  { foot: btn('Cancel', 'close-sheet') + btn('Save', act, { cls: 'primary', data: d }) });
const typedName = () => document.querySelector('.plug-sheet input')?.value.trim() ?? '';
on('rename-chat', el => { const { id } = el.dataset; closeMenu(); nameSheet('Rename chat', titleOf(anyOf(id)), 'save-name', { id }); });
on('save-name', el => { const name = typedName(); if (!name) return undefined; closeSheet(); return change(el.dataset.id, 'chat.rename', { name }, { name }); });
on('new-folder', el => { closeMenu(); nameSheet('New folder', '', 'save-folder', { id: el.dataset.id }); });
on('save-folder', async el => {
  const name = typedName();
  const { rail } = S.chat;
  if (!name) return;
  closeSheet();
  if (!rail.folders.includes(name)) {
    await once('folder', () => call('chat.newFolder', { name }));
    rail.folders = [...rail.folders, name];
    redraw();
  }
  if (el.dataset.id) await moveTo(el.dataset.id, name);
});
on('delete-chat', async el => {
  const { id } = el.dataset;
  const s = S.chat;
  closeMenu(true);
  await once('delete', () => call('chat.remove', { chat: id }));
  if (S.chat !== s) return;
  s.rail.items = s.rail.items.filter(c => c.id !== id);
  for (const map of [s.kept, s.drafts, s.picks, s.running]) map.delete(id);
  toast('The chat was deleted.');
  if (s.at.id === id) go(`chat/${NEW}`, { replace: true }); else redraw();
});
