// The list beside the thread: its sections, and the chats that come page by page. What a chat's own menu
// does is in codemie-rail, the keyboard in codemie-focus.
import assert from 'node:assert/strict';
import test from 'node:test';
import { S } from '../plugins/codemie/ui/kit.js';
import { refreshChats } from '../plugins/codemie/ui/chats.js';
import { notice, open, words } from './helpers/chat-page.mjs';
import { at, press } from './helpers/keyboard.mjs';
import { settle } from './helpers/fake-frame.mjs';

/** `n` chats of CodeMie, the newest first, each an hour older than the one before; `more(i)` changes one. */
const many = (n, more = () => ({})) => f => {
  const start = Date.parse('2026-12-20T09:00:00Z');
  const [, one] = f.data.chats;
  f.data.chats = Array.from({ length: n }, (_, i) => ({ ...one, id: `ch-${i}`, name: `Chat ${i}`, folder: null, pinned: false, updated: new Date(start - i * 36e5).toISOString(), ...more(i) }));
};
const pages = fake => fake.asked('chat.list').map(a => a.page);
const rows = (frame, part) => frame.doc.querySelectorAll('.rail [data-act=chat]').filter(b => b.dataset.key === part).map(b => b.dataset.id);
const heads = frame => frame.doc.querySelectorAll('.rail [data-act=rail-part]').map(b => [b.textContent.trim(), b.getAttribute('aria-expanded')]);
const folders = frame => frame.doc.querySelectorAll('.rail [data-act=folder]').map(b => b.dataset.name);
const counts = frame => frame.doc.querySelectorAll('.rail .rail-n').map(n => n.textContent);
const notes = frame => frame.doc.querySelectorAll('.rail .rail-note').map(n => n.textContent.trim());
const unfold = frame => frame.click('rail-part', { id: 'folders' });

// ---------------------------------------------------------------- the sections
test('the sections: pinned, the assistants and the chats used last, and the folders, folded, at the end', async t => {
  const { frame } = await open(t, 'new');
  assert.deepEqual(heads(frame), [['Pinned', 'true'], ['Recent assistants', 'true'], ['Recent chats', 'true'], ['Folders', 'false']]);
  assert.deepEqual([rows(frame, 'pinned'), rows(frame, 'recent'), folders(frame)], [['ch-1'], ['ch-2'], []]);
  await frame.write('Half a question');
  await frame.show('chat', 'ch-1');
  assert.deepEqual(heads(frame)[0], ['Not sent', 'true']);
  await unfold(frame);
  assert.deepEqual([folders(frame), counts(frame)], [['Planning'], ['1']]);
});
test('a section folds and opens, and stays so while the plugin is open', async t => {
  const { frame } = await open(t, 'new');
  await press(frame, 'rail-part', { id: 'recent' });
  assert.deepEqual([heads(frame)[2], rows(frame, 'recent'), at(frame)], [['Recent chats', 'false'], [], 'Recent chats']);
  await frame.show('assistants');
  await frame.show('chat', 'ch-1');
  assert.deepEqual(rows(frame, 'recent'), []);
  await press(frame, 'rail-part', { id: 'recent' });
  assert.deepEqual(rows(frame, 'recent'), ['ch-2']);
});
test('recent chats: all that aren’t pinned, those in folders too, with names only, by day', async t => {
  const { frame } = await open(t, 'new', { before: many(4, i => ({ folder: i === 1 ? 'Planning' : null, pinned: i === 2 })) });
  assert.deepEqual(rows(frame, 'recent'), ['ch-0', 'ch-1', 'ch-3']);
  assert.equal(frame.doc.querySelectorAll('.rail [data-act=chat] .face').length, 0);
  assert.equal(frame.doc.querySelectorAll('.rail [data-part=recent] h3').length, 1);
});
test('recent chats: 30 at first, and 50 more with each click, from what is here', async t => {
  const { fake, frame } = await open(t, 'new', { before: many(120) });
  assert.equal(rows(frame, 'recent').length, 30);
  const asked = pages(fake).length;
  await press(frame, 'chats-more', { key: 'recent' });
  assert.deepEqual([rows(frame, 'recent').length, at(frame)], [80, 'Show more']);
  await press(frame, 'chats-more', { key: 'recent' });
  assert.deepEqual([rows(frame, 'recent').length, frame.doc.activeElement.dataset.id], [120, 'ch-80'], 'the button went: the first of the new ones');
  assert.equal(pages(fake).length, asked, 'nothing was asked for them');
});

// ---------------------------------------------------------------- the assistants used last
test('recent assistants: the three used last; a click starts a chat with one', async t => {
  const { frame } = await open(t, 'ch-0', { before: many(9, i => ({ assistant: { id: `as-${i >> 1}`, name: `Helper ${i >> 1}` } })) });
  const used = () => frame.doc.querySelectorAll('.rail [data-part=used] [data-act=new-with]').map(b => b.dataset.id);
  assert.deepEqual(used(), ['as-0', 'as-1', 'as-2']);
  await frame.click('new-with', { id: 'as-1', key: 'used' });
  assert.equal(frame.went.at(-1), 'chat/new/as-1');
});
test('an assistant’s menu: a new chat, and its page', async t => {
  const { frame } = await open(t, 'new');
  await frame.click('used-menu', { id: 'as-ledger' });
  assert.match(words(frame.menu()), /New chat.*About this assistant/);
  await frame.click('go', { to: 'assistants/as-ledger' });
  assert.deepEqual([frame.went.at(-1), frame.menu()], ['assistants/as-ledger', '']);
});
test('the plus of the assistants: a new chat with any other', async t => {
  const { frame } = await open(t, 'ch-1');
  await frame.click('open-picker', { kind: 'begin' });
  assert.match(words(frame.menu()), /Ledger reader.*Tide planner/);
  const choose = async () => { frame.doc.querySelectorAll('.pop [data-act=new-with]').find(b => b.dataset.id === 'as-tides').click(); await settle(); };
  await choose();
  assert.deepEqual([frame.went.at(-1), frame.menu()], ['chat/new/as-tides', '']);
  await frame.click('open-picker', { kind: 'begin' });
  await choose();
  assert.equal(frame.menu(), '', 'also when that is the chat on screen');
});

// ---------------------------------------------------------------- the pages
test('the older chats come by themselves, page after page, each chat once', async t => {
  const { fake, frame } = await open(t, 'new', { before: many(180) });
  assert.deepEqual(pages(fake), [0, 1, 2, 3]);
  assert.equal(new Set(S.chat.rail.items.map(c => c.id)).size, 180);
  assert.equal(S.chat.rail.items.length, 180);
  // The next look at the list asks for the newest only: all are here.
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() + 60_000 });
  await frame.show('chat', 'ch-3');
  assert.deepEqual(pages(fake).slice(4), [0]);
});
test('one page at a time, and only while the page is seen', async t => {
  const { fake, frame } = await open(t, 'new', { before: f => { many(180)(f); f.first = f.hold('chat.list'); f.second = f.hold('chat.list'); } });
  assert.deepEqual(pages(fake), [0]);
  fake.first.release();
  await settle();
  assert.deepEqual(pages(fake), [0, 1], 'the third waits for the second');
  frame.doc.hidden = true;
  fake.second.release();
  await settle();
  assert.deepEqual(pages(fake), [0, 1], 'nobody reads on while the window is hidden');
  frame.doc.hidden = false;
  frame.doc.fire('visibilitychange');
  await settle();
  assert.deepEqual(pages(fake), [0, 1, 2, 3]);
});
test('the page is left in the middle: what was on its way is let go, and reading goes on with it later', async t => {
  const { fake, frame } = await open(t, 'new', { before: f => { many(180)(f); f.first = f.hold('chat.list'); f.second = f.hold('chat.list'); } });
  fake.first.release();
  await settle();
  await frame.show('assistants');
  fake.second.release();
  await settle();
  assert.deepEqual([pages(fake), S.chat.rail.items.length], [[0, 1], 50]);
  await frame.show('chat', 'new');
  assert.deepEqual([pages(fake), S.chat.rail.items.length], [[0, 1, 1, 2, 3], 180]);
});
test('at most 50 pages are read, and the list says that older chats may be missing', async t => {
  const { fake, frame } = await open(t, 'new', { before: many(2_600, i => ({ folder: i < 10 ? 'Planning' : null })) });
  for (let i = 0; i < 60; i += 1) await settle();
  assert.deepEqual([pages(fake).length, pages(fake).at(-1)], [50, 49]);
  await unfold(frame);
  await frame.click('folder', { name: 'Planning' });
  assert.deepEqual(notes(frame), ['Older chats may be missing here. The search finds them.']);
  assert.deepEqual(counts(frame), [], 'a number would be wrong');
});
test('after half an hour all are read again, quietly: what was deleted elsewhere goes', async t => {
  const { fake, frame } = await open(t, 'new', { before: many(120, i => ({ folder: 'Planning' })) });
  await unfold(frame);
  assert.deepEqual(counts(frame), ['120']);
  fake.data.chats.splice(100, 1);
  const read = async after => { t.mock.timers.enable({ apis: ['Date'], now: Date.now() + after }); await refreshChats(); };
  await read(60_000);
  await settle();
  assert.deepEqual(counts(frame), ['120']);
  t.mock.timers.reset();
  const held = [fake.hold('chat.list'), fake.hold('chat.list')];
  const reading = read(31 * 60_000);
  held[0].release();
  await reading;
  assert.deepEqual([counts(frame), notes(frame)], [['120'], []], 'nothing is said while they are read again');
  held[1].release();
  await settle();
  assert.deepEqual(counts(frame), ['119']);
});
test('a chat deleted elsewhere, among the newest, goes with the next look', async t => {
  const { fake, frame } = await open(t, 'new', { before: many(120) });
  fake.data.chats.splice(3, 1);
  await refreshChats();
  await settle();
  assert.ok(!rows(frame, 'recent').includes('ch-3'));
  assert.equal(S.chat.rail.items.length, 119);
});
test('nothing is drawn when a page brings nothing that is seen', async t => {
  const { fake, frame } = await open(t, 'new', { before: f => { many(120)(f); f.first = f.hold('chat.list'); f.second = f.hold('chat.list'); f.third = f.hold('chat.list'); } });
  fake.first.release();
  await settle();
  const was = [frame.draws, frame.paints];
  fake.second.release();
  await settle();
  assert.equal(S.chat.rail.items.length, 100);
  assert.deepEqual([frame.draws, frame.paints], was);
  fake.third.release();
  await settle();
});

// ---------------------------------------------------------------- what is changed while they are read
test('what is changed here while a page is on its way isn’t undone by it', async t => {
  const { fake, frame } = await open(t, 'new', { before: f => { many(120, i => ({ pinned: i === 60 }))(f); f.first = f.hold('chat.list'); } });
  fake.first.release();
  await settle();
  // All again, so that every page has chats that are here.
  Object.assign(S.chat.rail, { whole: 0 });
  const { call } = fake;
  let release;
  const gate = new Promise(done => { release = done; });
  // CodeMie looked at the page before the changes; the answer comes after them.
  fake.call = async (op, args) => { const got = await call(op, args); if (op === 'chat.list' && args.page === 1) await gate; return got; };
  await refreshChats();
  await frame.click('chat-menu', { id: 'ch-60' });
  await frame.click('rename-chat');
  frame.doc.querySelector('.plug-sheet input').value = 'Harbor walls';
  await frame.click('save-name');
  await frame.click('chat-menu', { id: 'ch-60' });
  await frame.click('pin-chat');
  release();
  await settle();
  const { name, pinned } = S.chat.rail.items.find(c => c.id === 'ch-60');
  assert.deepEqual([name, pinned, S.chat.rail.items.length], ['Harbor walls', false, 120]);
});
test('a chat deleted while a page is on its way doesn’t come back, and no other is left out', async t => {
  const { fake, frame } = await open(t, 'new', { before: f => { many(180)(f); f.first = f.hold('chat.list'); } });
  const { call } = fake;
  let release;
  const gate = new Promise(done => { release = done; });
  fake.call = async (op, args) => { const got = await call(op, args); if (op === 'chat.list' && args.page === 1) await gate; return got; };
  fake.first.release();
  await settle();
  await frame.click('chat-menu', { id: 'ch-3' });
  await frame.click('delete-chat');
  release();
  await settle();
  const has = id => S.chat.rail.items.some(c => c.id === id);
  assert.deepEqual([S.chat.rail.items.length, has('ch-3')], [179, false]);
  // The same with the page it was on.
  let releaseFirst;
  const first = new Promise(done => { releaseFirst = done; });
  fake.call = async (op, args) => { const got = await call(op, args); if (op === 'chat.list') await first; return got; };
  const reading = refreshChats();
  await settle();
  await frame.click('chat-menu', { id: 'ch-5' });
  await frame.click('delete-chat');
  releaseFirst();
  await reading;
  assert.deepEqual([S.chat.rail.items.length, has('ch-5')], [178, false]);
});

// ---------------------------------------------------------------- the folders
test('folders: by their newest chat, the empty ones last, with how many chats are in each', async t => {
  const { frame } = await open(t, 'new', { before: f => {
    many(120, i => ({ folder: i === 2 ? 'Tides' : i === 5 || i === 70 ? 'Boats' : i === 90 ? 'Knots' : null }))(f);
    f.data.folders = ['Attic', 'Boats', 'Knots', 'Tides', 'Cellar'];
  } });
  await unfold(frame);
  assert.deepEqual([folders(frame), counts(frame)], [['Tides', 'Boats', 'Knots', 'Attic', 'Cellar'], ['1', '2', '1', '0', '0']]);
  assert.equal(frame.doc.querySelector('.rail .rail-n').getAttribute('aria-label'), '1 chat');
});
test('while older chats are on their way: no numbers, the folders keep their places, and an open one says so', async t => {
  const { fake, frame } = await open(t, 'new', { before: f => {
    many(120, i => ({ folder: i === 2 ? 'Tides' : i === 60 ? 'Knots' : null }))(f);
    f.data.folders = ['Attic', 'Knots', 'Tides'];
    f.first = f.hold('chat.list'); f.second = f.hold('chat.list'); f.third = f.hold('chat.list');
  } });
  fake.first.release();
  await settle();
  await unfold(frame);
  await frame.click('folder', { name: 'Knots' });
  const now = () => [folders(frame), counts(frame), notes(frame), rows(frame, 'folder')];
  assert.deepEqual(now(), [['Tides', 'Attic', 'Knots'], [], ['Loading older chats…'], []]);
  fake.second.release();
  await settle();
  assert.deepEqual(now(), [['Tides', 'Attic', 'Knots'], [], ['Loading older chats…'], ['ch-60']]);
  fake.third.release();
  await settle();
  assert.deepEqual(now(), [['Tides', 'Knots', 'Attic'], ['1', '1', '0'], [], ['ch-60']]);
});
test('one folder is open at a time, with 30 of its chats at first; an empty one says so', async t => {
  const { frame } = await open(t, 'new', { before: f => { many(45, () => ({ folder: 'Planning' }))(f); f.data.folders = ['Planning', 'Attic']; } });
  await unfold(frame);
  await frame.click('folder', { name: 'Planning' });
  assert.equal(rows(frame, 'folder').length, 30);
  await press(frame, 'chats-more', { key: 'folder' });
  assert.deepEqual([rows(frame, 'folder').length, frame.doc.activeElement.dataset.id], [45, 'ch-30']);
  await frame.click('folder', { name: 'Attic' });
  assert.deepEqual([rows(frame, 'folder'), notes(frame)], [[], ['No chat is in here yet.']]);
  await frame.click('folder', { name: 'Planning' });
  assert.equal(rows(frame, 'folder').length, 30, 'from the beginning');
});
test('the older chats can’t be read: the folder says it, and “Try again” reads on', async t => {
  const { fake, frame } = await open(t, 'new', { before: f => { many(120, i => ({ folder: i === 60 ? 'Planning' : null }))(f); f.first = f.hold('chat.list'); } });
  fake.fail('chat.list', 'offline');
  // The first page was asked for before the network went.
  const { call } = fake;
  fake.call = async (op, args) => { if (op === 'chat.list' && args.page === 0) fake.heal(op); try { return await call(op, args); } finally { if (op === 'chat.list') fake.fail(op, 'offline'); } };
  fake.first.release();
  await refreshChats();
  await settle();
  assert.deepEqual(notes(frame), [], 'thirty chats are listed: nothing to say');
  await unfold(frame);
  await frame.click('folder', { name: 'Planning' });
  assert.match(notes(frame).join(), /^Can’t reach .*Try again$/);
  fake.call = call;
  fake.heal('chat.list');
  await press(frame, 'chats-rest', { key: 'folder' });
  assert.deepEqual([at(frame), rows(frame, 'folder'), notes(frame), S.chat.rail.items.length], ['find-chat', ['ch-60'], [], 120]);
});
test('a chat that is put in a folder: it is said, since the folders may be folded', async t => {
  const { frame } = await open(t, 'new');
  await frame.click('chat-menu', { id: 'ch-2' });
  await frame.click('move-chat');
  await frame.click('move-to', { name: 'Planning' });
  assert.match(notice(frame), /Moved to “Planning”/);
  await unfold(frame);
  assert.deepEqual(rows(frame, 'folder'), ['ch-1', 'ch-2'], 'it is the open one');
});
test('a new folder is shown at once: the section and the folder open', async t => {
  const { fake, frame } = await open(t, 'new');
  await frame.click('new-folder');
  frame.doc.querySelector('.plug-sheet input').value = 'Attic';
  await frame.click('save-folder');
  assert.deepEqual([fake.data.folders, folders(frame), notes(frame)], [['Planning', 'Attic'], ['Planning', 'Attic'], ['No chat is in here yet.']]);
});
test('a search hides the sections; it lists 30, and more with a click', async t => {
  const { frame } = await open(t, 'new', { before: many(45, () => ({ folder: 'Planning' })) });
  t.mock.timers.enable({ apis: ['setTimeout'] });
  await frame.type('find-chat', 'ch');
  assert.deepEqual([heads(frame), rows(frame, 'found').length], [[], 30]);
  await press(frame, 'chats-more', { key: 'found' });
  assert.equal(rows(frame, 'found').length, 45);
  await frame.type('find-chat', '');
  assert.equal(heads(frame).length, 3);
});
