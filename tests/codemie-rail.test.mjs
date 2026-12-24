// Beside the thread: the list of chats with its menus, the bar above the thread, and the panel.
import assert from 'node:assert/strict';
import test from 'node:test';
import { S } from '../plugins/codemie/ui/kit.js';
import { refreshChats } from '../plugins/codemie/ui/chats.js';
import { byDay } from '../plugins/codemie/ui/rail.js';
import { begin, boxOf, listed, notice, open, send, step, thread, words } from './helpers/chat-page.mjs';
import { answer, turn } from './helpers/fake-codemie.mjs';
import { settle } from './helpers/fake-frame.mjs';
import { same } from './helpers/same.mjs';

// ---------------------------------------------------------------- the list of chats
/** 60 older chats, of which the list never gets the last ones: their page doesn’t come. */
const older = f => {
  for (let i = 0; i < 60; i += 1) f.data.chats.push({ ...f.data.chats[1], id: `ch-old-${i}`, name: i === 58 ? 'Winter leaves' : `Old chat ${i}`, updated: '2025-01-01T09:00:00Z' });
  const { call } = f;
  f.call = (op, args) => (op === 'chat.list' && args.page > 0 ? new Promise(() => {}) : call(op, args));
};
test('days: today, yesterday, a week, a month, older, and no date at all', () => {
  const now = new Date(2026, 11, 23, 10);
  const at = back => new Date(2026, 11, 23 - back, 9).toISOString();
  const chats = [0, 1, 3, 20, 90].map(b => ({ id: `d${b}`, updated: at(b) }));
  assert.deepEqual(byDay([...chats, { id: 'none', updated: null }], now).map(([label, list]) => [label, list.map(c => c.id)]),
    [['Today', ['d0']], ['Yesterday', ['d1']], ['Last 7 days', ['d3']], ['Last 30 days', ['d20']], ['Older', ['d90', 'none']]]);
});
test('search: here at once, in all chats from three letters on, and only the last question counts', async t => {
  const { fake, frame } = await open(t, 'new');
  fake.data.chats.push({ ...fake.data.chats[1], id: 'ch-far', name: 'Autumn leaves' });
  t.mock.timers.enable({ apis: ['setTimeout'] });
  await frame.type('find-chat', 'au');
  const rail = () => words(listed(frame));
  assert.match(rail(), /Autumn figures/);
  assert.equal(fake.asked('chat.search').length, 0);
  await frame.type('find-chat', 'aut');
  await frame.type('find-chat', 'autumn');
  assert.match(rail(), /Looking in all chats/);
  t.mock.timers.tick(300);
  await settle();
  assert.deepEqual(fake.asked('chat.search'), [{ query: 'autumn' }]);
  assert.match(rail(), /Autumn figures.*Autumn leaves/);
  await frame.type('find-chat', 'zzz');
  t.mock.timers.tick(300);
  await settle();
  assert.match(rail(), /No chat matches/);
});
test('a search with a message that isn’t sent above it: the chats that were found have a heading of their own', async t => {
  const { frame } = await open(t, 'new/as-ledger');
  const heads = () => frame.doc.querySelectorAll('.rail h2').map(h => h.textContent.trim());
  await frame.type('find-chat', 'tide');
  assert.deepEqual(heads(), [], 'there is nothing to tell them from');
  await frame.type('find-chat', '');
  await frame.write('Half a question');
  await frame.show('chat', 'ch-1');
  await frame.type('find-chat', 'tide');
  assert.match(words(listed(frame)), /Not sent Half a question Chats Low tide on Friday/);
  assert.deepEqual(heads(), ['Not sent', 'Chats']);
});
test('an assistant without a name isn’t offered: CodeMie doesn’t give one that is deleted, or not to be seen any more', async t => {
  const { frame } = await open(t, 'new', { before: f => {
    const [one, two] = f.data.chats;
    f.data.chats = [one, { ...two, id: 'ch-lost', name: 'An old chat', updated: '2026-12-19T10:00:00Z', assistant: { id: 'as-lost', name: null } }, two];
  } });
  const offered = place => frame.doc.querySelectorAll(`${place} [data-act=new-with]`).map(b => b.dataset.id);
  assert.deepEqual([offered('.rail'), offered('.welcome')], [['as-ledger', 'as-tides'], ['as-tides']]);
  assert.doesNotMatch(words(frame.html()), /Untitled/);
  assert.match(words(listed(frame)), /An old chat/, 'its chats are there as before');
});
test('a chat’s menu: pin, rename, move, a new folder, delete', async t => {
  const { fake, frame } = await open(t, 'ch-2');
  const chat = () => fake.data.chats.find(c => c.id === 'ch-2');
  await frame.click('chat-menu', { id: 'ch-2' });
  await frame.click('pin-chat');
  assert.equal(chat().pinned, true);
  await frame.click('chat-menu', { id: 'ch-2' });
  await frame.click('rename-chat');
  const field = frame.doc.querySelector('.plug-sheet input');
  field.value = 'Tides';
  field.focus();
  await frame.key('Enter');
  assert.equal(chat().name, 'Tides');
  assert.match(frame.html(), /<h1 class="cut" title="Tides">/);
  await frame.click('chat-menu', { id: 'ch-2' });
  await frame.click('move-chat');
  await frame.click('move-to', { name: 'Planning' });
  assert.equal(chat().folder, 'Planning');
  await frame.click('chat-menu', { id: 'ch-2' });
  await frame.click('move-chat');
  await frame.click('new-folder', { id: 'ch-2' });
  frame.doc.querySelector('.plug-sheet input').value = 'Sea';
  await frame.click('save-folder');
  assert.deepEqual([fake.data.folders, chat().folder], [['Planning', 'Sea'], 'Sea']);
  fake.fail('chat.pin', 'offline');
  await frame.click('chat-menu', { id: 'ch-2' });
  await frame.click('pin-chat');
  assert.match(frame.notices.at(-1), /Can’t reach/);
  assert.match(words(listed(frame)), /Pinned.*Tides/, 'refused: it is as before');
  fake.answer = false;
  await frame.click('chat-menu', { id: 'ch-2' });
  await frame.click('delete-chat');
  assert.ok(chat());
  fake.answer = true;
  await frame.click('chat-menu', { id: 'ch-2' });
  await frame.click('delete-chat');
  assert.equal(chat(), undefined);
  assert.equal(frame.went.at(-1), 'chat/new');
  assert.doesNotMatch(frame.html(), /Tides/);
});
test('looking for answers in other chats: one timer, however quickly chats are opened', async t => {
  const { fake, frame } = await open(t);
  const stream = await send(fake, frame);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const held = [fake.hold('chat.running'), fake.hold('chat.running')];
  await frame.show('chat', 'ch-2');
  await frame.show('chat', 'new');
  held[0].release();
  held[1].release();
  await settle();
  const before = fake.asked('chat.running').length;
  t.mock.timers.tick(4_000);
  await settle();
  assert.equal(fake.asked('chat.running').length, before + 1);
  frame.doc.hidden = true;
  t.mock.timers.tick(4_000);
  await settle();
  const looked = fake.asked('chat.running').length;
  t.mock.timers.tick(60_000);
  await settle();
  assert.equal(fake.asked('chat.running').length, looked, 'nobody asks while the window is hidden');
  frame.doc.hidden = false;
  frame.doc.fire('visibilitychange');
  await settle();
  assert.equal(fake.asked('chat.running').length, looked + 1);
  fake.end(stream);
  await settle();
});
test('a chat named later: the bar and the list say the same', async t => {
  const { fake, frame } = await open(t, 'new/as-ledger');
  const stream = await send(fake, frame, 'How was the winter in the harbor?');
  const title = () => frame.doc.querySelector('h1').textContent;
  assert.equal(title(), 'How was the winter in the harbor?');
  fake.data.chats[0].name = 'Harbor winter';
  fake.end(stream);
  await settle();
  frame.html();
  assert.equal(title(), 'Harbor winter');
  assert.match(words(listed(frame)), /Harbor winter/);
});

// ---------------------------------------------------------------- the bar and the panel
test('the bar: what it used, files, share, export, clear', async t => {
  const files = [{ file: 'ZmlsZS0x', name: 'figures.csv', type: 'text/csv', picture: false }];
  const { fake, frame } = await open(t, 'ch-1', { before: f => { f.data.chats[0].turns = [turn(0, 'How did autumn go?', [answer('Well.', { files })], { files })]; } });
  await frame.click('usage');
  assert.match(words(frame.menu()), /Sent to the model 1 200 tokens Answers 300 tokens Cost \$0\.02/);
  await frame.click('chat-files');
  assert.equal(frame.doc.querySelectorAll('.pop [data-act=file]').length, 1, 'one file, however often it is named');
  await frame.click('export-chat');
  await frame.click('export-chat-as', { format: 'json' });
  assert.deepEqual([fake.asked('chat.export'), frame.notices.at(-1)], [[{ chat: 'ch-1', format: 'json' }], 'Saved as Autumn figures.json.']);
  await frame.click('export-answer');
  assert.equal(frame.doc.querySelectorAll('.pop [data-format=json]').length, 0);
  await frame.click('export-answer-as', { format: 'pdf' });
  assert.deepEqual(fake.asked('chat.export').at(-1), { chat: 'ch-1', format: 'pdf', turn: 0, answer: 0 });
  await frame.click('share-chat');
  assert.match(words(frame.sheet.html), /Link to this chat Autumn figures It opens for anyone/);
  await frame.click('copy-share');
  assert.deepEqual(frame.copied, ['https://codemie.example.com/share/ch-1']);
  await frame.key('Escape');
  await frame.click('head-menu');
  await frame.click('clear-chat');
  assert.match(words(thread(frame)), /no messages in this chat/);
  await frame.click('head-menu');
  await frame.click('new-with');
  assert.equal(frame.went.at(-1), 'chat/new/as-ledger');
});
test('a chat’s link that comes when the user has gone on: no sheet, but a notice that says whose it is and where', async t => {
  const TOLD = 'The link to “Autumn figures” is ready. To copy it, press Share… in that chat once more.';
  const ways = {
    'another chat': [frame => frame.show('chat', 'ch-2')], 'a new chat': [frame => frame.show('chat', 'new')],
    'another page': [frame => frame.show('assistants')],
    // Connect shows no notice of a plugin that isn't on screen.
    'a page of Connect’s': [frame => frame.hide(), frame => frame.show('chat', 'ch-2')],
    'a sheet with words in it': [async frame => { await frame.click('chat-menu', { id: 'ch-1' }); await frame.click('rename-chat'); frame.sheet.box.querySelector('input').value = 'Winter'; }],
  };
  for (const [name, [leave, back]] of Object.entries(ways)) {
    const { fake, frame } = await open(t);
    const held = fake.hold('chat.share');
    await frame.click('share-chat');
    await leave(frame);
    held.release();
    await settle();
    if (back) { assert.deepEqual(frame.notices, [], name); await back(frame); }
    assert.deepEqual([frame.notices, frame.sheet?.box.querySelector('input')?.value], [[TOLD], name === 'a sheet with words in it' ? 'Winter' : undefined], name);
  }
  // Who left and came back is there.
  const { fake, frame } = await open(t);
  const held = fake.hold('chat.share');
  await frame.click('share-chat');
  await frame.show('chat', 'ch-2');
  await frame.show('chat', 'ch-1');
  held.release();
  await settle();
  assert.equal(frame.sheet.label, 'Link to this chat');
});
test('a chat’s link that comes when the chat was deleted, or for somebody who has signed in since, isn’t spoken of', async t => {
  for (const isGone of [true, false]) {
    const { fake, frame } = await open(t);
    const held = fake.hold('chat.share');
    await frame.click('share-chat');
    if (isGone) { await frame.click('head-menu'); await frame.click('delete-chat'); fake.data.chats.push({ ...fake.data.chats[0], id: 'ch-1' }); } else {
      await frame.section();
      await frame.click('sign-out');
      fake.person = { username: 'oskar.lind', name: 'Oskar Lind' };
      await frame.click('sign-in');
    }
    const said = frame.notices.length;
    held.release();
    await settle();
    assert.deepEqual([frame.notices.slice(said), !!frame.sheet], [[], false]);
  }
});
test('the panel: what a tool asks first, and how much of the steps is shown', async t => {
  const { fake, frame } = await open(t, 'ch-1', { before: f => { f.data.chats[0].turns[0].answers[0].steps = [step('s-1')]; } });
  await frame.click('toggle-panel');
  assert.equal(frame.find('policy', { id: 'smart' }).getAttribute('aria-pressed'), 'true');
  fake.answer = false;
  await frame.click('policy', { id: 'auto' });
  assert.equal(frame.find('policy', { id: 'smart' }).getAttribute('aria-pressed'), 'true', 'Connect’s dialog was closed');
  fake.answer = true;
  await frame.click('policy', { id: 'ask' });
  assert.deepEqual(fake.asked('chat.policy').at(-1), { chat: 'ch-1', assistant: 'as-ledger', policy: 'ask' });
  assert.equal(frame.find('policy', { id: 'ask' }).getAttribute('aria-pressed'), 'true');
  assert.match(words(thread(frame)), /Read 1 file|Read a file/);
  await frame.click('level', { id: 'hidden' });
  assert.ok(!frame.doc.querySelector('.steps'));
  await frame.click('level', { id: 'full' });
  assert.ok(frame.doc.querySelector('.steps .step-list'));
  await frame.show('chat', 'ch-2');
  assert.equal(frame.find('level', { id: 'summary' }).getAttribute('aria-pressed'), 'true', 'each chat has its own');
});
test('the panel: a fixed policy, and a CodeMie that can’t hold tools back, are said', async t => {
  const { frame } = await open(t, 'ch-1', { before: f => Object.assign(f.data.assistants[0], { policyLocked: true, policy: 'ask' }) });
  await frame.click('toggle-panel');
  assert.match(words(frame.html()), /Ask before every tool\. That can’t be changed here\./);
  assert.ok(!frame.doc.querySelector('[data-act=policy]'));
  const other = await open(t, 'ch-1', { features: { approvals: false } });
  await other.frame.click('toggle-panel');
  assert.match(words(other.frame.html()), /they run without asking/);
});
test('the panel: a tool is on, off, or as the assistant is set', async t => {
  const { frame } = await open(t);
  await frame.click('toggle-panel');
  const value = () => frame.find('tool', { key: 'web' }).value;
  assert.equal(value(), '');
  await frame.change('tool', 'on', { key: 'web' });
  await frame.click('toggle-panel');
  await frame.click('toggle-panel');
  assert.equal(value(), 'on');
  await frame.change('tool', '', { key: 'web' });
  await frame.show('chat', 'ch-2');
  assert.equal(value(), '');
});

// ---------------------------------------------------------------- what the list says is so
test('a chat’s menus lead to its page in CodeMie', async t => {
  const { frame } = await open(t);
  await frame.click('chat-menu', { id: 'ch-2' });
  await frame.follow('Open in CodeMie');
  await frame.click('head-menu');
  await frame.follow('Open in CodeMie');
  assert.deepEqual(frame.opened, ['https://codemie.example.com/chats/ch-2', 'https://codemie.example.com/chats/ch-1']);
});
test('“Answering” beside a chat ends with its answer, however that ended', async t => {
  const { fake, frame } = await open(t);
  const answering = () => frame.main.querySelectorAll('.rail [aria-label=Answering]').length;
  // Connect let the stream go, and CodeMie has the answer.
  const stream = await send(fake, frame);
  fake.write(stream, 'Colder.');
  await settle();
  assert.equal(answering(), 1);
  fake.drop(stream);
  await settle();
  frame.html();
  assert.equal(answering(), 0);
  // Its messages can't be deleted before it is stopped.
  await send(fake, frame, 'And spring?');
  const clear = async () => { await frame.click('head-menu'); await frame.click('clear-chat'); };
  await clear();
  assert.equal(notice(frame), 'CodeMie is still answering in this chat. Stop it first.');
  assert.equal(answering(), 1);
  await frame.click('stop');
  await clear();
  assert.equal(notice(frame), 'The messages were deleted.');
  assert.equal(answering(), 0);
});
test('an older look at what runs doesn’t hide an answer that has just begun', async t => {
  const { fake, frame } = await open(t);
  const { call } = fake;
  let release;
  const gate = new Promise(done => { release = done; });
  fake.call = async (op, args) => { const got = await call(op, args); if (op === 'chat.running') await gate; return got; };
  await frame.show('chat', 'ch-2');
  fake.call = call;
  const stream = await send(fake, frame);
  release();
  await settle();
  assert.equal(frame.main.querySelectorAll('.rail [aria-label=Answering]').length, 1);
  fake.end(stream);
  await settle();
});
test('chats whose answer ended elsewhere don’t pile up', async t => {
  const { fake, frame } = await open(t, 'new', { before: f => { for (let i = 0; i < 14; i += 1) f.data.chats.push({ ...f.data.chats[1], id: `ch-old-${i}`, turns: f.data.chats[1].turns.map(x => ({ ...x, answers: [...x.answers] })) }); } });
  for (let i = 0; i < 14; i += 1) {
    const { stream } = await fake.call('chat.send', { chat: `ch-old-${i}`, assistant: 'as-tides', text: 'And now?', files: [] });
    await frame.show('chat', `ch-old-${i}`);
    await frame.show('chat', 'new');
    fake.end(stream);
    await settle();
  }
  await frame.show('assistants');
  await frame.show('chat', 'ch-1');
  assert.ok(S.chat.kept.size <= 8, `${S.chat.kept.size} are kept`);
});
test('search: a deleted chat leaves it, and coming back to a search goes on with it', async t => {
  const { fake, frame } = await open(t, 'new', { before: f => {
    for (let i = 0; i < 60; i += 1) f.data.chats.push({ ...f.data.chats[1], id: `ch-old-${i}`, name: i === 58 ? 'Autumn leaves' : `Old chat ${i}`, updated: '2025-01-01T09:00:00Z' });
  } });
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const rail = () => words(listed(frame));
  await frame.type('find-chat', 'autumn');
  await frame.show('assistants');
  await frame.show('chat', 'new');
  assert.doesNotMatch(rail(), /No chat matches/);
  t.mock.timers.tick(300);
  await settle();
  assert.match(rail(), /Autumn figures.*Autumn leaves/);
  await frame.click('chat', { id: 'ch-old-58' });
  await settle();
  await frame.click('chat-menu', { id: 'ch-1' });
  await frame.click('delete-chat');
  assert.doesNotMatch(rail(), /Autumn figures/);
  fake.data.chats.splice(0);
});
test('a name that CodeMie doesn’t take stays in its field', async t => {
  const { fake, frame } = await open(t);
  const field = () => frame.doc.querySelector('.plug-sheet input');
  fake.fail('chat.rename', 'offline');
  await frame.click('chat-menu', { id: 'ch-2' });
  await frame.click('rename-chat');
  field().value = 'Tides';
  await frame.click('save-name');
  assert.equal(field()?.value, 'Tides');
  assert.match(frame.notices.at(-1), /Can’t reach/);
  assert.match(words(listed(frame)), /Low tide on Friday/);
  fake.heal('chat.rename');
  await frame.click('save-name');
  same(frame.sheet, null);
  assert.match(words(listed(frame)), /Tides/);
  fake.fail('chat.newFolder', 'offline');
  await frame.click('new-folder');
  field().value = 'Sea';
  await frame.click('save-folder');
  assert.equal(field()?.value, 'Sea');
  assert.doesNotMatch(words(listed(frame)), /Sea/);
  fake.heal('chat.newFolder');
  const held = fake.hold('chat.newFolder');
  await frame.click('save-folder');
  await frame.click('save-folder');
  held.release();
  await settle();
  same(frame.sheet, null);
  assert.deepEqual(fake.data.folders, ['Planning', 'Sea']);
});
test('a name saved late doesn’t close another sheet', async t => {
  const { fake, frame } = await open(t);
  const field = () => frame.doc.querySelector('.plug-sheet input');
  await frame.click('chat-menu', { id: 'ch-2' });
  await frame.click('rename-chat');
  field().value = 'Tides';
  const held = fake.hold('chat.rename');
  await frame.click('save-name');
  await frame.key('Escape');
  await frame.click('chat-menu', { id: 'ch-1' });
  await frame.click('rename-chat');
  field().value = 'Harvest';
  held.release();
  await settle();
  assert.equal(field()?.value, 'Harvest');
});
test('a comment about an answer isn’t lost: not when CodeMie refuses it, nor when its chat was let go', async t => {
  const { fake, frame } = await open(t);
  await frame.click('rate', { mark: 'down' });
  frame.doc.querySelector('.plug-sheet textarea').value = 'It missed two issues';
  fake.fail('chat.rate', 'offline');
  await frame.click('send-comment');
  assert.equal(frame.doc.querySelector('.plug-sheet textarea')?.value, 'It missed two issues');
  fake.heal('chat.rate');
  S.chat.kept.delete('ch-1');
  await frame.click('send-comment');
  assert.deepEqual(fake.asked('chat.rate').at(-1), { chat: 'ch-1', turn: 0, answer: 0, mark: 'down', comment: 'It missed two issues' });
  same(frame.sheet, null);
});
test('odd messages don’t stop the list, the files of a chat or its bar', async t => {
  const { frame } = await open(t, 'ch-1', { before: f => { f.data.chats[0].turns = [{ index: 0, user: null, answers: [answer('To nobody.', { files: null })] }, { index: 1, user: { text: null, files: null, date: null }, answers: null }]; } });
  await frame.click('chat-files');
  assert.match(words(frame.menu()), /No files yet/);
  assert.match(words(listed(frame)), /Autumn figures/);
});
test('a list that was on its way when a chat was pinned doesn’t take the pin back', async t => {
  const { fake, frame } = await open(t);
  const { call } = fake;
  let release;
  const gate = new Promise(done => { release = done; });
  fake.call = async (op, args) => { const got = await call(op, args); if (op === 'chat.list') await gate; return got; };
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() + 60_000 });
  await frame.show('chat', 'ch-2');
  fake.call = async (op, args) => { const got = await call(op, args); if (op === 'chat.pin') { release(); await settle(); } return got; };
  await frame.click('chat-menu', { id: 'ch-2' });
  await frame.click('pin-chat');
  await settle();
  assert.match(words(listed(frame)), /Pinned.*Low tide on Friday.*Recent assistants/);
});
test('an answer in a shape nobody expects: said in words, in its own place', async t => {
  const { fake, frame } = await open(t);
  const { call } = fake;
  fake.call = async (op, args) => (['chat.list', 'chat.get'].includes(op) ? { items: null, turns: null } : call(op, args));
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() + 60_000 });
  await frame.show('chat', 'ch-2');
  assert.match(words(listed(frame)), /Low tide on Friday.*CodeMie had a problem\. Try again/);
  assert.match(words(thread(frame)), /CodeMie had a problem/);
  fake.call = call;
  await frame.click('chats-again');
  await frame.click('again');
  assert.match(words(thread(frame)), /When is low tide\?/);
});
test('a chat is deleted after its page was left: the user stays where they are, and comes back to a new one', async t => {
  const { fake, frame } = await open(t);
  const held = fake.hold('chat.remove');
  await frame.click('head-menu');
  await frame.click('delete-chat');
  await frame.show('assistants');
  const went = frame.went.length;
  held.release();
  await settle();
  assert.equal(frame.went.length, went, 'it took the user to the chats');
  await frame.show('chat', '');
  assert.doesNotMatch(words(thread(frame)), /This chat is gone/);
  assert.match(frame.main.querySelector('.thread-head').textContent, /New chat/);
});
test('a second chat is deleted while the first deletion is on its way: CodeMie is asked for each, and only what it deleted goes', async t => {
  const { fake, frame } = await open(t, 'ch-2');
  await frame.write('Words in the second');
  await frame.show('chat', 'ch-1');
  const held = [fake.hold('chat.remove'), fake.hold('chat.remove')];
  const remove = async id => { await frame.click('chat-menu', { id }); await frame.click('delete-chat', { id }); };
  await remove('ch-1');
  await remove('ch-2');
  assert.deepEqual([fake.asked('chat.remove'), frame.notices], [[{ chat: 'ch-1' }, { chat: 'ch-2' }], []]);
  assert.match(words(listed(frame)), /Autumn figures.*Low tide/);
  held[0].release();
  await settle();
  assert.deepEqual([S.chat.rail.items.map(c => c.id), frame.notices], [['ch-2'], ['The chat was deleted.']]);
  // The user says No to the second: it and its words stay.
  fake.answer = false;
  held[1].release();
  await settle();
  assert.deepEqual([S.chat.rail.items.map(c => c.id), frame.notices.length], [['ch-2'], 1]);
  await frame.show('chat', 'ch-2');
  assert.equal(boxOf(frame).value, 'Words in the second');
});
test('the same chat is deleted twice, and the user says No: it stays', async t => {
  const { fake, frame } = await open(t);
  const held = fake.hold('chat.remove');
  for (const _ of [1, 2]) { await frame.click('chat-menu', { id: 'ch-2' }); await frame.click('delete-chat', { id: 'ch-2' }); }
  fake.answer = false;
  held.release();
  await settle();
  assert.deepEqual([fake.asked('chat.remove').length, frame.notices], [1, []]);
  assert.match(words(listed(frame)), /Low tide/);
});
test('a deleted chat takes along what was typed in it', async t => {
  const { frame } = await open(t, 'ch-2');
  await frame.write('And Sunday?');
  await frame.click('chat-menu', { id: 'ch-2' });
  await frame.click('delete-chat');
  await frame.show('chat', 'ch-2');
  assert.equal(boxOf(frame).value, '');
});
test('“Not sent” is listed whatever the list of chats does: while it is read, when it can’t be, and during a search', async t => {
  const { fake, frame } = await open(t, 'new/as-ledger', { before: f => { f.data.chats.length = 0; } });
  await frame.write('Half a question');
  await frame.show('chat', 'new/as-tides');
  const says = rest => assert.match(words(listed(frame)), new RegExp(`Not sent.*Half a question.*${rest}`));
  says('Your chats will be listed here');
  S.chat.rail.at = 0;
  const held = fake.hold('chat.list');
  await frame.show('assistants');
  await frame.show('chat', 'new/as-tides');
  says('Loading your chats');
  fake.fail('chat.list', 'offline');
  held.release();
  await settle();
  says('Can’t reach');
  await frame.type('find-chat', 'zz');
  says('No chat matches');
});
test('a row that comes on top doesn’t take the keyboard from the chat that had it', async t => {
  const { fake, frame } = await open(t, 'new/as-ledger');
  const on = () => { const { act, id } = frame.doc.activeElement.dataset; return [act, id]; };
  const held = await begin(fake, frame, 'First');
  await frame.show('chat', 'ch-1');
  frame.find('chat', { id: 'ch-2' }).focus();
  fake.fail('chat.send', 'offline');
  held.release();
  await settle();
  assert.match(words(listed(frame)), /Not sent/);
  assert.deepEqual(on(), ['chat', 'ch-2']);
  // Another chat comes on top, while the menu button has the keyboard.
  fake.heal('chat.send');
  frame.find('chat-menu', { id: 'ch-2' }).focus();
  fake.data.chats.unshift({ ...fake.data.chats[1], id: 'ch-3', name: 'New one', updated: new Date().toISOString() });
  await refreshChats();
  await settle();
  assert.match(words(listed(frame)), /New one/);
  assert.deepEqual(on(), ['chat-menu', 'ch-2']);
  // Its own row goes: Return must not open the one that is there now.
  fake.data.chats = fake.data.chats.filter(c => c.id !== 'ch-2');
  await refreshChats();
  await settle();
  assert.equal(frame.doc.activeElement.dataset.input, 'find-chat');
});
test('a row that goes with its own click gives the keyboard to the message box', async t => {
  const { fake, frame } = await open(t, 'new/as-ledger');
  const isInBox = () => frame.doc.activeElement === boxOf(frame);
  await frame.write('Half a question');
  await frame.show('chat', 'ch-1');
  await frame.click('new-with', { id: 'as-ledger' });
  assert.ok(isInBox(), 'the message under “Not sent” is open');
  await frame.show('chat', 'ch-2');
  await frame.click('chat-menu', { id: 'ch-2' });
  await frame.click('delete-chat');
  assert.equal(fake.data.chats.length, 1);
  assert.ok(isInBox(), 'a new chat is open');
});
test('a chat that is listed twice keeps the keyboard on the row that had it; a link that goes gives it to the search', async t => {
  const { fake, frame } = await open(t, 'ch-2');
  await frame.click('rail-part', { id: 'folders' });
  await frame.click('folder', { name: 'Planning' });
  const rows = () => frame.doc.querySelectorAll('.rail-list [data-act=chat]').filter(x => x.dataset.id === 'ch-1');
  assert.equal(rows().length, 2, 'pinned, and in its folder');
  rows()[1].focus();
  await refreshChats();
  await settle();
  same(frame.doc.activeElement, rows()[1]);
  fake.fail('chat.search', 'offline');
  t.mock.timers.enable({ apis: ['setTimeout'] });
  await frame.type('find-chat', 'zzz');
  t.mock.timers.tick(300);
  await settle();
  await frame.click('find-chat-again');
  assert.equal(frame.doc.activeElement.dataset.input, 'find-chat');
});
test('a search result comes in above the row with the keyboard: it stays with its chat', async t => {
  const { fake, frame } = await open(t, 'ch-1');
  await frame.type('find-chat', 'tide');
  const held = fake.hold('chat.search');
  frame.find('chat', { id: 'ch-2' }).focus();
  fake.data.chats.unshift({ ...fake.data.chats[1], id: 'ch-3', name: 'High tide', updated: new Date().toISOString() });
  await refreshChats();
  held.release();
  await settle();
  assert.match(words(listed(frame)), /High tide.*Low tide/);
  assert.equal(frame.doc.activeElement.dataset.id, 'ch-2');
});

test('a chat that was found, but isn’t here yet: it has the same menu, and goes where it is put', async t => {
  const { fake, frame } = await open(t, 'new', { before: older });
  const rail = () => words(listed(frame)).replace(/ [A-Z]{2}(?= )/g, '');
  const find = async q => { t.mock.timers.enable({ apis: ['setTimeout'] }); await frame.type('find-chat', q); t.mock.timers.tick(300); t.mock.timers.reset(); await settle(); };
  await find('winter');
  await frame.click('chat-menu', { id: 'ch-old-58' });
  await frame.click('rename-chat');
  frame.doc.querySelector('.plug-sheet input').value = 'Snow';
  await frame.click('save-name');
  assert.match(rail(), /Snow/);
  assert.doesNotMatch(rail(), /Winter leaves/);
  await frame.click('chat-menu', { id: 'ch-old-58' });
  await frame.click('pin-chat');
  assert.equal(fake.data.chats.at(-2).pinned, true);
  await find('');
  assert.match(rail(), /Pinned Autumn figures Snow/);
  await refreshChats();
  assert.match(rail(), /Pinned.*Snow.*Recent assistants/, 'the page that is read anew has the newest chats only');
  await frame.click('chat-menu', { id: 'ch-old-58' });
  await frame.click('delete-chat');
  assert.doesNotMatch(rail(), /Snow/);
});
test('an older chat, opened by its address, comes into the list when it is pinned', async t => {
  const { fake, frame } = await open(t, 'ch-old-58', { before: older });
  assert.doesNotMatch(words(listed(frame)), /Winter leaves/);
  fake.fail('chat.pin', 'offline');
  await frame.click('head-menu');
  await frame.click('pin-chat');
  assert.doesNotMatch(words(listed(frame)), /Pinned.*Winter leaves.*Recent assistants/);
  fake.heal('chat.pin');
  await frame.click('head-menu');
  await frame.click('pin-chat');
  assert.match(words(listed(frame)), /Pinned Autumn figures Winter leaves/);
});
test('another chat’s answer that failed isn’t marked as a new answer', async t => {
  for (const [state, label] of [['done', 'New answer'], ['error', 'The answer failed']]) {
    const { fake, frame } = await open(t);
    const stream = await send(fake, frame);
    t.mock.timers.enable({ apis: ['setTimeout'] });
    await frame.show('chat', 'ch-2');
    fake.end(stream, state, state === 'error' ? { code: 'limit', message: 'The budget is used up.' } : null);
    t.mock.timers.tick(4_000);
    await settle();
    assert.equal(frame.doc.querySelector('.rail .dot')?.getAttribute('aria-label'), label);
    t.mock.timers.reset();
    await frame.click('chat', { id: 'ch-1' });
    assert.ok(!frame.doc.querySelector('.rail .dot'));
  }
});
test('a narrow window: the list goes with a click beside it, not with one in it or in its menus', async t => {
  const { frame } = await open(t);
  const isOpen = () => /with-rail/.test(frame.doc.querySelector('.cmx.chat').className);
  await frame.click('toggle-rail');
  assert.ok(isOpen());
  await frame.click('rail-part', { id: 'folders' });
  await frame.click('folder', { name: 'Planning' });
  await frame.click('chat-menu', { id: 'ch-2' });
  await frame.click('pin-chat');
  assert.ok(isOpen());
  frame.doc.fire('click', frame.doc.querySelector('.msgs'));
  await settle();
  assert.ok(!isOpen());
  await frame.click('toggle-rail');
  await frame.click('toggle-panel');
  assert.ok(!isOpen(), 'the settings open in its place');
  assert.ok(frame.doc.querySelector('.config-slot .config'));
  await frame.click('toggle-rail');
  await frame.click('toggle-rail');
  assert.ok(!isOpen());
});
