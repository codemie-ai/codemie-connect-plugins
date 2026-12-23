// Another assistant for a new chat, chosen in its message box or because the first one is gone: what
// goes along with the text, and what is left out with words. Rules for the rest: codemie-unsent.test.mjs.
import assert from 'node:assert/strict';
import test from 'node:test';
import { begin, boxOf as box, chips, choose, endAll, hint, listed, notice, open, sent, words } from './helpers/chat-page.mjs';
import { settle } from './helpers/fake-frame.mjs';

test('another assistant chosen in the box of a new chat: the text and files go along, a choice only if it is taken there', async t => {
  const before = f => {
    f.data.sources.push({ id: 'src-tables', name: 'Tide tables', kind: 'Wiki' });
    Object.assign(f.data.assistants[1], { type: 'bedrock_agentcore_runtime', policy: 'auto' });
  };
  const pick = async (frame, id) => { await frame.write(`${box(frame).value} @`); await frame.click('pick-assistant', { id }); };
  // Of another project: its models are the same ones, the data isn’t there.
  const one = await open(t, 'new/as-ledger', { before });
  await choose(one.frame, { model: 'deep', skill: 'sk-digest', source: 'src-handbook', tool: 'web', ask: true });
  await one.frame.dropFiles([{ file: 'h-1', name: 'plan.pdf', size: 900 }]);
  await one.frame.write('How high?');
  await pick(one.frame, 'as-lamp');
  assert.equal(one.frame.went.at(-1), 'chat/new/as-lamp');
  assert.equal(box(one.frame).value.trim(), 'How high?');
  assert.match(notice(one.frame), /Lamp keeper doesn’t take.*Harbor handbook/);
  assert.doesNotMatch(notice(one.frame), /Deep model|meeting-digest|Web search/);
  box(one.frame).focus();
  await one.frame.key('Enter');
  const { files, ...rest } = sent(one.fake).at(-1);
  assert.deepEqual([rest, files.length], [{ assistant: 'as-lamp', text: 'How high?', model: 'deep', skills: ['sk-digest'], web: true, ask: true }, 1]);
  await endAll(one.fake);
  // One that takes words only.
  const two = await open(t, 'new/as-ledger', { before });
  await choose(two.frame, { model: 'deep', skill: 'sk-digest', source: 'src-handbook', tool: 'web', ask: true });
  await two.frame.write('How high?');
  await pick(two.frame, 'as-tides');
  assert.match(notice(two.frame), /Tide planner doesn’t take.*Deep model.*meeting-digest.*Web search/);
  assert.doesNotMatch(notice(two.frame), /handbook/, 'the data of its own project stays');
  box(two.frame).focus();
  await two.frame.key('Enter');
  assert.deepEqual(sent(two.fake).at(-1), { assistant: 'as-tides', text: 'How high?', files: [], sources: ['src-handbook'], ask: true });
  await endAll(two.fake);
  // Nothing of it stays behind.
  await two.frame.show('chat', 'new/as-ledger');
  assert.equal(box(two.frame).value, '');
  assert.doesNotMatch(words(two.frame.html()), /Skills 1/);
});
test('another assistant is chosen in the box and nothing is known of it yet: the message waits until its choices are checked', async t => {
  const { fake, frame } = await open(t, 'new/as-ledger', { before: f => { Object.assign(f.data.market[0], { type: 'bedrock_agentcore_runtime' }); } });
  await choose(frame, { model: 'deep' });
  await frame.write('How high? @');
  const held = fake.hold('assistants.get');
  await frame.click('pick-assistant', { id: 'as-lamp' });
  box(frame).focus();
  await frame.key('Enter');
  assert.equal(sent(fake).length, 0);
  assert.match(hint(frame), /what Lamp keeper takes/);
  held.release();
  await settle();
  assert.match(notice(frame), /Lamp keeper doesn’t take.*Deep model/);
  await frame.key('Enter');
  assert.deepEqual(sent(fake), [{ assistant: 'as-lamp', text: 'How high?', files: [] }]);
  await endAll(fake);
});
test('another assistant is chosen in the box while it has an unsent chat of its own: both are kept, its older one first', async t => {
  const { fake, frame } = await open(t, 'new/as-tides');
  await frame.write('When is high tide?');
  await frame.show('chat', 'new/as-ledger');
  await frame.write('And autumn? @');
  await frame.click('pick-assistant', { id: 'as-tides' });
  assert.equal(box(frame).value.trim(), 'When is high tide?\n\nAnd autumn?');
  assert.doesNotMatch(words(listed(frame)), /Not sent/);
  assert.equal(sent(fake).length, 0);
});
test('words typed before any assistant is known go to the first one that is chosen', async t => {
  const { fake, frame } = await open(t, 'new', { before: f => { f.data.chats.length = 0; } });
  await frame.write('Hello');
  await frame.key('Enter');
  assert.match(hint(frame), /Choose an assistant first/);
  await frame.show('assistants', 'as-tides');
  await frame.click('chat-with', { id: 'as-tides' });
  await settle();
  assert.equal(box(frame).value, 'Hello');
  await frame.key('Enter');
  assert.deepEqual(sent(fake), [{ assistant: 'as-tides', text: 'Hello', files: [] }]);
  await endAll(fake);
});
test('files from a dialog that takes long go with their message’s draft, wherever that went', async t => {
  const { fake, frame } = await open(t, 'new/as-ledger');
  await frame.write('How high? @');
  const held = fake.hold('files.pick');
  await frame.key('Escape');
  await frame.click('attach');
  await frame.show('chat', 'new/as-tides');
  await frame.write('Mine');
  await frame.show('chat', 'new/as-ledger');
  await frame.write('How high? @');
  await frame.click('pick-assistant', { id: 'as-tides' });
  held.release();
  await settle();
  assert.equal(chips(frame).length, 1);
});
test('another assistant is chosen for the next message, and the first one isn’t taken: the chat hasn’t begun, so it stays with its own', async t => {
  const { fake, frame } = await open(t, 'new/as-ledger');
  const held = await begin(fake, frame, 'First');
  await frame.write('First @');
  await frame.click('pick-assistant', { id: 'as-tides' });
  fake.fail('chat.send', 'offline');
  held.release();
  await settle();
  fake.heal('chat.send');
  assert.match(notice(frame), /Tide planner can answer once the chat has begun/);
  box(frame).focus();
  await frame.key('Enter');
  assert.equal(sent(fake).at(-1).assistant, 'as-ledger');
  await endAll(fake);
});
test('“ask” goes along to an assistant outside CodeMie, and it says that its tools don’t ask', async t => {
  const { frame } = await open(t, 'new/as-ledger', { before: f => { f.data.assistants[1].type = 'bedrock_agentcore_runtime'; } });
  await choose(frame, { ask: true });
  await frame.write('How high? @');
  await frame.click('pick-assistant', { id: 'as-tides' });
  assert.match(notice(frame), /Tide planner runs outside CodeMie, so its tools don’t ask you first/);
});
test('an assistant’s project doesn’t have the chosen model: it is left out, and said', async t => {
  const { fake, frame } = await open(t, 'new/as-ledger');
  await choose(frame, { model: 'deep' });
  const { models } = fake.data;
  fake.data.models = models.filter(m => m.id !== 'deep');
  await frame.write('How high? @');
  await frame.click('pick-assistant', { id: 'as-lamp' });
  assert.match(notice(frame), /Lamp keeper doesn’t take these.*Deep model/);
  box(frame).focus();
  await frame.key('Enter');
  assert.deepEqual(sent(fake), [{ assistant: 'as-lamp', text: 'How high?', files: [] }]);
  await endAll(fake);
});
test('what an assistant takes can’t be found out: the message stays, says why, and the next Return asks again', async t => {
  const { fake, frame } = await open(t, 'new/as-ledger');
  await choose(frame, { model: 'deep' });
  await frame.write('How high? @');
  fake.fail('assistants.get', 'offline');
  await frame.click('pick-assistant', { id: 'as-lamp' });
  fake.heal('assistants.get');
  box(frame).focus();
  await frame.key('Enter');
  assert.equal(sent(fake).length, 0);
  await frame.key('Enter');
  assert.deepEqual(sent(fake), [{ assistant: 'as-lamp', text: 'How high?', files: [], model: 'deep' }]);
  await endAll(fake);
});
test('the assistant a new chat began with turns out to be gone: what was typed goes to the one that takes its place', async t => {
  const { fake, frame } = await open(t, 'ch-2', { before: f => {
    f.data.chats.unshift({ ...f.data.chats[1], id: 'ch-0', updated: '2026-12-22T09:00:00Z', assistant: { id: 'as-gone', name: 'Harbor bot' } });
  } });
  const held = fake.hold('assistants.get');
  await frame.click('new-chat');
  assert.equal(box(frame).getAttribute('placeholder'), 'Message Harbor bot');
  await choose(frame, { skill: 'sk-digest' });
  await frame.write('Hello');
  held.release();
  await settle();
  assert.equal(box(frame).getAttribute('placeholder'), 'Message Ledger reader');
  assert.equal(box(frame).value, 'Hello');
  await frame.key('Enter');
  assert.deepEqual(sent(fake), [{ assistant: 'as-ledger', text: 'Hello', files: [], skills: ['sk-digest'] }]);
  await endAll(fake);
});
test('the assistant turns out to be gone while its first message is on its way: nobody else gets it', async t => {
  const { fake, frame } = await open(t, 'ch-2', { before: f => {
    f.data.chats.unshift({ ...f.data.chats[1], id: 'ch-0', updated: '2026-12-22T09:00:00Z', assistant: { id: 'as-gone', name: 'Harbor bot' } });
  } });
  const get = fake.hold('assistants.get');
  await frame.click('new-chat');
  const held = await begin(fake, frame, 'Hello');
  get.release();
  await settle();
  assert.deepEqual([box(frame).getAttribute('placeholder'), box(frame).value], ['Message Ledger reader', '']);
  held.release();
  await settle();
  assert.equal(box(frame).value, '');
  assert.match(notice(frame), /Your message to Harbor bot wasn’t sent/);
  assert.match(words(listed(frame)), /Not sent.*Hello/);
  assert.equal(sent(fake).length, 1);
});
test('a starter is clicked while it is found out what the new assistant takes: it waits in the box', async t => {
  const { fake, frame } = await open(t, 'new/as-lamp');
  await frame.show('chat', 'new/as-ledger');
  await choose(frame, { model: 'deep' });
  const held = fake.hold('models.list');
  await frame.write('@');
  await frame.click('pick-assistant', { id: 'as-lamp' });
  await frame.click('say');
  assert.equal(sent(fake).length, 0);
  assert.equal(box(frame).value, 'What changed this week?');
  held.release();
  await settle();
  box(frame).focus();
  await frame.key('Enter');
  assert.deepEqual(sent(fake), [{ assistant: 'as-lamp', text: 'What changed this week?', files: [], model: 'deep' }]);
  await endAll(fake);
});
