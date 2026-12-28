// The user's chats as the list beside the thread has them: read page by page, in order, changed here at
// once, and which of them are being answered. No HTML here: rail.js draws what is in `S.chat.rail`.
import { call, guard, redraw, S } from './kit.js';
import { asFault, itemOf, nameOf, pageOpen } from './chat-state.js';

/** The newest chats are read again when they are older than this, and after so long all of them, since a
 *  chat may have been moved or deleted elsewhere. */
const FRESH = 20_000;
const WHOLE = 30 * 60_000;
/** So many pages are read, of 200 chats each. When chats change meanwhile all are read again: so often when they do so
 *  elsewhere, and so often at most, as what is changed here isn't counted. */
const PAGES = 50;
const TIMES = 3;
const PASSES = 6;
/** While an answer is under way in another chat, its state is asked for this often. */
const LOOK = 4_000;
const reads = guard();
const rests = guard();
const looks = guard();
let looking = null;
/** What draws the list: at once, or only when something in it has changed. rail.js says it. */
let list = { paint() {}, renew() {} };
export const drawChats = fns => { list = fns; };
/** What hears of the newest chats each time they were read, or with `false` that they couldn't be. send.js says it. */
let hear = () => {};
export const hearChats = fn => { hear = fn; };

/** The page came on screen, or a chat was opened. Ends once the newest chats are here. */
export async function openChats() {
  const { rail } = S.chat;
  look();
  if (rail.state !== 'ready' || Date.now() - rail.at > FRESH) await refreshChats(); else readRest();
}
export function closeChats() {
  reads.drop();
  rests.drop();
  looks.drop();
  clearTimeout(looking);
  const { rail } = S.chat;
  rail.isReading = false;
  // A reading that this ended is made up for when the page is back.
  if (rail.state !== 'ready') Object.assign(rail, { state: rail.items.length ? 'ready' : 'idle', at: Math.min(rail.at, 1) });
}

// ---------------------------------------------------------------- reading them
/** Counts what is changed here: a reading that was asked for before a change doesn't undo it. */
let changes = 0;
/** What of a chat was changed here after `asked` of these: it is newer than what CodeMie sent. */
export function changedSince(id, asked) {
  const c = itemOf(id);
  return c?.change > asked ? Object.fromEntries(['name', 'folder', 'pinned'].filter(k => c[k] !== undefined && (k !== 'name' || c.name)).map(k => [k, c[k]])) : {};
}
export const changesNow = () => changes;
const at = c => Date.parse(c.updated) || 0;
/** The date CodeMie has told of a chat that was written in here (`noteChat`). It has a new one with the
 *  question or with the answer: until then the list of the newest may leave the chat out. */
const toldAt = c => (c.told === undefined ? at(c) : Date.parse(c.told) || 0);
const sort = rail => rail.items.sort((a, b) => at(b) - at(a));

/** The chats that are here and the ones that CodeMie sent, by id. `asked`: the changes there were when it
 *  was asked; a chat changed since then stays as it is here. */
function merge(rail, items, asked) {
  const had = new Map(rail.items.map(c => [c.id, c]));
  const sent = new Map();
  for (const c of items) {
    const was = had.get(c.id);
    if (rail.gone.has(c.id)) continue;
    // Written in here, and CodeMie hasn't dated it anew yet.
    const own = was?.told && was.told === c.updated ? { updated: was.updated, told: was.told } : {};
    sent.set(c.id, was?.change > asked ? was : { ...c, words: was?.words, ...own });
  }
  return { had, sent };
}
/** It came, it is older than what was asked for, or it was made or changed here after that. */
const stays = (c, came, since, asked) => came.has(c.id) || c.isNew || c.change > asked || toldAt(c) <= since;
/** The chats that CodeMie doesn't have any more go: `came` are the ones it has, of all that were used after `since`. */
function drop(rail, came, since, asked) { rail.items = rail.items.filter(c => stays(c, came, since, asked)); }
const idsOf = items => new Set(items.map(c => c.id));
/** `came` should be all of them. A chat that was here is gone only when it was missing from two readings running
 *  (`out`): one may leave out a chat that CodeMie has, or be wrong. */
function isSure(rail, came, asked) {
  const out = idsOf(rail.items.filter(c => !stays(c, came, -Infinity, asked)));
  const is = [...out].every(id => rail.out.has(id));
  rail.out = out;
  return is;
}
/** All of them are here: `came`. */
function done(rail, came, asked) {
  drop(rail, came, -Infinity, asked);
  Object.assign(rail, { more: false, whole: Date.now(), isCut: false, isListed: true });
}
/** Reading all of them begins; `top`: the first page as it was when it was asked for. */
const begin = (rail, top, asked) => Object.assign(rail, { top, began: asked, page: rail.last, isDown: true, more: true });
/** A page of all came: which one is next.
 *  CodeMie gives pages by their number only. A chat that is deleted elsewhere moves the ones below it up by one, and
 *  going down the list the next page would leave one out. So the pages count on the way up from the last one: there
 *  such a chat comes twice. One that is used or made elsewhere moves others down, where they would be left out on the
 *  way up: then the first page isn't what it was. When neither is so, nothing has moved, and no chat is missing.
 *  But Connect leaves the chats of workflows out, and says nothing of them: one that comes while another is the last of
 *  the first page moves the others unseen. Then a chat may be missing all the same (`isSure`). */
function goOn(rail, { items, more }, asked) {
  const ids = idsOf(items);
  if (!more) rail.last = rail.page;
  // It is newer than the one the reading began with.
  if (rail.isDown && !rail.page) Object.assign(rail, { top: ids, began: asked });
  if (rail.isDown && more) {
    rail.page += 1;
    if (rail.page >= PAGES) giveUp(rail);
    return;
  }
  // All are listed now. The way up only makes sure of it, and nobody has to wait for that.
  if (rail.isDown) Object.assign(rail, { isDown: false, isListed: true, came: new Set(), isSame: true });
  for (const id of ids) { if (rail.came.has(id)) rail.isSame = false; rail.came.add(id); }
  if (rail.page > 0) { rail.page -= 1; return; }
  if (isSure(rail, rail.came, asked) && rail.isSame && ids.size === rail.top.size && [...ids].every(id => rail.top.has(id))) { done(rail, rail.came, asked); return; }
  rail.passes += 1;
  if (rail.began === changes) rail.times += 1;
  if (rail.times < TIMES && rail.passes < PASSES) begin(rail, ids, asked); else giveUp(rail);
}
/** Too many chats, or they never stop changing. None is taken off the list then: it may only not have come. The next
 *  reading of all has to wait like any other, whatever the last page was. */
const giveUp = rail => Object.assign(rail, { more: false, whole: Date.now(), isCut: true, last: Math.max(rail.last, 1) });

/** Reads the newest chats and the folders, and then, one after another, the others that aren't here. */
export async function refreshChats() {
  const s = S.chat;
  const { rail } = s;
  const mine = reads.take();
  const asked = changes;
  let newest = [];
  Object.assign(rail, { state: rail.items.length ? 'again' : 'loading', fault: null });
  redraw();
  try {
    const [{ items, more }, folders] = await Promise.all([call('chat.list', { page: 0 }), call('chat.folders').catch(() => rail.folders)]);
    if (!mine() || S.chat !== s) return;
    const { had, sent } = merge(rail, items, asked);
    // Of two that were used at the same moment, the one that CodeMie names first is first.
    rail.items = [...new Map([...sent, ...had, ...sent]).values()];
    sort(rail);
    Object.assign(rail, { folders, state: 'ready', at: Date.now(), first: items.length });
    const ids = idsOf(items);
    // A reading of all that is under way goes on where it is.
    const isNew = !rail.more;
    if (isNew) Object.assign(rail, { times: 0, passes: 0 });
    if (more) {
      drop(rail, ids, Date.parse(items.at(-1)?.updated) || Infinity, asked);
      // Also when there was only one page the last time: that may have been wrong.
      if (isNew && (!rail.last || Date.now() - rail.whole > WHOLE)) { rail.last = Math.max(rail.last, 1); begin(rail, ids, asked); }
    } else {
      // This page is all there is. When one that is here isn't on it, it is read once more.
      rail.last = 0;
      if (isSure(rail, ids, asked)) done(rail, ids, asked); else begin(rail, ids, asked);
    }
    newest = items;
  } catch (e) {
    if (!mine() || S.chat !== s) return;
    Object.assign(rail, { state: 'error', fault: asFault(e) });
  }
  redraw();
  readRest();
  await hear(newest, rail.state === 'ready');
}
/** Reads all of them, page after page (`goOn`), while the chat page is seen. What was typed, opened or scrolled
 *  stays: the list is drawn only when something in it has changed. */
export async function readRest() {
  const s = S.chat;
  const { rail } = s;
  if (rail.isReading || !pageOpen() || document.hidden || !rail.more || rail.state !== 'ready') return;
  const mine = rests.take();
  Object.assign(rail, { isReading: true, lost: null });
  list.renew();
  while (rail.more && !document.hidden) {
    const asked = changes;
    const { top } = rail;
    const got = await call('chat.list', { page: rail.page }).catch(fault => ({ fault }));
    if (!mine() || S.chat !== s) return;
    // Meanwhile all of them came with the first page, or a new reading began with it.
    if (!rail.more || rail.top !== top) continue;
    if (!Array.isArray(got.items)) { rail.lost = asFault(got.fault); break; }
    const { had, sent } = merge(rail, got.items, asked);
    rail.items = [...new Map([...had, ...sent]).values()];
    sort(rail);
    goOn(rail, got, asked);
    list.renew();
  }
  rail.isReading = false;
  list.renew();
}

// ---------------------------------------------------------------- changing them
/** What a chat is called until CodeMie has named it: the first words of its first message. */
export const firstWords = text => String(text ?? '').trim().split('\n')[0].slice(0, 80);
const rowOf = ({ name, folder, pinned, assistants: [first] }, known) => ({
  assistant: first ? { id: first.id, name: (first.name ?? nameOf(first.id)) || null } : known?.assistant ?? null, name: name ?? known?.name ?? null, folder, pinned,
});
/** What a chat that was read or written in says about itself; `now`: it goes to the top. */
export function noteChat(one, { now = false } = {}) {
  const { rail } = S.chat;
  const known = itemOf(one.id);
  const words = firstWords(one.turns[0]?.user?.text) || known?.words || '';
  if (!known && !now) return;
  const next = { ...(known ?? { id: one.id, isNew: true, updated: null }), ...rowOf(one, known), words, ...(now ? { told: known?.told ?? known?.updated ?? null, updated: new Date().toISOString(), change: ++changes } : {}) };
  if (known) Object.assign(known, next);
  if (now) rail.items = [known ?? next, ...rail.items.filter(c => c.id !== one.id)];
}
/** Changes a chat here at once, and back when CodeMie refuses; `found`: how a search knows it. */
export async function change(id, op, args, next, found) {
  const s = S.chat;
  // One that was found, or opened by its address, comes into the list: its new place is shown there.
  const one = s.kept.get(id);
  if (!itemOf(id)) {
    s.rail.items.push({ id, isNew: true, updated: null, assistant: null, ...found, ...(one?.state === 'ready' ? rowOf(one) : {}) });
    sort(s.rail);
  }
  const was = Object.fromEntries(Object.keys(next).map(k => [k, itemOf(id)[k]]));
  // The list may have been read anew meanwhile, as it was before.
  const set = values => {
    const listed = itemOf(id);
    if (listed) Object.assign(listed, values, { change: ++changes });
    if (s.kept.has(id)) Object.assign(s.kept.get(id), values);
    redraw();
  };
  set(next);
  try {
    await call(op, { chat: id, ...args });
  } catch (e) {
    if (S.chat === s) set(was);
    throw e;
  }
  if (S.chat === s) set(next);
}
/** A chat was deleted. */
export function forgetChat(id) {
  const { rail, kept, units, running, ends } = S.chat;
  changes += 1;
  rail.gone.add(id);
  rail.items = rail.items.filter(c => c.id !== id);
  rail.hits = rail.hits?.filter(c => c.id !== id) ?? null;
  for (const map of [kept, units, running, ends]) map.delete(id);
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
  if (!pageOpen() || !mine() || S.chat !== s) return;
  if (running) {
    const now = new Map(running.filter(r => ['running', 'waiting'].includes(r.state) && !s.over.has(r.stream)).map(r => [r.chat, { stream: r.stream, state: r.state }]));
    // The chat on screen knows more than this answer, which is on its way for a while.
    if (s.one?.stream && s.running.has(s.one.id)) now.set(s.one.id, s.running.get(s.one.id));
    for (const { chat, stream, state } of running) {
      if (s.running.get(chat)?.stream === stream && !now.has(chat) && state !== 'stopped' && chat !== s.at.id) s.unread.set(chat, state);
    }
    s.running = now;
    list.paint();
  }
  if ([...s.running.keys()].some(chat => chat !== s.at.id)) looking = setTimeout(look, LOOK);
}
/** An answer began in a chat that isn't on screen. */
export const watch = () => { if (pageOpen()) look(); };
/** The window is seen again. */
export const seenAgain = () => { if (!pageOpen() || document.hidden) return; if (S.account.state === 'in') openChats(); else look(); };
