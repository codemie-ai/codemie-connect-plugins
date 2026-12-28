// The list of chats beside the thread, drawn: search, what isn't sent, the pinned ones, the assistants and
// chats used last, the folders; and what a chat's ⋯ menu does. The chats themselves are in chats.js.
import {
  btn, call, closeMenu, closeSheet, count, esc, exact, face, go, guard, handOn, ibtn, icon, isStill, item, keepRow, link, more, newIn, on, once, openMenu, paint, paintMenu, redraw, resting, S, safe, search, SEPARATOR, sheet, toast,
} from './kit.js';
import { webItem } from './account.js';
import { itemOf, nameOf, NEW, pageOpen, titleOf, usedLately } from './chat-state.js';
import { change, closeChats, drawChats, forgetChat, openChats, readRest, refreshChats } from './chats.js';
import { letGo, unsent } from './unsent.js';

const TYPING = 300;
/** `chat.search` finds nothing for less. */
const SEARCH_MIN = 3;
/** So many rows of a list are drawn at first, and so many more with each “Show more”. */
const FIRST = 30;
const NEXT = 50;
const ASSISTANTS = 3;
const finds = guard();
const typing = resting();

const foundOf = id => S.chat.rail.hits?.find(c => c.id === id);
/** A chat as the list has it, as it was found, or as it was read: an older one may not be in the list yet. */
const anyOf = id => itemOf(id) ?? foundOf(id) ?? S.chat.kept.get(id) ?? null;

/** The page came on screen, or a chat was opened. Ends once the list is here. */
export async function freshen() {
  if (isUnasked(S.chat.rail)) find();
  await openChats();
}
/** What is searched for was never asked of CodeMie: the page was left before. */
const isUnasked = ({ q, hits, failed, looking }) => q.trim().length >= SEARCH_MIN && !hits && !failed && !looking;
export function leaveRail() {
  finds.drop();
  typing.drop();
  S.chat.rail.looking = false;
  closeChats();
}

// ---------------------------------------------------------------- rows
/** A chat; `key`: the list it stands in, since it may be in several. */
function row(c, key) {
  const { at, running, unread } = S.chat;
  const here = c.id === at.id;
  const state = running.get(c.id)?.state;
  const sign = state === 'waiting' ? '<span class="dot wait" role="img" aria-label="Waits for your OK" title="Waits for your OK"></span>'
    : state ? '<span class="spin" role="img" aria-label="Answering" title="Answering"></span>'
      : unread.get(c.id) === 'error' ? '<span class="dot bad" role="img" aria-label="The answer failed" title="The answer failed"></span>'
        : unread.has(c.id) ? '<span class="dot" role="img" aria-label="New answer" title="New answer"></span>' : '';
  const name = titleOf(c);
  const d = `data-id="${exact(c.id)}" data-key="${key}"`;
  return `<div class="rail-item${here ? ' on' : ''}">`
    + `<button type="button" class="rail-chat" data-act="chat" ${d}${here ? ' aria-current="page"' : ''} title="${esc(name)}">`
    + `<span class="cut grow">${esc(name)}</span>${sign}</button>`
    + `${more(`More for ${name}`, 'chat-menu', { cls: 'sm', data: { id: c.id, key } })}</div>`;
}
/** A message that waits in a new chat; it opens there. */
function unsentRow({ assistant, words }) {
  const name = assistant ? nameOf(assistant) || 'Assistant' : '';
  return `<div class="rail-item">`
    + `<button type="button" class="rail-chat" data-act="${assistant ? 'new-with' : 'new-chat'}"${assistant ? ` data-id="${exact(assistant)}"` : ''} data-key="unsent" title="${esc(`Not sent${name ? ` to ${name}` : ''}: ${words}`)}">`
    + `<span class="cut grow">${esc(words)}</span></button></div>`;
}
function assistantRow({ id, name }) {
  return `<div class="rail-item"><button type="button" class="rail-chat" data-act="new-with" data-id="${exact(id)}" data-key="used" title="${esc(`New chat with ${name}`)}">`
    + `${face(name, { size: 's', id: id })}<span class="cut grow">${esc(name)}</span></button>`
    + `${more(`More for ${name}`, 'used-menu', { cls: 'sm', data: { id } })}</div>`;
}
const note = (text, isStatus) => `<p class="rail-note"${isStatus ? ' role="status"' : ''}>${text}</p>`;
/** So many of the list `key` are drawn, and a button draws more of them. */
const shownOf = key => S.chat.rail.shown[key] ?? FIRST;
const LISTS = { pinned: 'pinned chats', recent: 'recent chats', folder: 'chats in this folder', found: 'chats that were found' };
const moreOf = (key, list) => (list.length > shownOf(key) ? `<div class="rail-more">${btn('Show more', 'chats-more', { cls: 'sm ghost', says: `Show more ${LISTS[key]}`, data: { key } })}</div>` : '');
/** The list of chats couldn't be read. */
const failedHtml = () => note(`${esc(S.chat.rail.fault.title)}. ${link('Try again', 'chats-again')}`);
/** The same, and what is to be said when all that is here is drawn and older ones aren't here yet. */
function restOf(key, list) {
  const { state, more: isMore, isListed, lost, isCut } = S.chat.rail;
  if (list.length > shownOf(key)) return moreOf(key, list);
  if (isCut) return note('Older chats may be missing here. The search finds them.');
  if (isListed) return '';
  if (lost) return note(`${esc(lost.title)}. ${link('Try again', 'chats-rest', { key })}`);
  // Nothing is read on then; under the recent chats that is said anyway.
  if (state === 'error') return key === 'recent' ? '' : failedHtml();
  return isMore ? note('Loading older chats…', true) : '';
}

/** Chats by the day they were used, as `[label, chats]`, newest first. */
export function byDay(items, now = new Date()) {
  const start = back => new Date(now.getFullYear(), now.getMonth(), now.getDate() - back).getTime();
  const steps = [[start(0), 'Today'], [start(1), 'Yesterday'], [start(6), 'Last 7 days'], [start(29), 'Last 30 days'], [-Infinity, 'Older']];
  const groups = new Map(steps.map(([, label]) => [label, []]));
  for (const c of items) {
    const at = Date.parse(c.updated);
    groups.get(Number.isNaN(at) ? 'Older' : steps.find(([from]) => at >= from)[1]).push(c);
  }
  return [...groups].filter(([, list]) => list.length);
}

// ---------------------------------------------------------------- the sections
/** A section that folds; `draw` gives what is in it, and is asked only while it is open. */
function part(id, title, draw, action = '') {
  const open = !S.chat.rail.shut.has(id);
  return `<section data-part="${id}"><div class="rail-head"><h2><button type="button" class="rail-part" data-act="rail-part" data-id="${id}" aria-expanded="${open}">${icon('chevron-right', 'chev')}<span>${title}</span></button></h2>${action}</div>${open ? draw() : ''}</section>`;
}
const recentHtml = list => `${byDay(list.slice(0, shownOf('recent'))).map(([label, some]) => `<h3>${label}</h3>${some.map(c => row(c, 'recent')).join('')}`).join('')}`
  + `${list.length ? '' : note(S.chat.rail.items.length ? 'All your chats are pinned.' : 'Your chats will be listed here.')}`;
function sections() {
  const { rail } = S.chat;
  const { items, state } = rail;
  if (!items.length && state === 'error') return failedHtml();
  if (!items.length && state !== 'ready') return note('Loading your chats…', true);
  const pinned = items.filter(c => c.pinned);
  const recent = items.filter(c => !c.pinned);
  return `${pinned.length ? part('pinned', 'Pinned', () => pinned.slice(0, shownOf('pinned')).map(c => row(c, 'pinned')).join('') + moreOf('pinned', pinned)) : ''}
    ${part('used', 'Recent assistants', () => usedLately(ASSISTANTS).map(assistantRow).join('') || note('The ones you chat with will be listed here.'),
    ibtn('plus', 'New chat with another assistant', 'open-picker', { cls: 'sm', data: { kind: 'begin' }, opens: 'dialog' }))}
    ${part('recent', 'Recent chats', () => recentHtml(recent) + (recent.length ? restOf('recent', recent) : '')
    + (state === 'error' ? failedHtml() : ''))}`;
}
/** The folders by the chat used last in them, the empty ones at the end. While older chats are on their
 *  way only the first page counts: else the folders would change places with each page. */
function foldersNow() {
  const { items, folders, isListed, isCut, first } = S.chat.rail;
  const names = list => list.map(c => c.folder).filter(Boolean);
  return [...new Set([...names(isListed || isCut ? items : items.slice(0, first)), ...folders, ...names(items)])];
}
function foldersHtml() {
  const { rail } = S.chat;
  const inside = new Map();
  for (const c of rail.items) if (c.folder) { const list = inside.get(c.folder); if (list) list.push(c); else inside.set(c.folder, [c]); }
  const folder = name => {
    const list = inside.get(name) ?? [];
    const open = rail.open === name;
    const n = rail.isListed && !rail.isCut ? `<span class="rail-n" aria-label="${count(list.length, 'chat')}">${list.length}</span>` : '';
    return `<div class="rail-item"><button type="button" class="rail-chat" data-act="folder" data-name="${exact(name)}" aria-expanded="${open}" title="${esc(name)}">`
      + `${icon('folder')}<span class="cut grow">${esc(name)}</span>${n}${icon('chevron-right', 'chev')}</button></div>`
      + `${open ? `<div class="rail-in">${list.slice(0, shownOf('folder')).map(c => row(c, 'folder')).join('')}${restOf('folder', list) || (list.length ? '' : note('No chat is in here yet.'))}</div>` : ''}`;
  };
  return foldersNow().map(folder).join('') || note('None yet.');
}
/** What a search finds: here at once, and in all chats once CodeMie has answered. */
function foundHtml(q) {
  const { rail } = S.chat;
  const own = rail.items.filter(c => `${titleOf(c)} ${c.assistant?.name ?? ''}`.toLowerCase().includes(q));
  const had = new Set(own.map(c => c.id));
  const all = [...own, ...(rail.hits ?? []).filter(h => !had.has(h.id)).map(h => itemOf(h.id) ?? h)];
  return `${all.slice(0, shownOf('found')).map(c => row(c, 'found')).join('')}${moreOf('found', all)}`
    + `${rail.looking || isUnasked(rail) ? note('Looking in all chats…', true)
      : rail.failed ? note(`${esc(rail.failed.title)}. Only the chats listed here were searched. ${link('Try again', 'find-chat-again')}`)
        : all.length ? '' : note(`No chat matches.${q.length < SEARCH_MIN ? ` Type ${SEARCH_MIN} letters to look in all chats.` : ''}`, true)}`;
}
function lists() {
  const { rail } = S.chat;
  const waiting = unsent();
  const q = rail.q.trim().toLowerCase();
  const hasChats = rail.items.length > 0 || rail.state === 'ready';
  return `<div class="rail-scroll"><div class="slot">${waiting.length ? part('unsent', 'Not sent', () => waiting.map(unsentRow).join('')) : ''}</div>${!q ? sections() : waiting.length ? part('found', 'Chats', () => foundHtml(q)) : foundHtml(q)}</div>`
    + `${q || !hasChats ? '' : `<div class="rail-folders">${part('folders', 'Folders', foldersHtml, ibtn('plus', 'New folder', 'new-folder', { cls: 'sm' }))}</div>`}`;
}

// ---------------------------------------------------------------- drawing
/** The list as it was drawn last. */
let last = '';
const listHtml = () => `<div class="rail-top">${btn('New chat', 'new-chat', { ic: 'plus', cls: 'primary' })}${search('find-chat', 'Search chats', S.chat.rail.q)}</div>`
  + `<nav class="rail-list" aria-label="Chats">${safe(lists)}</nav>`;
/** Before the list is drawn: a row that comes or goes above the one with the keyboard would leave that on
 *  another chat, which Return would open. A chat that has gone to another part of the list is meant there. */
function keepKeyboard() {
  const { act, id } = document.activeElement?.dataset ?? {};
  keepRow('.cmx .rail-list', () => (id && [...document.querySelectorAll(`.cmx .rail-list [data-act=${act}]`)].find(el => el.dataset.id === id)) || field());
}
export function railHtml() {
  if (typeof document !== 'undefined') keepKeyboard();
  last = listHtml();
  return last;
}
/** Draws the list alone. */
const paintRail = () => paint('.cmx .rail', railHtml());
/** The same, only when something in it is another than it was: older chats have come in. The folder that is
 *  open stays where it is on the screen, also when it has got another place among the others. */
function renewRail() {
  if (listHtml() === last) return;
  const open = () => document.querySelector('.cmx .rail-folders [data-act=folder][aria-expanded=true]');
  const was = open()?.getBoundingClientRect().top;
  paintRail();
  const now = open()?.getBoundingClientRect().top;
  if (was !== undefined && now !== undefined) document.querySelector('.cmx .rail-folders').scrollTop += now - was;
}
drawChats({ paint: paintRail, renew: renewRail });

// ---------------------------------------------------------------- what a click does
on('new-chat', () => { S.chat.narrow = false; letGo(); go(`chat/${NEW}`); });
on('chat', el => { S.chat.narrow = false; go(`chat/${el.dataset.id}`); });
const field = () => document.querySelector('.cmx [data-input=find-chat]');
const folderButton = name => [...document.querySelectorAll('.cmx .rail [data-act=folder]')].find(el => el.dataset.name === name);
on('chats-more', el => {
  const { key } = el.dataset;
  // The button moves down, and goes with the last ones.
  const rows = `.cmx .rail [data-act=chat][data-key=${key}]`;
  const fresh = newIn(rows);
  handOn(el, () => document.querySelector(`.cmx .rail [data-act=chats-more][data-key=${key}]`) ?? fresh() ?? field());
  S.chat.rail.shown[key] = shownOf(key) + NEXT;
  paintRail();
});
// These go with their click: the search beside them takes the keyboard.
on('chats-again', () => { field()?.focus({ preventScroll: true }); return refreshChats(); });
on('chats-rest', () => { field()?.focus({ preventScroll: true }); return readRest(); });
on('rail-part', el => { const { shut } = S.chat.rail; if (!shut.delete(el.dataset.id)) shut.add(el.dataset.id); paintRail(); });
on('folder', el => {
  const { rail } = S.chat;
  rail.open = rail.open === el.dataset.name ? null : el.dataset.name;
  delete rail.shown.folder;
  paintRail();
});
on('used-menu', el => {
  const { id } = el.dataset;
  openMenu(el, item('New chat', 'new-with', { ic: 'plus', data: { id } }) + item('About this assistant', 'go', { ic: 'info', data: { to: `assistants/${id}` } }), { label: nameOf(id) || 'Assistant', right: true, width: 210 });
});
function find() {
  const { rail } = S.chat;
  typing.drop();
  const mine = finds.take();
  const q = rail.q.trim();
  Object.assign(rail, { hits: null, failed: null, looking: q.length >= SEARCH_MIN });
  delete rail.shown.found;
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

on('pin-chat', el => { closeMenu(true); const { id } = el.dataset; const pinned = !anyOf(id)?.pinned; return change(id, 'chat.pin', { on: pinned }, { pinned }, foundOf(id)); });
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
async function moveTo(id, name) {
  if (name && name !== S.chat.rail.open) openFolder(name);
  await change(id, 'chat.move', { folder: name }, { folder: name || null }, foundOf(id));
  // It stays where it is under “Recent chats”, and the folders may be folded.
  toast(name ? `Moved to “${name}”.` : 'Taken out of its folder.');
}
function openFolder(name) { const { rail } = S.chat; rail.open = name; delete rail.shown.folder; }
on('move-to', el => { closeMenu(true); return moveTo(el.dataset.id, el.dataset.name); });

/** A sheet that asks for a name; Return saves it (chat.js hears the key). */
const nameSheet = (title, value, act, d) => sheet(title, `<label class="form"><span>Name</span><input class="field" type="text" dir="auto" value="${exact(value)}" maxlength="80" data-enter="${act}" autocomplete="off"></label>`,
  { foot: btn('Cancel', 'close-sheet') + btn('Save', act, { cls: 'primary', data: d }) });
const typedName = () => document.querySelector('.plug-sheet input')?.value.trim() ?? '';
on('rename-chat', el => { const { id } = el.dataset; closeMenu(); nameSheet('Rename chat', titleOf(anyOf(id)), 'save-name', { id }); });
/** The name stays in its field until CodeMie has it; then the sheet closes, if it is still this one. */
const saving = (el, fn) => once('name', async () => { const { act, id } = el.dataset; await fn(); if (isStill(el, { act, id })) closeSheet(); });
on('save-name', el => { const name = typedName(); const { id } = el.dataset; return name ? saving(el, () => change(id, 'chat.rename', { name }, { name }, foundOf(id))) : undefined; });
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
      rail.shut.delete('folders');
      openFolder(name);
      paintRail();
      // An empty one stands at the end.
      folderButton(name)?.scrollIntoView({ block: 'nearest' });
    }
    if (id) await moveTo(id, name);
  });
});
on('delete-chat', async el => {
  const { id } = el.dataset;
  const s = S.chat;
  closeMenu(true);
  // The same chat once more, while the first time is on its way: that one says what becomes of it.
  const isDeleted = await once(`delete:${id}`, async () => { await call('chat.remove', { chat: id }); return true; });
  if (!isDeleted || S.chat !== s) return;
  forgetChat(id);
  toast('The chat was deleted.');
  if (s.at.id !== id) { redraw(); return; }
  // The user may have left the page meanwhile: they stay where they are.
  if (pageOpen()) go(`chat/${NEW}`, { replace: true }); else s.at = { id: null, assistant: null };
});
