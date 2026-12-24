// A message on its way: whose draft and choices it was, whatever is opened meanwhile, what a new chat
// brings, and changing the last message.
import assert from 'node:assert/strict';
import test from 'node:test';
import { begin, boxOf as box, chips, choose, endAll, hint, last, notice, open, sent, words } from './helpers/chat-page.mjs';
import { answer, turn } from './helpers/fake-codemie.mjs';
import { settle } from './helpers/fake-frame.mjs';
import { dispatch, S } from '../plugins/codemie/ui/kit.js';

// ---------------------------------------------------------------- whose draft and choices
test('each chat has its own draft; a new chat’s goes along when it gets its id', async t => {
  const { fake, frame } = await open(t);
  await frame.write('For the first');
  await frame.show('chat', 'ch-2');
  assert.equal(box(frame).value, '');
  await frame.write('For the second');
  await frame.show('assistants');
  await frame.show('chat', 'ch-1');
  assert.equal(box(frame).value, 'For the first');
  await frame.show('chat', 'new/as-tides');
  await frame.write('When is high tide?');
  const held = fake.hold('chat.send');
  await frame.key('Enter');
  await frame.write('And low?');
  held.release();
  await settle();
  assert.equal(frame.went.at(-1), 'chat/ch-new-1');
  assert.equal(box(frame).value, 'And low?');
  assert.equal(fake.asked('chat.get').filter(a => a.chat === 'ch-new-1').length, 0, 'it is all here: nothing is read');
  assert.match(words(frame.main.querySelector('.msgs').innerHTML), /When is high tide\?.*Tide planner/);
  assert.match(words(frame.main.querySelector('.rail').innerHTML), /When is high tide\?/);
  fake.end(await last(fake));
  await settle();
  await frame.show('chat', 'new');
  assert.equal(box(frame).value, '');
  await frame.show('chat', 'ch-2');
  assert.equal(box(frame).value, 'For the second');
});
test('a new chat is sent and left at once: the user stays where they went', async t => {
  const { fake, frame } = await open(t, 'new/as-tides');
  await frame.write('When is high tide?');
  const held = fake.hold('chat.send');
  await frame.key('Enter');
  await frame.show('chat', 'ch-1');
  await frame.write('Autumn');
  held.release();
  await settle();
  assert.deepEqual(frame.went, []);
  assert.equal(box(frame).value, 'Autumn');
  assert.match(words(frame.main.querySelector('.rail').innerHTML), /When is high tide\?/);
  await frame.show('chat', 'ch-new-1');
  const stream = await last(fake);
  fake.write(stream, 'At 20:40.');
  await settle();
  assert.match(words(frame.main.querySelector('.msgs').innerHTML), /When is high tide\?.*At 20:40\./);
  assert.equal(box(frame).value, '');
  fake.end(stream);
  await settle();
});
test('two new chats, one after the other: what is chosen for one never goes with the other', async t => {
  const { fake, frame } = await open(t, 'new/as-ledger');
  await frame.click('open-picker', { kind: 'model' });
  await frame.click('pick-model', { id: 'deep' });
  const held = await begin(fake, frame, 'First');
  await frame.show('chat', 'new/as-tides');
  assert.equal(box(frame).value, '', 'the first one’s words aren’t here');
  await frame.click('toggle-panel');
  await frame.click('policy', { id: 'ask' });
  await frame.click('open-picker', { kind: 'skill' });
  await frame.click('pick-skill', { id: 'sk-digest' });
  await frame.key('Escape');
  await frame.write('Second');
  held.release();
  await settle();
  assert.deepEqual([box(frame).value, frame.went], ['Second', []]);
  box(frame).focus();
  await frame.key('Enter');
  assert.deepEqual(sent(fake), [
    { assistant: 'as-ledger', text: 'First', files: [], model: 'deep' },
    { assistant: 'as-tides', text: 'Second', files: [], skills: ['sk-digest'], ask: true },
  ]);
  assert.deepEqual(fake.data.chats.slice(0, 2).map(c => c.policy), ['ask', null], 'the first chat asks as it did');
  await endAll(fake);
  await frame.show('chat', 'ch-new-1');
  await frame.write('More');
  await frame.key('Enter');
  assert.deepEqual(sent(fake).at(-1), { chat: 'ch-new-1', assistant: 'as-ledger', text: 'More', files: [], model: 'deep' });
  await endAll(fake);
});
test('two new chats at once: the second can be sent while the first is on its way', async t => {
  const { fake, frame } = await open(t, 'new/as-ledger');
  const held = await begin(fake, frame, 'First');
  await frame.show('chat', 'new/as-tides');
  await frame.write('Second');
  assert.doesNotMatch(hint(frame), /Sending/);
  await frame.key('Enter');
  assert.deepEqual(sent(fake).map(a => a.text), ['First', 'Second']);
  assert.match(words(frame.main.querySelector('.msgs').innerHTML), /Second.*Tide planner/);
  held.release();
  await settle();
  assert.match(words(frame.main.querySelector('.msgs').innerHTML), /Second.*Tide planner/);
  assert.equal(frame.went.at(-1), 'chat/ch-new-1');
  await endAll(fake);
});
test('a first message is on its way when the page is left: coming back shows its chat', async t => {
  for (const route of ['', 'new/as-ledger']) {
    const { fake, frame } = await open(t, 'new/as-ledger');
    const held = await begin(fake, frame, 'First');
    await frame.show('assistants');
    held.release();
    await settle();
    await frame.show('chat', route);
    await settle();
    assert.match(words(frame.main.querySelector('.msgs').innerHTML), /First.*Ledger reader/, `“${route}”`);
    assert.equal(box(frame).value, '');
    // A new chat that is asked for is a new one.
    await frame.show('assistants', 'as-ledger');
    await frame.click('chat-with', { id: 'as-ledger' });
    assert.doesNotMatch(frame.main.querySelector('.msgs').innerHTML, /First/);
    await endAll(fake);
  }
});
test('a first message was taken while the page was closed, and then a new chat is asked for: it is a new one', async t => {
  const { fake, frame } = await open(t, 'new/as-ledger');
  const held = await begin(fake, frame, 'First');
  await frame.show('assistants', 'as-ledger');
  held.release();
  await settle();
  await frame.click('chat-with', { id: 'as-ledger' });
  await settle();
  assert.equal(frame.went.at(-1), 'chat/new/as-ledger');
  assert.doesNotMatch(frame.main.querySelector('.msgs').innerHTML, /First/);
  await endAll(fake);
});
test('another assistant chosen while a message is on its way is for the next one', async t => {
  const { fake, frame } = await open(t);
  const held = await begin(fake, frame, 'First');
  await frame.write('@');
  await frame.click('pick-assistant', { id: 'as-tides' });
  held.release();
  await settle();
  assert.match(words(frame.html()), /Tide planner answers this message/);
  await endAll(fake);
});
test('the first message is on its way when another assistant is chosen: that one is for the next message', async t => {
  const { fake, frame } = await open(t, 'new/as-ledger');
  const held = await begin(fake, frame, 'First');
  await frame.write('@');
  await frame.click('pick-assistant', { id: 'as-tides' });
  held.release();
  await settle();
  assert.match(words(frame.html()), /First.*Tide planner answers this message/);
  await endAll(fake);
});
test('a new chat keeps the assistant it began with, whoever answers elsewhere meanwhile', async t => {
  const { fake, frame } = await open(t, 'new');
  assert.equal(box(frame).getAttribute('placeholder'), 'Message Ledger reader');
  await frame.write('A thought');
  fake.data.chats.unshift({ ...fake.data.chats[1], id: 'ch-3', updated: '2026-12-22T09:00:00Z' });
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() + 60_000 });
  await frame.show('assistants');
  await frame.show('chat', '');
  assert.equal(box(frame).getAttribute('placeholder'), 'Message Ledger reader');
  await frame.show('chat', 'new');
  assert.equal(box(frame).getAttribute('placeholder'), 'Message Tide planner');
});
test('a message that isn’t taken after the user went elsewhere: they hear of it, and where it is', async t => {
  const { fake, frame } = await open(t);
  for (const [from, to, where] of [['ch-1', ['chat', 'ch-2'], 'back in the message box of its chat'], ['ch-1', ['assistants'], 'back in the message box of its chat'], ['new/as-ledger', ['chat', 'ch-2'], 'back in the new chat with Ledger reader, under “Not sent”']]) {
    await frame.show('chat', from);
    const held = await begin(fake, frame, 'Hello');
    fake.fail('chat.send', 'offline');
    await frame.show(...to);
    held.release();
    await settle();
    fake.heal('chat.send');
    assert.match(frame.notices.at(-1), new RegExp(`^It isn’t known whether CodeMie has your message to Ledger reader\\. Can’t reach .* ${where}`));
    await frame.show('chat', from);
    assert.equal(box(frame).value, 'Hello');
  }
});
test('files of an assistant’s own chat go with a dialog that takes long, not with the chat that is open then', async t => {
  const { fake, frame } = await open(t);
  const held = fake.hold('files.pick');
  await frame.click('attach');
  await frame.show('chat', 'ch-2');
  held.release();
  await settle();
  assert.deepEqual(chips(frame), []);
  await frame.show('chat', 'ch-1');
  assert.equal(chips(frame).length, 1);
});
test('“ask before every tool” of a first message whose chat was opened from the list before it was taken', async t => {
  const { fake, frame } = await open(t, 'new/as-tides');
  await frame.click('toggle-panel');
  await frame.click('policy', { id: 'ask' });
  // CodeMie has the chat, and its reply to the page takes longer than the list does.
  const { call } = fake;
  let release;
  const gate = new Promise(done => { release = done; });
  fake.call = async (op, args) => { const got = await call(op, args); if (op === 'chat.send') await gate; return got; };
  await frame.write('How high?');
  await frame.key('Enter');
  const { id } = fake.data.chats[0];
  const reading = fake.hold('chat.get');
  await frame.show('chat', id);
  release();
  await settle();
  reading.release();
  await settle();
  await endAll(fake);
  await frame.write('And tomorrow?');
  await frame.key('Enter');
  assert.deepEqual(sent(fake).at(-1), { chat: id, assistant: 'as-tides', text: 'And tomorrow?', files: [] }, 'the chat has it, not each message');
  assert.equal(sent(fake).length, 2);
  await endAll(fake);
  await frame.click('policy', { id: 'smart' });
  assert.equal(frame.find('policy', { id: 'smart' }).getAttribute('aria-pressed'), 'true');
});

// ---------------------------------------------------------------- what a new chat brings
test('a new chat: a starter is sent on a click; without an assistant it asks for one', async t => {
  const { fake, frame } = await open(t, 'new/as-ledger');
  await frame.click('say');
  assert.deepEqual(sent(fake), [{ assistant: 'as-ledger', text: 'What changed this week?', files: [] }]);
  fake.end(await last(fake));
  await settle();
  const other = await open(t, 'new', { before: f => { f.data.chats.length = 0; } });
  await other.frame.write('Hello');
  await other.frame.key('Enter');
  assert.equal(sent(other.fake).length, 0);
  assert.match(hint(other.frame), /Choose an assistant first/);
  assert.equal(box(other.frame).value, 'Hello');
});
test('a new chat starts with the assistant from the settings, else with the one used last', async t => {
  const one = await open(t, 'new', { settings: { assistant: 'as-tides' } });
  assert.match(words(one.frame.html()), /What as-tides does\./);
  const two = await open(t, 'new');
  assert.match(words(two.frame.html()), /What as-ledger does\./);
  await two.frame.click('new-with', { id: 'as-tides' });
  assert.equal(two.frame.went.at(-1), 'chat/new/as-tides');
});
test('a meeting’s notes come as a file, what a skill brings is turned on, and both only once', async t => {
  const { fake, frame } = await open(t, 'new');
  await frame.slots['call.menu'][0].run({ call: { name: 'm-1', title: 'Planning', notes: true } });
  await settle();
  frame.html();
  assert.match(chips(frame)[0].join(' '), /^kept Planning\.md.*when you send/);
  await frame.show('skills', 'sk-digest');
  await frame.click('skill-chat', { id: 'sk-digest' });
  assert.match(words(frame.html()), /Skills 1/);
  assert.equal(chips(frame).length, 1);
  assert.equal(fake.asked('files.paste').length, 0);
  await frame.write('What did we decide?');
  await frame.key('Enter');
  assert.equal(fake.asked('files.paste').length, 1);
  assert.deepEqual([sent(fake)[0].skills, sent(fake)[0].files.length], [['sk-digest'], 1]);
  fake.end(await last(fake));
  await settle();
});
/** “Ask CodeMie” on a meeting, from the page that is open. */
const notesFor = async frame => { await frame.slots['call.menu'][0].run({ call: { name: 'm-1', title: 'Planning', notes: true } }); await settle(); };
test('a meeting’s notes leave the computer with the message; when they can’t, neither goes, and Send tries again', async t => {
  const { fake, frame } = await open(t, 'new');
  await notesFor(frame);
  await frame.write('What did we decide?');
  fake.fail('files.paste', 'offline');
  await frame.key('Enter');
  assert.equal(sent(fake).length, 0);
  assert.match(hint(frame), /^Not sent\. Can’t reach codemie\.example\.com\. Your message is still here\./);
  assert.equal(box(frame).value, 'What did we decide?');
  assert.match(chips(frame)[0].join(' '), /^kept Planning\.md/);
  fake.heal('files.paste');
  const held = fake.hold('files.paste');
  await frame.key('Enter');
  assert.deepEqual([chips(frame), words(frame.doc.querySelector('.msg.user .files').innerHTML).trim()], [[], 'Planning.md']);
  assert.equal(sent(fake).length, 0);
  held.release();
  await settle();
  assert.equal(fake.asked('files.paste').length, 2);
  assert.deepEqual(sent(fake).map(m => [m.text, m.files.length]), [['What did we decide?', 1]]);
  assert.deepEqual(chips(frame), []);
  await endAll(fake);
});
test('what is taken out before a message goes stays out; the files it goes with come back with it', async t => {
  const notes = ({ name }) => ({ title: name, text: `What ${name} was about.` });
  const begun = async () => {
    const { fake, frame } = await open(t, 'new', { commands: { notes } });
    for (const name of ['Planning', 'Salaries']) await frame.slots['call.menu'][0].run({ call: { name, title: name, notes: true } });
    await frame.dropFiles([{ file: 'h-1', name: 'plan.pdf', size: 900 }]);
    assert.deepEqual(chips(frame).map(c => c[0]).sort(), ['kept', 'kept', 'ready']);
    await frame.write('What did we decide?');
    frame.doc.querySelectorAll('.composer .files .file').find(x => x.textContent.includes('Salaries')).querySelector('[data-act=drop-file]').click();
    await settle();
    const held = fake.hold('files.paste');
    await frame.key('Enter');
    assert.deepEqual(chips(frame), [], 'nothing of a message that goes can be taken out');
    return { fake, frame, held };
  };
  const names = fake => [fake.asked('files.paste').map(f => f.name), sent(fake).map(m => m.files.length)];
  const left = frame => chips(frame).map(c => c[1].split('.')[0]).sort();
  const one = await begun();
  one.held.release();
  await settle();
  assert.deepEqual(names(one.fake), [['Planning.md'], [2]]);
  await endAll(one.fake);
  // The message is refused: what it had comes back, and goes with it the next time, without another upload.
  const two = await begun();
  two.fake.fail('chat.send', 'offline');
  two.held.release();
  await settle();
  assert.deepEqual(left(two.frame), ['Planning', 'h-1']);
  two.fake.heal('chat.send');
  await two.frame.key('Enter');
  assert.deepEqual(names(two.fake), [['Planning.md'], [2, 2]]);
  await endAll(two.fake);
  // The upload fails; a file that was added meanwhile is the next message's, and comes after them.
  const three = await begun();
  await three.frame.dropFiles([{ file: 'h-2', name: 'map.pdf', size: 900 }]);
  three.fake.fail('files.paste', 'offline');
  three.held.release();
  await settle();
  assert.match(hint(three.frame), /^Not sent\./);
  assert.deepEqual(left(three.frame), ['Planning', 'h-1', 'h-2']);
  assert.match(chips(three.frame).at(-1)[1], /^h-2/);
});
test('the file a message wasn’t sent for is taken out: nothing is said of it any more', async t => {
  const { fake, frame } = await open(t, 'new');
  await notesFor(frame);
  fake.refused.set('Planning.md', 'CodeMie takes no Markdown');
  await frame.write('What did we decide?');
  await frame.key('Enter');
  assert.match(hint(frame), /^Not sent\. CodeMie takes no Markdown\./);
  await frame.click('drop-file');
  assert.match(hint(frame), /^Return sends/);
  await frame.key('Enter');
  assert.deepEqual(sent(fake).map(m => [m.text, m.files.length]), [['What did we decide?', 0]]);
  await endAll(fake);
});
test('CodeMie doesn’t take a meeting’s notes: the message stays, and the file says why', async t => {
  const { fake, frame } = await open(t, 'new');
  await notesFor(frame);
  fake.refused.set('Planning.md', 'CodeMie takes no Markdown');
  await frame.write('What did we decide?');
  await frame.key('Enter');
  assert.equal(sent(fake).length, 0);
  assert.match(hint(frame), /^Not sent\. CodeMie takes no Markdown\./);
  assert.match(chips(frame)[0].join(' '), /^bad Planning\.md.*CodeMie takes no Markdown/);
  await frame.key('Enter');
  assert.match(hint(frame), /Take out the file/);
  assert.equal(fake.asked('files.paste').length, 1);
});
test('somebody else signs in while a meeting’s notes are uploaded: the message isn’t sent as theirs', async t => {
  const { fake, frame } = await open(t, 'new');
  await notesFor(frame);
  await frame.write('What did we decide?');
  const held = fake.hold('files.paste');
  await frame.key('Enter');
  fake.data.account.state = 'out';
  await frame.show('chat', 'ch-2');
  fake.person = { username: 'oskar.lind', name: 'Oskar Lind' };
  await frame.click('sign-in');
  held.release();
  await settle();
  assert.equal(sent(fake).length, 0);
});
test('somebody else signs in while the first of two notes goes up: the second one doesn’t, and nothing of either is left', async t => {
  const { fake, frame } = await open(t, 'new');
  await notesFor(frame);
  await notesFor(frame);
  assert.equal(chips(frame).length, 2);
  await frame.write('What did we decide?');
  const held = fake.hold('files.paste');
  await frame.key('Enter');
  fake.data.account.state = 'out';
  await frame.show('chat', 'ch-2');
  fake.person = { username: 'oskar.lind', name: 'Oskar Lind' };
  await frame.click('sign-in');
  held.release();
  await settle();
  assert.equal(fake.asked('files.paste').length, 1);
  assert.equal(sent(fake).length, 0);
  await frame.show('chat', 'new');
  assert.deepEqual([chips(frame), box(frame).value], [[], '']);
});
test('somebody else signs in while CodeMie takes the message: its chat isn’t shown to them, and their draft stays', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 11, 22, 14) });
  const { fake, frame } = await open(t, 'new/as-ledger');
  await frame.write('What did we decide?');
  const held = fake.hold('chat.send');
  await frame.key('Enter');
  assert.equal(sent(fake).length, 1);
  t.mock.timers.tick(61_000);
  Object.assign(fake.data.account, { username: 'oskar.lind', name: 'Oskar Lind' });
  await frame.show('assistants');
  await settle();
  await frame.show('chat', 'new');
  await frame.write('Mine');
  held.release();
  await settle();
  assert.equal(S.chat.at.id, null);
  assert.equal(box(frame).value, 'Mine');
  assert.doesNotMatch(words(frame.html()), /What did we decide/);
  endAll(fake);
  await settle();
});
test('a meeting’s notes for an assistant that takes no files: said at once, and another one can have them', async t => {
  const { fake, frame } = await open(t, 'new/as-ledger', { before: f => { f.data.assistants[0].takesFiles = false; }, settings: { assistant: 'as-ledger' } });
  await notesFor(frame);
  assert.match(hint(frame), /Ledger reader takes no files\. Take them out, or let another assistant answer\./);
  await frame.write('What did we decide?');
  await frame.key('Enter');
  assert.deepEqual([sent(fake).length, fake.asked('files.paste').length], [0, 0]);
  await frame.write('What did we decide? @');
  await frame.click('pick-assistant', { id: 'as-tides' });
  await frame.key('Enter');
  assert.deepEqual(sent(fake).map(m => [m.assistant, m.files.length]), [['as-tides', 1]]);
  await endAll(fake);
});
test('a message doesn’t go without the notes that are still on their way', async t => {
  let give;
  const notes = new Promise(done => { give = done; });
  const { fake, frame } = await open(t, 'new', { commands: { notes: () => notes } });
  await frame.slots['call.menu'][0].run({ call: { name: 'm-1', title: 'Planning', notes: true } });
  await settle();
  await frame.write('What did we decide?');
  await frame.key('Enter');
  assert.equal(sent(fake).length, 0);
  assert.match(hint(frame), /files are still on their way/);
  give({ title: 'Planning', text: 'Tea.' });
  await settle();
  await frame.key('Enter');
  assert.equal(sent(fake)[0].files.length, 1);
  await endAll(fake);
});
test('a starter chosen while a meeting’s notes are read waits for them: they never end up in another chat', async t => {
  let give;
  const notes = new Promise(done => { give = done; });
  const { fake, frame } = await open(t, 'new/as-ledger', { commands: { notes: () => notes }, before: f => { f.data.assistants[0].starters = ['What changed?']; } });
  await frame.slots['call.menu'][0].run({ call: { name: 'm-1', title: 'Planning', notes: true } });
  await settle();
  await frame.show('chat', 'new/as-ledger');
  await frame.click('say');
  assert.equal(sent(fake).length, 0);
  assert.equal(box(frame).value, 'What changed?');
  give({ title: 'Planning', text: 'Tea.' });
  await settle();
  assert.equal(chips(frame).length, 1);
  await frame.key('Enter');
  assert.equal(sent(fake)[0].files.length, 1);
  await endAll(fake);
  await frame.show('chat', 'new/as-tides');
  assert.deepEqual(chips(frame), []);
});
test('a starter from an assistant’s page is sent at once', async t => {
  const { fake, frame } = await open(t, 'new');
  await frame.show('assistants', 'as-ledger');
  const starter = frame.doc.querySelector('.starter');
  await frame.click(starter.dataset.act, { ...(starter.dataset.text ? { text: starter.dataset.text } : {}) });
  await settle();
  frame.html();
  assert.deepEqual(sent(fake), [{ assistant: 'as-ledger', text: 'What changed this week?', files: [] }]);
  assert.equal(frame.went.at(-1), 'chat/ch-new-1');
  fake.end(await last(fake));
  await settle();
});
test('a double click on a starter sends it once and leaves nothing in the box', async t => {
  const { fake, frame } = await open(t, 'new/as-ledger');
  const held = fake.hold('chat.send');
  const { text } = frame.find('say').dataset;
  await frame.click('say');
  // The starter is gone from the page by now; the second click was on its way to it.
  dispatch('say', { dataset: { text } });
  await settle();
  held.release();
  await settle();
  frame.html();
  assert.deepEqual([sent(fake).length, box(frame).value], [1, '']);
  await endAll(fake);
});

// ---------------------------------------------------------------- changing the last message
test('Up in an empty box edits the last message, Escape gives it up', async t => {
  const { frame } = await open(t);
  await frame.key('ArrowUp');
  assert.equal(box(frame).value, 'How did autumn go?');
  await frame.key('Escape');
  assert.equal(box(frame).value, '');
  assert.doesNotMatch(words(frame.html()), /changing your last message/);
  await frame.write('Words');
  await frame.key('ArrowUp');
  assert.equal(box(frame).value, 'Words');
});
test('Edit: the thought it stood in front of is back as soon as the change goes, and is written on meanwhile', async t => {
  const { fake, frame } = await open(t);
  await frame.write('Half a thought');
  await frame.dropFiles([{ file: 'h-1', name: 'plan.pdf', size: 900 }]);
  await frame.click('edit-question');
  await frame.write('How did winter go?');
  const held = fake.hold('chat.send');
  await frame.key('Enter');
  assert.equal(box(frame).value, 'Half a thought');
  await frame.write('Half a thought !');
  held.release();
  await settle();
  assert.equal(box(frame).value, 'Half a thought !');
  assert.equal(chips(frame).length, 1);
  assert.doesNotMatch(words(frame.html()), /changing your last message/);
  await endAll(fake);
});
test('Edit does nothing while a message is on its way', async t => {
  const { fake, frame } = await open(t);
  await frame.write('And winter?');
  const held = fake.hold('chat.send');
  await frame.key('Enter');
  assert.equal(frame.doc.querySelectorAll('[data-act=edit-question]').length, 0);
  await frame.key('ArrowUp');
  assert.equal(box(frame).value, '');
  held.release();
  await settle();
  assert.equal(box(frame).value, '');
  await endAll(fake);
});
test('Edit: the message is asked of the assistant that answered it', async t => {
  const { fake, frame } = await open(t, 'ch-1', { before: f => { f.data.chats[0].turns[0].answers[0].assistant = 'as-tides'; } });
  await frame.click('edit-question');
  assert.match(words(frame.html()), /Tide planner answers this message/);
  await frame.key('Escape');
  assert.doesNotMatch(words(frame.html()), /answers this message/);
  assert.equal(sent(fake).length, 0);
});
test('Clear messages ends an edit; what was changed stays in the box, what wasn’t goes', async t => {
  for (const [typed, left] of [[null, 'Half a thought'], ['How did winter go?', 'Half a thought\n\nHow did winter go?']]) {
    const { frame } = await open(t);
    await frame.write('Half a thought');
    await frame.click('edit-question');
    if (typed) await frame.write(typed);
    await frame.click('head-menu');
    await frame.click('clear-chat');
    assert.doesNotMatch(words(frame.html()), /changing your last message/);
    assert.equal(box(frame).value, left);
  }
});
test('a message that isn’t taken is in the box, whatever happened to the box meanwhile', async t => {
  // The changed question is on its way: Escape doesn't give it up.
  const one = await open(t);
  await one.frame.write('Half a thought');
  await one.frame.click('edit-question');
  await one.frame.write('How did winter go?');
  const held = one.fake.hold('chat.send');
  await one.frame.key('Enter');
  await one.frame.key('Escape');
  assert.equal(box(one.frame).value, 'Half a thought');
  one.fake.fail('chat.send', 'offline');
  held.release();
  await settle();
  assert.match(hint(one.frame), /^It isn’t known whether CodeMie has your message\. .* it is still here\./);
  assert.equal(box(one.frame).value, 'How did winter go?');
  box(one.frame).focus();
  await one.frame.key('Escape');
  assert.equal(box(one.frame).value, 'Half a thought');
  // Something else was typed over it.
  const two = await open(t);
  await two.frame.dropFiles([{ file: 'h-1', name: 'plan.pdf', size: 900 }]);
  const other = await begin(two.fake, two.frame, 'First');
  await two.frame.write('Other');
  two.fake.fail('chat.send', 'offline');
  other.release();
  await settle();
  assert.equal(box(two.frame).value, 'First\n\nOther');
  assert.equal(chips(two.frame).length, 1);
  assert.match(hint(two.frame), /^It isn’t known whether CodeMie has your message\. .* it is still here\./);
  // The same words were typed once more: they are the next message.
  const three = await open(t);
  const cut = await begin(three.fake, three.frame, 'First of all');
  await three.frame.write('First');
  three.fake.fail('chat.send', 'offline');
  cut.release();
  await settle();
  assert.equal(box(three.frame).value, 'First of all\n\nFirst');
});
test('what isn’t taken says why in the service’s own words: “Answer again”, here and after the user left, and a message', async t => {
  const why = 'Your budget for this month is used up';
  for (const [how, isAway, says] of [['again', false, `${why}.`], ['again', true, `“Autumn figures” didn’t get another answer. ${why}.`], ['message', true, `Your message to Ledger reader wasn’t sent. ${why}. It is back in the message box of its chat.`]]) {
    const { fake, frame } = await open(t);
    const held = fake.hold('chat.send');
    if (how === 'again') await frame.click('answer-again'); else { await frame.write('Hello'); await frame.key('Enter'); }
    if (isAway) await frame.show('chat', 'ch-2');
    fake.fail('chat.send', 'limit', `${why}.`);
    held.release();
    await settle();
    assert.deepEqual(frame.notices, [says]);
  }
});
test('“Answer again” isn’t taken after the user left: no box is named, since there is nothing in it', async t => {
  const { fake, frame } = await open(t);
  const held = fake.hold('chat.send');
  await frame.click('answer-again');
  await frame.show('chat', 'ch-2');
  fake.fail('chat.send', 'offline');
  held.release();
  await settle();
  assert.match(notice(frame), /“Autumn figures”.*Can’t reach/);
  assert.doesNotMatch(notice(frame), /message box/);
  assert.equal(frame.notices.length, 1);
});

// ---------------------------------------------------------------- Stop, and the same words from elsewhere
test('Stop while a message’s files go up: nothing is asked of CodeMie, and all is back in the box', async t => {
  for (const isAway of [false, true]) {
    const { fake, frame } = await open(t, 'new');
    await notesFor(frame);
    await frame.write('What did we decide?');
    const held = fake.hold('files.paste');
    await frame.key('Enter');
    await frame.click('stop');
    if (isAway) await frame.show('chat', 'ch-2');
    held.release();
    await settle();
    if (isAway) { assert.match(notice(frame), /Your message to .* wasn’t sent\. It is back in the new chat/); await frame.show('chat', 'new'); }
    assert.deepEqual([sent(fake).length, fake.asked('chat.stop').length, box(frame).value, chips(frame).length], [0, 0, 'What did we decide?', 1]);
    assert.match(hint(frame), /^Return sends/);
    box(frame).focus();
    await frame.key('Enter');
    assert.equal(sent(fake)[0].files.length, 1);
    await endAll(fake);
  }
});
test('Stop before CodeMie was asked, with a file that is there already, and for “Answer again”: the same', async t => {
  const { fake, frame } = await open(t);
  await frame.dropFiles([{ file: 'h-1', name: 'plan.pdf', size: 900 }]);
  await frame.write('And winter?');
  dispatch('send');
  dispatch('stop');
  await settle();
  assert.deepEqual([sent(fake).length, box(frame).value, chips(frame).length], [0, 'And winter?', 1]);
  const { draft } = S.chat.units.get('ch-1');
  dispatch('answer-again', frame.find('answer-again'));
  for (let i = 0; i < 20 && !draft.sending; i += 1) await null;
  assert.ok(draft.sending);
  dispatch('stop');
  await settle();
  assert.deepEqual([sent(fake).length, box(frame).value, frame.notices, draft.sending], [0, 'And winter?', [], null]);
  assert.match(words(frame.main.querySelector('.msgs').innerHTML), /Better than summer/);
  assert.ok(frame.find('answer-again'));
});
test('Stop pressed after Return, and CodeMie doesn’t stop: that is said', async t => {
  const { fake, frame } = await open(t);
  const lost = [];
  const hear = e => lost.push(e);
  process.on('unhandledRejection', hear);
  t.after(() => process.off('unhandledRejection', hear));
  const held = await begin(fake, frame, 'First');
  await frame.click('stop');
  fake.fail('chat.stop', 'offline');
  held.release();
  await settle();
  await new Promise(setImmediate);
  assert.deepEqual([frame.notices.length, lost.length], [1, 0]);
  assert.match(notice(frame), /Can’t reach/);
  fake.heal('chat.stop');
  await endAll(fake);
});
test('the same words were asked and answered elsewhere: the user’s own turn is there too, and its answer is followed', async t => {
  const { fake, frame } = await open(t, 'ch-1');
  await frame.show('chat', 'ch-2');
  fake.data.chats[0].turns.push(turn(1, 'Continue', [answer('Elsewhere.')]));
  const reading = fake.hold('chat.get');
  await frame.show('chat', 'ch-1');
  const held = fake.hold('chat.send');
  await frame.write('Continue');
  await frame.key('Enter');
  reading.release();
  await settle();
  held.release();
  await settle();
  const asked = () => frame.doc.querySelectorAll('.msgs .bubble').map(b => b.textContent);
  assert.deepEqual(asked(), ['How did autumn go?', 'Continue', 'Continue']);
  const stream = await last(fake);
  fake.write(stream, 'Our own answer.');
  await settle();
  assert.match(words(frame.main.querySelector('.msgs').innerHTML), /Elsewhere\..*Our own answer\./);
  fake.end(stream);
  await settle();
  assert.deepEqual([asked().length, box(frame).value], [3, '']);
});
