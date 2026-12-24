// The list of chats is read page by page, by number: what is deleted or used elsewhere in between moves the
// others from one page to the next. Whatever happens, no chat that CodeMie has is missing at the end.
import assert from 'node:assert/strict';
import test from 'node:test';
import { S } from '../plugins/codemie/ui/kit.js';
import { forgetChat, noteChat, refreshChats } from '../plugins/codemie/ui/chats.js';
import { open } from './helpers/chat-page.mjs';
import { settle } from './helpers/fake-frame.mjs';

const START = Date.parse('2026-12-20T09:00:00Z');
/** `n` chats, the newest first, each an hour older than the one before; there are `perPage` on a page. */
const many = (n, perPage = 10) => f => {
  const [, one] = f.data.chats;
  Object.assign(f.data, { perPage, chats: Array.from({ length: n }, (_, i) => ({ ...one, id: `ch-${i}`, name: `Chat ${i}`, updated: new Date(START - i * 36e5).toISOString() })) });
};
const pages = fake => fake.asked('chat.list').map(a => a.page);
const here = () => S.chat.rail.items.map(c => c.id);
/** What CodeMie lists. */
const there = fake => fake.data.chats.filter(c => !c.isWorkflow).map(c => c.id);
/** What CodeMie has and the list hasn't, but for what was made after the last page was given. */
const missing = fake => { const ids = new Set(here()); return there(fake).filter(id => !ids.has(id) && (!fake.had || fake.had.has(id))); };
const gone = fake => { const ids = new Set(there(fake)); return here().filter(id => !ids.has(id)); };
let made = 0;
/** What somebody does in another window: with the chat at `i`, or with a new one. */
const elsewhere = {
  remove: (fake, i) => { fake.data.chats.splice(i, 1); },
  use: (fake, i) => { const [c] = fake.data.chats.splice(i, 1); if (c) fake.data.chats.unshift({ ...c, updated: new Date(START + (made += 1) * 1000).toISOString() }); },
  add: (fake, i, more) => { fake.data.chats.unshift({ ...fake.data.chats[0], id: `ch-new-${made += 1}`, name: 'New', updated: new Date(START + made * 1000).toISOString(), ...more }); },
  run: fake => elsewhere.add(fake, 0, { isWorkflow: true }),
};
/** Does `what[n]` right after the nth page from now on was given; then nothing more. */
function between(fake, what) {
  const { call } = fake;
  let n = 0;
  fake.call = async (op, args) => {
    const got = await call(op, args);
    if (op === 'chat.list') { n += 1; fake.had = new Set(there(fake)); what[n]?.(fake); }
    return got;
  };
  return () => { fake.call = call; return n; };
}
/** All the time a reading takes, and more. */
const rest = async (n = 12) => { for (let i = 0; i < n; i += 1) await settle(); };
/** All are read again, as after half an hour. */
async function again() {
  S.chat.rail.whole = 1;
  await refreshChats();
  await rest();
}
/** The first reading of `n` chats, and a later one, with `what` in between. Gives how many pages each asked for. */
async function both(t, n, what, check) {
  for (const isFirst of [true, false]) {
    let end;
    const { fake } = await open(t, 'new', { before: f => { many(n)(f); if (isFirst) end = between(f, what); } });
    await rest();
    if (!isFirst) { end = between(fake, what); await again(); }
    check(fake, isFirst, end());
  }
}

test('nothing changes: down to the last page and up again at first; later only up, from the page that was the last', async t => {
  const { fake } = await open(t, 'new', { before: many(35) });
  await rest();
  assert.deepEqual([pages(fake), missing(fake)], [[0, 1, 2, 3, 2, 1, 0], []]);
  await again();
  assert.deepEqual([pages(fake).slice(7), missing(fake)], [[0, 3, 2, 1, 0], []]);
  // All are on one page: that is all there is to read.
  const few = await open(t, 'new', { before: many(9) });
  await rest();
  assert.deepEqual([pages(few.fake), missing(few.fake)], [[0], []]);
});
test('2,000 chats, 200 on a page as Connect has them: 21 pages are asked for at first, and 12 each time after', async t => {
  const { fake } = await open(t, 'new', { before: many(2_000, 200) });
  await rest();
  assert.deepEqual([pages(fake).length, here().length], [21, 2_000]);
  await again();
  assert.deepEqual([pages(fake).length, here().length], [33, 2_000]);
});
test('one chat is deleted, used or made elsewhere after any page: at the border of a page, or inside it', async t => {
  for (const [what, places] of [['remove', [0, 5, 9, 10, 15, 19, 20, 29, 30, 34]], ['use', [5, 9, 10, 15, 19, 20, 29, 30, 34]], ['add', [0]], ['run', [0]]]) {
    for (const i of places) {
      for (let n = 1; n <= 7; n += 1) await both(t, 35, { [n]: f => elsewhere[what](f, i) }, (fake, isFirst) => assert.deepEqual([missing(fake), S.chat.rail.isCut], [[], false], `${what} ${i} after page ${n}, ${isFirst ? 'first' : 'later'}`));
    }
  }
});
test('a workflow’s chat, which Connect leaves out unseen, comes while another is the last of the first page', async t => {
  // At 9, 19 and 29 are the last ones of their pages.
  for (const hidden of [[9], [9, 19], [9, 19, 29], [8, 9]]) {
    for (let n = 1; n <= 7; n += 1) {
      for (const isFirst of [true, false]) {
        let end;
        const what = { [n]: elsewhere.run };
        const { fake } = await open(t, 'new', { before: f => { many(35)(f); for (const i of hidden) f.data.chats[i].isWorkflow = true; if (isFirst) end = between(f, what); } });
        await rest();
        if (!isFirst) { end = between(fake, what); await again(); }
        end();
        assert.deepEqual([missing(fake), S.chat.rail.isCut], [[], false], `${hidden} after page ${n}, ${isFirst ? 'first' : 'later'}`);
      }
    }
  }
});
test('a chat that didn’t come on the way down, as a workflow’s was deleted unseen, and is moved off its page on the way up', async t => {
  const { remove, use, add, run } = elsewhere;
  const cases = [{ 5: add }, { 5: run }, { 5: f => use(f, 30) }, { 5: add, 6: f => remove(f, 0) }, { 5: run, 6: f => remove(f, 0) }];
  for (const [i, what] of cases.entries()) {
    let end;
    const { fake } = await open(t, 'new', { before: f => { many(35)(f); f.data.chats[12].isWorkflow = true; end = between(f, { 2: x => remove(x, 12), ...what }); } });
    await rest();
    end();
    assert.deepEqual([missing(fake), S.chat.rail.isCut], [[], false], `case ${i}`);
  }
});
test('several of them in one reading, also one that is made and deleted before the end', async t => {
  const { remove, use, add, run } = elsewhere;
  const cases = [
    { 1: f => { remove(f, 3); remove(f, 12); use(f, 25); }, 2: f => remove(f, 0) },
    { 2: f => use(f, 34), 3: f => { remove(f, 9); remove(f, 9); } },
    { 5: f => add(f), 6: f => remove(f, 0) },
    { 4: f => add(f), 5: f => { remove(f, 0); use(f, 20); }, 6: f => remove(f, 0) },
    { 3: f => remove(f, 10), 5: f => { use(f, 19); run(f); }, 6: f => remove(f, 5) },
    { 2: f => { for (let i = 0; i < 12; i += 1) remove(f, 4); }, 5: f => { for (let i = 0; i < 12; i += 1) use(f, 20); } },
    { 2: f => { f.data.chats.length = 4; } },
    { 4: f => { for (let i = 0; i < 25; i += 1) add(f); } },
  ];
  for (const [i, what] of cases.entries()) await both(t, 35, what, (fake, isFirst) => assert.deepEqual([missing(fake), S.chat.rail.isCut], [[], false], `case ${i}, ${isFirst ? 'first' : 'later'}`));
});
test('whatever is done in whatever order: as long as the list says that all are here, all are', async t => {
  let seed = 7;
  const dice = n => { seed = (seed * 48271) % 2147483647; return seed % n; };
  let whole = 0;
  for (let round = 0; round < 60; round += 1) {
    const what = {};
    for (let k = 0; k <= dice(4); k += 1) {
      const [n, did, i] = [1 + dice(9), ['remove', 'remove', 'use', 'add', 'run'][dice(5)], dice(36)];
      const before = what[n];
      what[n] = f => { before?.(f); elsewhere[did](f, Math.min(i, f.data.chats.length - 1)); };
    }
    await both(t, 25 + dice(12), what, (fake, isFirst) => {
      whole += !S.chat.rail.isCut;
      assert.deepEqual(missing(fake), [], `round ${round}, ${isFirst ? 'first' : 'later'}`);
    });
  }
  assert.ok(whole > 100, `${whole} of 120 were read to the end`);
});
test('a chat that is really gone leaves the list: with the reading it was deleted before, or with the next', async t => {
  await both(t, 35, { 1: f => elsewhere.remove(f, 25) }, (fake, isFirst) => assert.deepEqual(gone(fake), [], isFirst ? 'first' : 'later'));
  const { fake } = await open(t, 'new', { before: many(35) });
  await rest();
  for (const i of [30, 12, 3]) elsewhere.remove(fake, i);
  await again();
  // Seven, then five, and four more to be sure of it.
  assert.deepEqual([missing(fake), gone(fake), pages(fake).slice(7)], [[], [], [0, 3, 2, 1, 0, 3, 2, 1, 0]]);
  // Of a page that was read already.
  const end = between(fake, { 3: f => elsewhere.remove(f, 25) });
  await again();
  end();
  await again();
  assert.deepEqual([missing(fake), gone(fake)], [[], []]);
});
test('something changes in every reading: each has its own number of tries', async t => {
  const { fake } = await open(t, 'new', { before: many(35) });
  await rest();
  for (let i = 0; i < 4; i += 1) {
    const end = between(fake, { 3: f => elsewhere.add(f), 7: f => elsewhere.use(f, 22) });
    await again();
    end();
    assert.deepEqual([missing(fake), S.chat.rail.isCut], [[], false], `reading ${i}`);
  }
});
test('all that is left comes with the first page while another page is on its way: what that one has doesn’t come back', async t => {
  const { fake } = await open(t, 'new', { before: many(35) });
  await rest();
  const { call } = fake;
  let release;
  const gate = new Promise(done => { release = done; });
  fake.call = async (op, args) => { const got = await call(op, args); if (op === 'chat.list' && args.page > 0) await gate; return got; };
  await again();
  fake.data.chats.length = 4;
  await refreshChats();
  release();
  await rest();
  // The first page is asked for once more, and that is all.
  assert.deepEqual([here(), S.chat.rail.more, S.chat.rail.isCut, pages(fake).slice(7)], [there(fake), false, false, [0, 3, 0, 0]]);
});
test('the same when nothing here is missing on the first page: then the reading ends with it', async t => {
  let release;
  const gate = new Promise(done => { release = done; });
  const { fake } = await open(t, 'new', { before: f => {
    many(35)(f);
    const { call } = f;
    f.call = async (op, args) => { const got = await call(op, args); if (op === 'chat.list' && args.page > 0) await gate; return got; };
  } });
  await rest();
  fake.data.chats.length = 9;
  forgetChat('ch-9');
  await refreshChats();
  release();
  await rest();
  assert.deepEqual([here(), S.chat.rail.more, pages(fake)], [there(fake), false, [0, 1, 0]]);
});
test('a chat that was begun here, and that CodeMie doesn’t list yet, stays and makes no more reading', async t => {
  const { fake } = await open(t, 'new', { before: many(35) });
  await rest();
  S.chat.rail.items.push({ ...S.chat.rail.items[0], id: 'ch-own', isNew: true });
  await again();
  assert.deepEqual([pages(fake).slice(7), here().includes('ch-own')], [[0, 3, 2, 1, 0], true]);
});
test('chats that change all the time: it comes to an end, nothing that was here is lost, and the list doesn’t say that it is whole', async t => {
  // Something was changed here before: that is no reason to try more often.
  await open(t, 'new');
  forgetChat('ch-none');
  const all = Object.fromEntries(Array.from({ length: 200 }, (_, i) => [i, f => elsewhere.use(f, 15)]));
  await both(t, 35, all, (fake, isFirst, asked) => {
    assert.ok(asked <= (isFirst ? 15 : 13), `${asked} pages`);
    assert.deepEqual([S.chat.rail.more, S.chat.rail.isCut], [false, true]);
    if (!isFirst) assert.deepEqual(missing(fake), []);
  });
  // Once it is quiet, the next reading is whole.
  await again();
  assert.equal(S.chat.rail.isCut, false);
});

/** The next `n` first pages are wrong: they have only so many chats of the list, and say that these are all. */
function wrong(fake, n, has = 0) {
  const { call } = fake;
  let left = n;
  fake.call = async (op, args) => { const got = await call(op, args); return op === 'chat.list' && !args.page && (left -= 1) >= 0 ? { items: got.items.slice(0, has), more: false } : got; };
}
test('one wrong first page, as if there were no chats, or only a few: none goes from the list, and it isn’t taken for whole', async t => {
  for (const [n, has, asked] of [[35, 0, [0, 0, 1, 2, 3, 2, 1, 0]], [35, 2, [0, 0, 1, 2, 3, 2, 1, 0]], [9, 0, [0, 0]], [9, 2, [0, 0]]]) {
    const { fake } = await open(t, 'new', { before: many(n) });
    await rest();
    const before = pages(fake).length;
    wrong(fake, 1, has);
    await refreshChats();
    assert.equal(here().length, n, 'right after it');
    await rest();
    assert.deepEqual([missing(fake), pages(fake).slice(before), S.chat.rail.isCut], [[], asked, false], `${has} of ${n}`);
  }
});
test('two of them running are believed; the next look that finds more reads all again, and doesn’t wait for half an hour', async t => {
  const { fake } = await open(t, 'new', { before: many(35) });
  await rest();
  wrong(fake, 2);
  await refreshChats();
  await rest();
  assert.deepEqual([here(), pages(fake).slice(7)], [[], [0, 0]]);
  await refreshChats();
  await rest();
  assert.deepEqual([missing(fake), pages(fake).slice(9)], [[], [0, 1, 2, 3, 2, 1, 0]]);
  // The first look of all is one of them.
  const first = await open(t, 'new', { before: f => { many(35)(f); wrong(f, 1); } });
  await rest();
  assert.deepEqual([here(), pages(first.fake)], [[], [0]]);
  await refreshChats();
  await rest();
  assert.deepEqual(missing(first.fake), []);
});
test('all chats are on one page and one is deleted elsewhere: it goes, with one more page to be sure', async t => {
  const { fake } = await open(t, 'new', { before: many(9) });
  await rest();
  elsewhere.remove(fake, 4);
  await refreshChats();
  await rest();
  assert.deepEqual([missing(fake), gone(fake), pages(fake)], [[], [], [0, 0, 0]]);
  await refreshChats();
  await rest();
  assert.equal(pages(fake).length, 4, 'and nothing is asked for twice after that');
});
test('a first page that is another each time, with more behind it or not: once that was given up, the next look asks for one page', async t => {
  const { fake } = await open(t, 'new', { before: many(35) });
  await rest();
  const { call } = fake;
  let n = 0;
  fake.call = async (op, args) => { const got = await call(op, args); return op === 'chat.list' && !args.page && (n += 1) % 2 ? { items: got.items.slice(1 + n % 5), more: false } : got; };
  await again();
  await rest(24);
  assert.deepEqual([S.chat.rail.more, S.chat.rail.isCut, missing(fake)], [false, true, []]);
  fake.call = call;
  const before = pages(fake).length;
  await refreshChats();
  await rest();
  assert.deepEqual(pages(fake).slice(before), [0]);
});
/** What the user does here: CodeMie has it at once, and the list too. */
const own = {
  remove: (fake, i) => { const [c] = fake.data.chats.splice(i, 1); forgetChat(c.id); },
  use: (fake, i) => { const { id } = fake.data.chats[i]; elsewhere.use(fake, i); noteChat({ id, name: id, folder: null, pinned: false, assistants: [], turns: [] }, { now: true }); },
};
test('what is changed here while they are read is no try: a change in each of three readings running, and all are here', async t => {
  for (const did of ['remove', 'use']) {
    for (const isFirst of [true, false]) {
      // When the third page has come, on the way up: then a chat comes twice, or is left out.
      const at = isFirst ? [5, 9, 13] : [3, 7, 11];
      const what = Object.fromEntries(at.map(n => [n, f => own[did](f, did === 'use' ? 15 : 2)]));
      let end;
      const { fake } = await open(t, 'new', { before: f => { many(35)(f); if (isFirst) end = between(f, what); } });
      await rest(24);
      if (!isFirst) { end = between(fake, what); await again(); await rest(); }
      assert.deepEqual([S.chat.rail.isCut, S.chat.rail.more, missing(fake), gone(fake), end()], [false, false, [], [], isFirst ? 19 : 17], `${did}, ${isFirst ? 'first' : 'later'}`);
    }
  }
});
test('however often something is changed here, a reading has its end: 76 pages of 2,000 chats at first, and 67 later', async t => {
  const all = Object.fromEntries(Array.from({ length: 400 }, (_, i) => [i, f => S.chat.rail.items.length && own.use(f, 300)]));
  const { fake } = await open(t, 'new', { before: many(2_000, 200) });
  await rest(24);
  const end = between(fake, all);
  S.chat.rail.whole = 1;
  await refreshChats();
  await rest(90);
  assert.deepEqual([end(), S.chat.rail.more, S.chat.rail.isCut, missing(fake)], [67, false, true, []]);
  let last;
  await open(t, 'new', { before: f => { many(2_000, 200)(f); last = between(f, all); } });
  await rest(100);
  assert.deepEqual([last(), S.chat.rail.more, S.chat.rail.isCut], [76, false, true]);
});
test('a chat that is made or deleted here while they are read', async t => {
  const { fake, frame } = await open(t, 'new', { before: f => { many(35)(f); f.held = f.hold('chat.list'); } });
  const steps = [fake.held, ...Array.from({ length: 4 }, () => fake.hold('chat.list'))];
  for (const [i, step] of steps.entries()) {
    step.release();
    await settle();
    if (i === 1) { await frame.click('chat-menu', { id: 'ch-3' }); await frame.click('delete-chat'); }
    if (i === 3) { await frame.click('chat-menu', { id: 'ch-12' }); await frame.click('delete-chat'); }
  }
  await rest();
  assert.deepEqual([missing(fake), gone(fake), S.chat.rail.isCut], [[], [], false]);
});
