// Messages that aren't sent yet: each new chat belongs to its assistant, with its text, files and choices,
// and these move only as a whole. Another assistant chosen in the box is in codemie-another.test.mjs,
// every order of it at once in codemie-walk.test.mjs.
import assert from 'node:assert/strict';
import test from 'node:test';
import { takeDraft } from '../plugins/codemie/ui/composer.js';
import { newChat } from '../plugins/codemie/ui/draft.js';
import { S } from '../plugins/codemie/ui/kit.js';
import { begin, boxOf as box, chips, choose, endAll, hint, listed, notice, open, sent, words } from './helpers/chat-page.mjs';
import { settle } from './helpers/fake-frame.mjs';

test('a first message that isn’t taken goes back to its own assistant’s box, with its choices, whatever is on screen', async t => {
  for (const code of ['offline', 'cancelled']) {
    for (const typed of ['', 'Second']) {
      const { fake, frame } = await open(t, 'new/as-ledger');
      await frame.dropFiles([{ file: 'h-1', name: 'plan.pdf', size: 900 }]);
      await choose(frame, { model: 'deep', ask: true });
      const held = await begin(fake, frame, 'First');
      fake.fail('chat.send', code);
      await frame.click('new-chat');
      await frame.show('chat', 'new/as-tides');
      await frame.write(typed);
      held.release();
      await settle();
      assert.equal(box(frame).value, typed, 'nothing of it comes here');
      assert.deepEqual(chips(frame), []);
      assert.match(notice(frame), code === 'offline' ? /It isn’t known whether CodeMie has your message to Ledger reader\..*“Not sent”/ : /Your message to Ledger reader wasn’t sent.*“Not sent”/);
      fake.heal('chat.send');
      if (typed) {
        await frame.key('Enter');
        assert.deepEqual(sent(fake).at(-1), { assistant: 'as-tides', text: 'Second', files: [] });
        await endAll(fake);
      }
      // The way there.
      assert.match(words(listed(frame)), /Not sent.*First/);
      await frame.click('new-with', { id: 'as-ledger' });
      assert.equal(frame.went.at(-1), 'chat/new/as-ledger');
      assert.equal(box(frame).value, 'First');
      assert.equal(chips(frame).length, 1);
      if (code === 'offline') assert.match(hint(frame), /It isn’t known/); else assert.doesNotMatch(hint(frame), /Not sent/);
      assert.doesNotMatch(words(listed(frame)), /Not sent/, 'it is on screen');
      box(frame).focus();
      await frame.key('Enter');
      const { files, ...rest } = sent(fake).at(-1);
      assert.deepEqual([rest, files.length], [{ assistant: 'as-ledger', text: 'First', model: 'deep', ask: true }, 1]);
      await endAll(fake);
    }
  }
});
test('two messages for one assistant: the refused one comes in front, “ask” stays, and a choice that goes is named', async t => {
  const { fake, frame } = await open(t, 'new/as-ledger');
  await choose(frame, { model: 'deep', skill: 'sk-digest', tool: 'web', ask: true });
  const held = await begin(fake, frame, 'First');
  fake.fail('chat.send', 'offline');
  await frame.click('new-chat');
  assert.equal(box(frame).value, '', 'a new chat is a new one');
  assert.doesNotMatch(words(listed(frame)), /Not sent/, 'it is on its way');
  await choose(frame, { model: 'plain', skill: 'sk-knots', tool: 'web' });
  await frame.click('tools-menu');
  await frame.click('flip', { key: 'web' });
  await frame.key('Escape');
  await frame.write('Second');
  held.release();
  await settle();
  assert.equal(box(frame).value, 'First\n\nSecond');
  assert.match(notice(frame), /Left out: Deep model, Web search/);
  fake.heal('chat.send');
  box(frame).focus();
  await frame.key('Enter');
  const { skills, ...rest } = sent(fake).at(-1);
  assert.deepEqual(rest, { assistant: 'as-ledger', text: 'First\n\nSecond', files: [], model: 'plain', web: false, ask: true });
  assert.deepEqual([...skills].sort(), ['sk-digest', 'sk-knots']);
  await endAll(fake);
});
test('a message is refused while the next one to the same assistant is on its way: it waits, and joins neither its chat nor its text', async t => {
  for (const second of ['taken', 'refused']) {
    const { fake, frame } = await open(t, 'new/as-ledger');
    await choose(frame, { model: 'deep', ask: true });
    const one = await begin(fake, frame, 'First');
    await frame.click('new-chat');
    const two = await begin(fake, frame, 'Second');
    fake.fail('chat.send', 'offline');
    one.release();
    await settle();
    assert.deepEqual([box(frame).value, frame.doc.querySelectorAll('.bubble').map(b => b.textContent)], ['', ['Second']]);
    assert.match(words(listed(frame)), /Not sent.*First/);
    if (second === 'taken') fake.heal('chat.send');
    two.release();
    await settle();
    if (second === 'taken') {
      assert.equal(box(frame).value, '');
      assert.equal(fake.asked('chat.policy').length, 0, 'the chat of the second doesn’t ask');
      await endAll(fake);
      await frame.click('new-with', { id: 'as-ledger' });
      assert.equal(box(frame).value, 'First');
    } else assert.equal(box(frame).value, 'First\n\nSecond');
  }
});
test('each assistant has its own unsent new chat; what was chosen in one never goes with a starter of another', async t => {
  const { fake, frame } = await open(t, 'new/as-ledger');
  await choose(frame, { skill: 'sk-digest', source: 'src-handbook', model: 'deep' });
  await frame.write('For the ledger');
  await frame.show('assistants', 'as-tides');
  await frame.click('starter');
  await settle();
  assert.deepEqual(sent(fake), [{ assistant: 'as-tides', text: 'What changed this week?', files: [] }]);
  await endAll(fake);
  await frame.show('chat', 'new/as-tides');
  assert.equal(box(frame).value, '');
  assert.match(words(listed(frame)), /Not sent.*For the ledger/);
  await frame.show('chat', 'new/as-ledger');
  assert.equal(box(frame).value, 'For the ledger');
  assert.match(words(frame.html()), /Skills 1.*Data 1.*Deep model/);
});
test('the notes of a meeting stay with the assistant they came for', async t => {
  let give;
  const notes = new Promise(done => { give = done; });
  const { frame } = await open(t, 'new', { commands: { notes: () => notes } });
  await frame.slots['call.menu'][0].run({ call: { name: 'm-1', title: 'Planning', notes: true } });
  await settle();
  assert.match(chips(frame)[0].join(' '), /Meeting notes/);
  await frame.show('chat', 'new/as-tides');
  assert.deepEqual(chips(frame), []);
  assert.match(words(listed(frame)), /Not sent.*Meeting notes/);
  give({ title: 'Planning', text: 'Tea.' });
  await settle();
  assert.deepEqual(chips(frame), [], 'they are for Ledger reader');
  assert.match(words(listed(frame)), /Not sent.*Planning\.md/);
  await frame.click('new-with', { id: 'as-ledger' });
  assert.match(chips(frame)[0].join(' '), /^kept Planning\.md/);
});
test('two messages that became one may have more files than a message takes: it says so, and nothing is thrown away', async t => {
  const { fake, frame } = await open(t, 'new/as-ledger');
  const drop = from => frame.dropFiles(Array.from({ length: 11 }, (_, i) => ({ file: `h-${from + i}`, name: `f-${from + i}.txt`, size: 9 })));
  await drop(0);
  const held = await begin(fake, frame, 'First');
  await frame.click('new-chat');
  await drop(20);
  await frame.write('Second');
  fake.fail('chat.send', 'offline');
  held.release();
  await settle();
  fake.heal('chat.send');
  assert.equal(chips(frame).length, 22);
  box(frame).focus();
  await frame.key('Enter');
  assert.equal(sent(fake).length, 1);
  assert.match(hint(frame), /takes up to 20 files/);
  await frame.click('drop-file');
  await frame.click('drop-file');
  box(frame).focus();
  await frame.key('Enter');
  assert.equal(sent(fake).at(-1).files.length, 20);
  await endAll(fake);
});
test('a starter of the same assistant is sent alone; what was begun there stays, and a refused starter joins it', async t => {
  for (const code of [null, 'offline', 'cancelled']) {
    const { fake, frame } = await open(t, 'new/as-ledger');
    await choose(frame, { model: 'deep' });
    await frame.write('My own');
    if (code) fake.fail('chat.send', code);
    await frame.show('assistants', 'as-ledger');
    await frame.click('starter');
    await settle();
    assert.deepEqual(sent(fake), [{ assistant: 'as-ledger', text: 'What changed this week?', files: [] }]);
    if (!code) { await endAll(fake); assert.match(words(listed(frame)), /Not sent.*My own/); await frame.click('new-with', { id: 'as-ledger' }); }
    assert.equal(box(frame).value, code ? 'My own\n\nWhat changed this week?' : 'My own');
    assert.match(words(frame.html()), /Deep model/);
  }
});
test('an unsent message is listed until it is sent or taken out; what is only chosen isn’t', async t => {
  const { frame } = await open(t, 'new/as-ledger');
  await choose(frame, { model: 'deep' });
  await frame.show('chat', 'ch-1');
  assert.doesNotMatch(words(listed(frame)), /Not sent/);
  await frame.show('chat', 'new/as-ledger');
  await frame.write('<b>Bold</b>\nand more');
  await frame.show('chat', 'ch-1');
  assert.match(listed(frame), /Not sent.*title="Not sent to Ledger reader: &lt;b&gt;Bold|Not sent.*title="Not sent to Ledger reader: &#60;b&#62;Bold/s);
  assert.doesNotMatch(words(listed(frame)), /and more/);
  await frame.click('new-with', { id: 'as-ledger' });
  await frame.write('');
  await frame.show('chat', 'ch-1');
  assert.doesNotMatch(words(listed(frame)), /Not sent/);
});
test('the caret stays where the user types when a refused message comes in front', async t => {
  const { fake, frame } = await open(t, 'new/as-ledger');
  const held = await begin(fake, frame, 'First');
  await frame.click('new-chat');
  await frame.write('Second');
  box(frame).setSelectionRange(3, 3);
  fake.fail('chat.send', 'offline');
  held.release();
  await settle();
  assert.equal(box(frame).value, 'First\n\nSecond');
  assert.equal(box(frame).selectionStart, 'First\n\nSec'.length);
});
test('a skill brought to a new chat that has ten: it says that there is no room', async t => {
  const { frame } = await open(t, 'new', { before: f => { for (let i = 0; i < 10; i += 1) f.data.skills.push({ ...f.data.skills[0], id: `sk-${i}`, name: `skill-${i}` }); } });
  await frame.click('open-picker', { kind: 'skill' });
  for (let i = 0; i < 10; i += 1) await frame.click('pick-skill', { id: `sk-${i}` });
  await frame.key('Escape');
  await frame.show('skills', 'sk-digest');
  await frame.click('skill-chat');
  await settle();
  assert.equal(notice(frame), 'A message takes up to 10 skills.');
  assert.match(words(frame.html()), /Skills 10/);
});
test('Connect shows another page when a message is refused, and would drop the words about it: they are said once the chats are back', async t => {
  const { fake, frame } = await open(t, 'new/as-ledger');
  await choose(frame, { model: 'deep' });
  const held = await begin(fake, frame, 'First');
  await frame.click('new-chat');
  await choose(frame, { model: 'plain' });
  await frame.write('Second');
  fake.fail('chat.send', 'offline');
  await frame.hide();
  held.release();
  await settle();
  assert.deepEqual(frame.notices, []);
  await frame.show('chat', '');
  assert.match(frame.notices.join(' '), /Left out: Deep model\..*It isn’t known whether CodeMie has your message to Ledger reader\..*message box of the new chat with Ledger reader/);
  await frame.show('chat', 'ch-1');
  await frame.show('chat', '');
  assert.equal(frame.notices.length, 2, 'once');
});
test('Settings show the plugin’s card when a message is refused: Connect says the words there', async t => {
  const { fake, frame } = await open(t, 'new/as-ledger');
  const held = await begin(fake, frame, 'First');
  fake.fail('chat.send', 'offline');
  await frame.card();
  held.release();
  await settle();
  assert.match(frame.notices.join(' '), /It isn’t known whether CodeMie has your message to Ledger reader\./);
  assert.deepEqual(S.chat.untold, []);
});
test('another usual assistant is set while something is typed for the one before: it stays with that one', async t => {
  const { frame } = await open(t, 'new');
  await frame.write('For the ledger');
  await frame.card();
  S.settings = { ...S.settings, assistant: 'as-tides' };
  await frame.show('chat', '');
  assert.equal(box(frame).getAttribute('placeholder'), 'Message Tide planner');
  assert.equal(box(frame).value, '');
  assert.match(words(listed(frame)), /Not sent.*For the ledger/);
});
test('two messages that became one had more than ten skills: the ones that had to go are named', async t => {
  const { fake, frame } = await open(t, 'new/as-ledger', { before: f => { for (let i = 0; i < 12; i += 1) f.data.skills.push({ ...f.data.skills[0], id: `sk-${i}`, name: `skill-${i}` }); } });
  const take = async (from, to) => {
    await frame.click('open-picker', { kind: 'skill' });
    for (let i = from; i < to; i += 1) await frame.click('pick-skill', { id: `sk-${i}` });
    await frame.key('Escape');
  };
  await take(0, 6);
  const held = await begin(fake, frame, 'First');
  await frame.click('new-chat');
  await take(6, 12);
  await frame.write('Second');
  fake.fail('chat.send', 'offline');
  held.release();
  await settle();
  assert.match(words(frame.html()), /Skills 10/);
  assert.match(frame.notices.join(' '), /Left out: skill-4, skill-5\./);
});
test('a file dialog is open for a new chat that is still empty when a refused message comes back there: its files come too', async t => {
  const { fake, frame } = await open(t, 'new/as-ledger');
  const held = await begin(fake, frame, 'First');
  await frame.click('new-chat');
  const dialog = fake.hold('files.pick');
  await frame.click('attach');
  fake.fail('chat.send', 'offline');
  held.release();
  await settle();
  assert.equal(box(frame).value, 'First');
  dialog.release();
  await settle();
  assert.equal(chips(frame).length, 1);
});
test('a refused message waits while the next one is on its way: its row under “Not sent” leads to it at once', async t => {
  const { fake, frame } = await open(t, 'new/as-ledger');
  const one = await begin(fake, frame, 'First');
  await frame.click('new-chat');
  const two = await begin(fake, frame, 'Second');
  fake.fail('chat.send', 'offline');
  one.release();
  await settle();
  fake.heal('chat.send');
  await frame.click('new-with', { id: 'as-ledger' });
  assert.equal(box(frame).value, 'First');
  two.release();
  await settle();
  assert.equal(box(frame).value, 'First');
  await endAll(fake);
});
test('a refused message waits for its own assistant’s place, whatever becomes of messages to another one meanwhile', async t => {
  const { fake, frame } = await open(t, 'new/as-ledger');
  const one = await begin(fake, frame, 'First');
  await frame.click('new-chat');
  const two = await begin(fake, frame, 'Second');
  fake.fail('chat.send', 'offline');
  one.release();
  await settle();
  fake.heal('chat.send');
  await frame.show('chat', 'new/as-tides');
  await frame.write('Third');
  await frame.key('Enter');
  await endAll(fake);
  two.release();
  await settle();
  await endAll(fake);
  assert.deepEqual(sent(fake).map(x => x.text), ['First', 'Second', 'Third']);
  await frame.click('new-with', { id: 'as-ledger' });
  assert.equal(box(frame).value, 'First', 'not in the chat of the second');
});
test('three messages to one assistant are refused one after the other: they come back in the order they were written', async t => {
  const { fake, frame } = await open(t, 'new/as-ledger');
  const held = [];
  for (const text of ['First', 'Second', 'Third']) { await frame.click('new-chat'); held.push(await begin(fake, frame, text)); }
  fake.fail('chat.send', 'offline');
  for (const h of held) { h.release(); await settle(); }
  assert.equal(box(frame).value, 'First\n\nSecond\n\nThird');
});
test('a first message’s chat is opened from the list and written in before the message was taken: both stay, and a choice that goes is named', async t => {
  const { fake, frame } = await open(t, 'new/as-ledger');
  await choose(frame, { model: 'deep' });
  // CodeMie has the chat, and its reply to the page takes longer.
  const { call } = fake;
  let release;
  const gate = new Promise(done => { release = done; });
  fake.call = async (op, args) => { const got = await call(op, args); if (op === 'chat.send') await gate; return got; };
  await frame.write('First');
  await frame.key('Enter');
  await frame.show('chat', fake.data.chats[0].id);
  await choose(frame, { model: 'plain' });
  await frame.write('Next');
  release();
  await settle();
  await endAll(fake);
  assert.equal(box(frame).value, 'Next');
  assert.match(frame.notices.join(' '), /Left out in this chat: Deep model\./);
});
test('notes are read for a new chat that is still empty when a refused message comes back there: it waits for them', async t => {
  let give;
  const notes = new Promise(done => { give = done; });
  const { fake, frame } = await open(t, 'new/as-ledger', { commands: { notes: () => notes } });
  const held = await begin(fake, frame, 'First');
  await frame.slots['call.menu'][0].run({ call: { name: 'm-1', title: 'Planning', notes: true } });
  await settle();
  fake.fail('chat.send', 'offline');
  held.release();
  await settle();
  fake.heal('chat.send');
  assert.equal(box(frame).value, 'First');
  box(frame).focus();
  await frame.key('Enter');
  assert.equal(sent(fake).length, 1, 'not without them');
  give({ title: 'Planning', text: 'Tea.' });
  await settle();
  assert.match(chips(frame)[0].join(' '), /^kept Planning\.md/);
});
test('a message on its way is asked for again by its address: it is still that one, whoever was used last by now', async t => {
  const { fake, frame } = await open(t, 'new');
  const held = await begin(fake, frame, 'First');
  fake.data.chats.unshift({ ...fake.data.chats[1], id: 'ch-3', updated: '2026-12-22T09:00:00Z' });
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() + 60_000 });
  await frame.show('assistants');
  await frame.show('chat', '');
  await frame.show('chat', 'new');
  assert.deepEqual([box(frame).getAttribute('placeholder'), frame.doc.querySelector('.bubble').textContent], ['Message Ledger reader', 'First']);
  held.release();
  await settle();
  await endAll(fake);
  assert.equal(frame.went.at(-1), `chat/${fake.data.chats[0].id}`);
});
test('the sign-in ends while there is no chat yet, only something typed: it stays on screen', async t => {
  const { fake, frame } = await open(t, 'new/as-ledger', { before: f => { f.data.chats.length = 0; } });
  await frame.write('Hello');
  fake.data.account.state = 'expired';
  await frame.key('Enter');
  assert.match(words(frame.html()), /What you typed is kept/);
  assert.equal(box(frame).value, 'Hello');
});
test('a tool set in the panel of one new chat isn’t shown as set in another one', async t => {
  const { frame } = await open(t, 'new/as-ledger');
  const value = () => frame.find('tool', { key: 'web' }).value;
  await frame.click('toggle-panel');
  await frame.change('tool', 'on', { key: 'web' });
  await frame.show('chat', 'new/as-tides');
  assert.equal(value(), '');
  await frame.show('chat', 'new/as-ledger');
  assert.equal(value(), 'on');
});
test('a skill brought to a new chat with another assistant: nothing of it goes into the box that is on screen until then', async t => {
  const { frame } = await open(t, 'new/as-ledger');
  newChat({ assistant: 'as-tides', text: 'For the tides', skills: [{ id: 'sk-knots', name: 'knots' }] });
  // The page is drawn once more before it has the new address.
  takeDraft();
  assert.equal(box(frame).value, '');
  await settle();
  assert.equal(box(frame).value, 'For the tides');
  await frame.show('chat', 'new/as-ledger');
  assert.equal(box(frame).value, '');
  assert.doesNotMatch(words(frame.html()), /Skills 1/);
});

test('another assistant’s box has a message with other choices: what had to go is named, also when the user goes on to a third place at once', async t => {
  for (const isQuick of [false, true]) {
    const { fake, frame } = await open(t, 'new/as-tides');
    await choose(frame, { model: 'plain', tool: 'web' });
    await frame.write('When is high tide?');
    await frame.show('chat', 'new/as-ledger');
    await choose(frame, { model: 'deep' });
    await frame.click('tools-menu');
    await frame.click('flip', { key: 'web' });
    await frame.click('flip', { key: 'web' });
    await frame.key('Escape');
    await frame.write('And autumn? @');
    S.chat.who.delete('as-tides');
    const reading = fake.hold('assistants.get');
    await frame.click('pick-assistant', { id: 'as-tides' });
    if (isQuick) { await frame.write(`${box(frame).value} @`); await frame.click('pick-assistant', { id: 'as-ledger' }); }
    reading.release();
    await settle();
    assert.match(frame.notices.join(' '), /Two unsent messages to Tide planner are one now\. Left out: Plain model, Web search on\./);
    assert.equal(frame.notices.length, 1);
  }
});

// ---------------------------------------------------------------- what can't be found out, and who is gone
test('what the next assistant takes can’t be found out: the message waits, also once another one joined it', async t => {
  const other = f => { f.data.assistants[1].project = 'lantern'; f.data.models[1].project = 'harbor'; };
  const { fake, frame } = await open(t, 'new/as-ledger', { before: other });
  await choose(frame, { model: 'deep' });
  await frame.write('How high? @');
  fake.fail('models.list', 'offline');
  await frame.click('pick-assistant', { id: 'as-tides' });
  box(frame).focus();
  await frame.key('Enter');
  assert.equal(sent(fake).length, 0, 'not with a model nobody checked');
  assert.match(hint(frame), /Couldn’t find out what Tide planner takes\. Send it again\./);
  // A starter steps in front of it, isn't taken, and both are one.
  const held = fake.hold('chat.send');
  await frame.show('assistants', 'as-tides');
  await frame.click('starter');
  fake.fail('chat.send', 'offline');
  held.release();
  await settle();
  fake.heal('chat.send');
  assert.equal(box(frame).value, 'How high?\n\nWhat changed this week?');
  box(frame).focus();
  await frame.key('Enter');
  assert.equal(sent(fake).length, 1, 'only the starter was');
  fake.heal('models.list');
  await frame.key('Enter');
  await frame.key('Enter');
  assert.equal(sent(fake).at(-1).text, 'How high?\n\nWhat changed this week?');
  await endAll(fake);
});
test('two messages become one while it is being found out what the assistant takes: that is found out for both', async t => {
  const { fake, frame } = await open(t, 'new/as-ledger', { before: f => { f.data.assistants[1].type = 'bedrock_agentcore_runtime'; } });
  await choose(frame, { skill: 'sk-knots' });
  await frame.write('How high? @');
  const reading = fake.hold('assistants.get');
  await frame.click('pick-assistant', { id: 'as-tides' });
  newChat({ assistant: 'as-tides', text: 'A starter', send: true });
  const held = fake.hold('chat.send');
  await settle();
  fake.fail('chat.send', 'offline');
  held.release();
  await settle();
  fake.heal('chat.send');
  reading.release();
  await settle();
  assert.match(box(frame).value, /How high\?/);
  box(frame).focus();
  await frame.key('Enter');
  assert.equal(sent(fake).at(-1).skills, undefined, 'it takes none');
  assert.match(frame.notices.join(' '), /Tide planner doesn’t take these, so they were left out: knot-guide/);
  await endAll(fake);
});
test('the usual assistant proves to be gone while the user types: what was typed goes to the next one, and that is said', async t => {
  for (const [typed, isLast] of [['Hello', false], ['', false], ['Hello', true]]) {
    const { fake, frame } = await open(t, 'ch-1', { settings: { assistant: 'as-gone' }, before: f => { if (isLast) f.data.chats.length = 0; } });
    const held = fake.hold('assistants.get');
    await frame.show('chat', 'new');
    if (typed) await frame.write(typed);
    held.release();
    await settle();
    assert.equal(box(frame).value, typed);
    if (!typed) assert.deepEqual(frame.notices, []);
    else if (isLast) assert.match(frame.notices.join(' '), /is gone\. What you typed and chose is kept: choose another assistant for it\./);
    else assert.match(frame.notices.join(' '), /is gone\. What you typed and chose goes to Ledger reader now\./);
    assert.ok(frame.notices.length < 2);
  }
  // Before the list of chats says who the next one is, if there is one.
  for (const [isLast, says] of [[false, 'goes to Ledger reader now'], [true, 'is kept: choose another assistant for it']]) {
    let who;
    let list;
    const { frame } = await open(t, 'new', { settings: { assistant: 'as-gone' }, before: f => { who = f.hold('assistants.get'); list = f.hold('chat.list'); if (isLast) f.data.chats.length = 0; } });
    await frame.write('Hello');
    who.release();
    await settle();
    assert.deepEqual([box(frame).value, frame.notices], ['Hello', []]);
    list.release();
    await settle();
    assert.equal(box(frame).value, 'Hello');
    assert.deepEqual(frame.notices, [`Your usual assistant is gone. What you typed and chose ${says}.`]);
  }
});
