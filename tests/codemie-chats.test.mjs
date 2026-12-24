// The list beside the thread: its sections, and the chats that come page by page. What a chat's own menu
// does is in codemie-rail, the keyboard in codemie-focus.
import assert from 'node:assert/strict';
import test from 'node:test';
import { S } from '../plugins/codemie/ui/kit.js';
import { refreshChats } from '../plugins/codemie/ui/chats.js';
import { endAll, last, notice, open, words } from './helpers/chat-page.mjs';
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
const has = id => S.chat.rail.items.some(c => c.id === id);
/** The answers of `op` wait: CodeMie looked before what comes next, and the page hears of it after `release()`. */
function late(fake, op) {
  const { call } = fake;
  let release;
  const gate = new Promise(done => { release = done; });
  fake.call = async (name, args) => { const got = await call(name, args); if (name === op) await gate; return got; };
  return { release() { fake.call = call; release(); } };
}
/** The list is read again, so many ms from now. */
const later = (t, ms = 60_000) => t.mock.timers.enable({ apis: ['Date'], now: Date.now() + ms });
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
test('recent assistants: a name that only an older chat has is known', async t => {
  const { frame } = await open(t, 'new', { before: many(120, i => ({ assistant: i % 2 ? { id: 'as-tides', name: i < 60 ? null : 'Tide planner' } : { id: 'as-ledger', name: i < 60 ? null : 'Ledger reader' } })) });
  assert.deepEqual(frame.doc.querySelectorAll('.rail [data-part=used] [data-act=new-with]').map(b => b.querySelector('.cut').textContent), ['Ledger reader', 'Tide planner']);
  assert.match(frame.doc.querySelector('.welcome').textContent, /Ledger reader/);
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
  assert.deepEqual(pages(fake), [0, 1, 2, 3, 2, 1, 0]);
  assert.equal(new Set(S.chat.rail.items.map(c => c.id)).size, 180);
  assert.equal(S.chat.rail.items.length, 180);
  // The next look at the list asks for the newest only: all are here.
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() + 60_000 });
  await frame.show('chat', 'ch-3');
  assert.deepEqual(pages(fake).slice(7), [0]);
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
  assert.deepEqual(pages(fake), [0, 1, 2, 3, 2, 1, 0]);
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
  assert.deepEqual([pages(fake), S.chat.rail.items.length], [[0, 1, 1, 2, 3, 2, 1, 0], 180]);
});
test('at most 50 pages are read, and the list says that older chats may be missing', async t => {
  const { fake, frame } = await open(t, 'new', { before: f => { many(2_600, i => ({ folder: i < 10 ? 'Planning' : i === 60 ? 'Knots' : null }))(f); f.data.folders = ['Attic', 'Knots', 'Planning']; } });
  for (let i = 0; i < 60; i += 1) await settle();
  assert.deepEqual([pages(fake).length, pages(fake).at(-1)], [50, 49]);
  await unfold(frame);
  await frame.click('folder', { name: 'Planning' });
  assert.deepEqual(notes(frame), ['Older chats may be missing here. The search finds them.']);
  assert.deepEqual([counts(frame), folders(frame)], [[], ['Planning', 'Knots', 'Attic']], 'a number would be wrong');
});
test('the chats never stop changing elsewhere: the same is said, though all came once', async t => {
  const { fake, frame } = await open(t, 'new', { before: f => {
    many(120, i => ({ folder: i < 10 ? 'Planning' : null }))(f);
    const { call } = f;
    f.call = async (op, args) => { const got = await call(op, args); if (op === 'chat.list') f.data.chats.unshift(...f.data.chats.splice(60, 1)); return got; };
  } });
  for (let i = 0; i < 12; i += 1) await settle();
  await unfold(frame);
  await frame.click('folder', { name: 'Planning' });
  assert.deepEqual([S.chat.rail.more, notes(frame), counts(frame)], [false, ['Older chats may be missing here. The search finds them.'], []]);
  assert.ok(pages(fake).length < 15);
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

test('an older chat that is written in stays in the list, first, whenever CodeMie dates it: with the question, with the answer, or not at all', async t => {
  for (const when of ['question', 'answer', 'never']) {
    const { fake, frame } = await open(t, 'new', { before: many(120) });
    const c = fake.data.chats[100];
    const date = () => { c.updated = new Date().toISOString(); fake.data.chats.splice(fake.data.chats.indexOf(c), 1); fake.data.chats.unshift(c); };
    await frame.show('chat', 'ch-100');
    await frame.write('And now?');
    await frame.key('Enter');
    if (when === 'question') date();
    later(t);
    // Another chat is opened: the newest are read again.
    await frame.show('chat', 'ch-3');
    assert.deepEqual([has('ch-100'), rows(frame, 'recent')[0]], [true, 'ch-100'], when);
    assert.equal(frame.doc.querySelectorAll('.rail [aria-label=Answering]').length, 1);
    if (when === 'never') { fake.forgets = 'turn'; fake.end(await last(fake), 'error', { code: 'server', message: 'The model failed.' }); } else await endAll(fake);
    await settle();
    if (when === 'answer') date();
    t.mock.timers.reset();
    later(t, 120_000);
    await frame.show('chat', 'ch-5');
    assert.deepEqual([has('ch-100'), rows(frame, 'recent')[0], S.chat.rail.items.length], [true, 'ch-100', 120], when);
    // One that was written in here and is deleted elsewhere goes all the same.
    if (when !== 'never') { fake.data.chats.splice(0, 1); await refreshChats(); assert.equal(has('ch-100'), false); }
    t.mock.timers.reset();
  }
});
test('a chat stays first while CodeMie has its old date: one of the newest, and one that was written in twice', async t => {
  for (const id of ['ch-10', 'ch-100']) {
    const { fake, frame } = await open(t, id, { before: many(120) });
    fake.forgets = 'turn';
    for (const text of ['And now?', 'And then?']) {
      await frame.write(text);
      await frame.key('Enter');
      fake.end(await last(fake), 'error', { code: 'server', message: 'The model failed.' });
      await settle();
    }
    later(t);
    await frame.show('chat', 'ch-3');
    assert.deepEqual([has(id), rows(frame, 'recent')[0]], [true, id]);
    // CodeMie dates it anew, and another chat after it: its date counts again.
    const [one, other] = [id, 'ch-50'].map(x => fake.data.chats.find(c => c.id === x));
    one.updated = new Date(Date.now() + 1000).toISOString();
    other.updated = new Date(Date.now() + 2000).toISOString();
    fake.data.chats.sort((a, b) => b.updated.localeCompare(a.updated));
    await refreshChats();
    assert.deepEqual(rows(frame, 'recent').slice(0, 2), ['ch-50', id]);
    t.mock.timers.reset();
  }
});
test('an older chat is written in while the newest are being read: it stays', async t => {
  const { fake, frame } = await open(t, 'new', { before: many(120) });
  await frame.show('chat', 'ch-100');
  const list = late(fake, 'chat.list');
  const reading = refreshChats();
  await frame.write('And now?');
  await frame.key('Enter');
  // CodeMie had another date for it by then than the one the list has.
  S.chat.rail.items.find(c => c.id === 'ch-100').told = new Date().toISOString();
  list.release();
  await reading;
  assert.ok(has('ch-100'));
  await endAll(fake);
});
test('a chat that was asked for before it was renamed, pinned or moved doesn’t undo that', async t => {
  const { fake, frame } = await open(t, 'ch-1');
  const chat = late(fake, 'chat.get');
  await frame.show('chat', 'ch-2');
  await frame.click('chat-menu', { id: 'ch-2' });
  await frame.click('rename-chat', { id: 'ch-2' });
  frame.doc.querySelector('.plug-sheet input').value = 'Harbor walls';
  await frame.click('save-name');
  await frame.click('chat-menu', { id: 'ch-2' });
  await frame.click('pin-chat', { id: 'ch-2' });
  await frame.click('chat-menu', { id: 'ch-2' });
  await frame.click('move-chat', { id: 'ch-2' });
  await frame.click('move-to', { name: 'Planning' });
  chat.release();
  await settle();
  const { name, pinned, folder } = S.chat.rail.items.find(c => c.id === 'ch-2');
  assert.deepEqual([name, pinned, folder, S.chat.one.name, S.chat.one.pinned, S.chat.one.folder], ['Harbor walls', true, 'Planning', 'Harbor walls', true, 'Planning']);
  assert.equal(frame.doc.querySelector('h1').textContent, 'Harbor walls');
  assert.match(words(frame.main.querySelector('.msgs').innerHTML), /When is low tide/, 'the rest of it is what was read');
  // What another place changes since is read as ever.
  Object.assign(fake.data.chats[1], { name: 'Sea walls', pinned: false });
  await frame.show('chat', 'ch-1');
  await frame.show('chat', 'ch-2');
  assert.deepEqual([S.chat.one.name, S.chat.one.pinned], ['Sea walls', false]);
});
test('a change that CodeMie took is there, also when the list was read in between as it was before', async t => {
  const { fake, frame } = await open(t, 'new');
  const pin = fake.hold('chat.pin');
  await frame.click('chat-menu', { id: 'ch-2' });
  await frame.click('pin-chat');
  await refreshChats();
  assert.equal(S.chat.rail.items.find(c => c.id === 'ch-2').pinned, false, 'the list as CodeMie had it');
  pin.release();
  await settle();
  assert.equal(S.chat.rail.items.find(c => c.id === 'ch-2').pinned, true);
});
test('only the folders can’t be read: the chats are there, and the folders that were known', async t => {
  const { fake, frame } = await open(t, 'new', { before: f => f.fail('chat.folders', 'server') });
  assert.deepEqual([S.chat.rail.state, rows(frame, 'pinned'), rows(frame, 'recent')], ['ready', ['ch-1'], ['ch-2']]);
  fake.heal('chat.folders');
  fake.data.folders = ['Attic'];
  await refreshChats();
  fake.fail('chat.folders', 'server');
  await refreshChats();
  assert.deepEqual(S.chat.rail.folders, ['Attic']);
});

// ---------------------------------------------------------------- answers in other chats
test('another chat’s answer: it is asked about while it runs, has a mark when it is there, and none when the user stopped it', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { fake, frame } = await open(t);
  const looks = () => fake.asked('chat.running').length;
  const marks = () => frame.doc.querySelectorAll('.rail .dot').map(d => d.getAttribute('aria-label'));
  const pass = async () => { t.mock.timers.tick(4_100); await settle(); };
  for (const how of ['done', 'stopped']) {
    await frame.show('chat', 'ch-1');
    await frame.write('And winter?');
    await frame.key('Enter');
    const stream = await last(fake);
    // The chat on screen hears its answer itself.
    const before = looks();
    await pass();
    await pass();
    assert.equal(looks(), before, how);
    await frame.show('chat', 'ch-2');
    const since = looks();
    await pass();
    assert.ok(looks() > since);
    // Back in the chat that answers: a last look at most, for it was asked already.
    await frame.show('chat', 'ch-1');
    await pass();
    const there = looks();
    await pass();
    await pass();
    assert.equal(looks(), there, how);
    await frame.show('chat', 'ch-2');
    fake.end(stream, how);
    await pass();
    assert.deepEqual(marks(), how === 'done' ? ['New answer'] : []);
    // Nothing runs any more: nobody asks.
    const end = looks();
    await pass();
    assert.equal(looks(), end);
  }
});
test('the window is seen again after a night: the list is read again, and not when it is new, or nobody is signed in', async t => {
  const { fake, frame } = await open(t);
  const back = async () => { for (const hidden of [true, false]) { frame.doc.hidden = hidden; frame.doc.fire('visibilitychange'); await settle(); } };
  const n = pages(fake).length;
  await back();
  assert.equal(pages(fake).length, n);
  later(t, 9 * 3_600_000);
  fake.data.chats.unshift({ ...fake.data.chats[1], id: 'ch-night', name: 'From the browser', updated: new Date().toISOString() });
  await back();
  assert.deepEqual([pages(fake).length, has('ch-night')], [n + 1, true]);
  t.mock.timers.reset();
  later(t, 20 * 3_600_000);
  S.account = { ...S.account, state: 'expired' };
  await back();
  assert.deepEqual([pages(fake).length, S.chat.rail.state], [n + 1, 'ready']);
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
    f.first = f.hold('chat.list'); f.second = f.hold('chat.list'); f.third = f.hold('chat.list'); f.fourth = f.hold('chat.list');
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
  const all = [['Tides', 'Knots', 'Attic'], ['1', '1', '0'], [], ['ch-60']];
  assert.deepEqual([S.chat.rail.more, now()], [true, all], 'all are listed: that they are read once more, to be sure, is said nowhere');
  fake.fail('chat.list', 'offline');
  fake.fourth.release();
  await settle();
  assert.deepEqual([S.chat.rail.more, now()], [true, all], 'nor that this failed');
  fake.heal('chat.list');
  await refreshChats();
  await settle();
  assert.deepEqual([S.chat.rail.more, now()], [false, all]);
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
test('the list can’t be read any more while older chats are missing: the folder says that, and not that they are loading', async t => {
  const { fake, frame } = await open(t, 'new', { before: f => { many(120, i => ({ folder: i === 110 ? 'Knots' : null }))(f); f.data.folders = ['Knots']; f.first = f.hold('chat.list'); f.second = f.hold('chat.list'); } });
  fake.first.release();
  await settle();
  await unfold(frame);
  await frame.click('folder', { name: 'Knots' });
  await frame.show('assistants');
  fake.second.release();
  await settle();
  fake.fail('chat.list', 'offline');
  later(t);
  await frame.show('chat', 'new');
  assert.equal(S.chat.rail.state, 'error');
  await frame.click('chats-more', { key: 'recent' });
  // Once under the recent chats, and once in the folder.
  assert.deepEqual(notes(frame).map(n => n.replace(/ \S+\. /, ' … ')), ['Can’t reach … Try again', 'Can’t reach … Try again']);
  fake.heal('chat.list');
  await press(frame, 'chats-again');
  assert.deepEqual([notes(frame), rows(frame, 'folder')], [[], ['ch-110']]);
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
test('for a screen reader each “Show more” says of what, and a heading holds its own words only', async t => {
  const { frame } = await open(t, 'new', { before: f => { many(180, i => ({ pinned: i % 3 === 0, folder: i % 3 === 1 ? 'Knots' : null }))(f); f.data.folders = ['Knots']; } });
  await unfold(frame);
  await frame.click('folder', { name: 'Knots' });
  const names = () => frame.doc.querySelectorAll('.rail [data-act=chats-more]').map(b => b.getAttribute('aria-label'));
  assert.deepEqual(names(), ['Show more pinned chats', 'Show more recent chats', 'Show more chats in this folder']);
  assert.deepEqual(frame.doc.querySelectorAll('.rail h2').map(h => h.querySelectorAll('button').map(b => b.dataset.act)), [['rail-part'], ['rail-part'], ['rail-part'], ['rail-part']]);
  assert.deepEqual(['open-picker', 'new-folder'].map(act => frame.doc.querySelectorAll(`.rail section [data-act=${act}]`).length), [1, 1]);
  await frame.type('find-chat', 'chat');
  assert.deepEqual(names(), ['Show more chats that were found']);
});
test('a search that was left before CodeMie was asked is asked once the page is back', async t => {
  const { fake, frame } = await open(t, 'new');
  t.mock.timers.enable({ apis: ['setTimeout'] });
  await frame.type('find-chat', 'tide');
  await frame.show('assistants');
  t.mock.timers.tick(1_000);
  assert.equal(fake.asked('chat.search').length, 0);
  await frame.show('chat', 'new');
  t.mock.timers.tick(1_000);
  await settle();
  assert.deepEqual([fake.asked('chat.search').map(a => a.query), S.chat.rail.hits?.length], [['tide'], 1]);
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
