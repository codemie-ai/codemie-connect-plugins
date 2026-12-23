// What a chat's tools ask before they run: models and answers that can't keep “ask”, and what the page says then.
import assert from 'node:assert/strict';
import test from 'node:test';
import { boxOf as box, choose, endAll, hint, HOSTILE, last, notice, open, send, sent, thread, words } from './helpers/chat-page.mjs';
import { settle } from './helpers/fake-frame.mjs';

const pressed = (frame, id, assistant = 'as-ledger') => frame.find('policy', { id, assistant }).getAttribute('aria-pressed') === 'true';
const panel = frame => words(frame.doc.querySelector('.config').innerHTML);

// ---------------------------------------------------------------- models whose tools can't wait
const free = f => { f.data.models[1].waits = false; };
test('a model whose tools can’t be made to wait: the picker and the panel say so, and nothing more while nothing was to ask', async t => {
  const { frame } = await open(t, 'ch-1', { before: free });
  await frame.click('open-picker', { kind: 'model' });
  assert.match(words(frame.find('pick-model', { id: 'deep' }).innerHTML), /Deep model.*Its tools run without asking/);
  assert.doesNotMatch(words(frame.find('pick-model', { id: 'plain' }).innerHTML), /without asking/);
  await frame.click('pick-model', { id: 'deep' });
  await frame.click('toggle-panel');
  assert.match(panel(frame), /Model Deep model Its tools run without asking\./);
  assert.match(hint(frame), /^Return sends/);
  await frame.click('open-picker', { kind: 'model' });
  await frame.click('pick-model', { id: 'plain' });
  assert.doesNotMatch(panel(frame), /without asking/);
});
test('“Ask before every tool” with such a model: said under the box and in the panel that it can’t be kept, in a new chat and in one that has begun', async t => {
  for (const route of ['new/as-ledger', 'ch-1']) {
    const { frame } = await open(t, route, { before: free });
    await choose(frame, { model: 'deep' });
    await frame.click('toggle-panel');
    assert.doesNotMatch(panel(frame), /can’t be kept/);
    await frame.click('policy', { id: 'ask' });
    const says = /“Ask before every tool” can’t be kept with Deep model: its tools run without asking/;
    assert.match(hint(frame), says, route);
    assert.match(panel(frame), says, route);
    await choose(frame, { model: 'plain' });
    assert.match(hint(frame), /^Return sends/, route);
    assert.doesNotMatch(panel(frame), /can’t be kept/);
  }
});
test('“ask” goes along to an assistant whose own model is one of these: said without opening any menu', async t => {
  const { frame } = await open(t, 'new/as-ledger', { before: f => { free(f); Object.assign(f.data.assistants[1], { model: 'Deep model', project: 'lantern' }); } });
  await choose(frame, { ask: true });
  await frame.write('How high? @');
  await frame.click('pick-assistant', { id: 'as-tides' });
  await settle();
  assert.match(hint(frame), /can’t be kept with Deep model/);
  await frame.click('toggle-panel');
  assert.match(panel(frame), /can’t be kept with Deep model/);
});
test('Connect can’t keep “ask” as it was asked to: it is said, and the panel shows what applies', async t => {
  const { fake, frame } = await open(t);
  await frame.click('toggle-panel');
  fake.data.chats[0].model = 'deep';
  free(fake);
  await frame.click('policy', { id: 'ask' });
  assert.match(notice(frame), /^“Ask before every tool” can’t be kept in this chat: tools of Ledger reader run without asking\.$/);
  assert.ok(pressed(frame, 'auto'));
  assert.equal(frame.notices.length, 1);
});
test('a model’s name never becomes a tag, wherever these words stand', async t => {
  const { frame } = await open(t, 'ch-1', { before: f => { free(f); f.data.models[1].name = HOSTILE; } });
  await choose(frame, { model: 'deep', ask: true });
  await frame.click('toggle-panel');
  assert.match(hint(frame), /can’t be kept with <img/);
  await frame.click('open-picker', { kind: 'model' });
  assert.equal(frame.doc.querySelectorAll('img').length, 0);
});
test('an assistant whose own model is one of these: the panel gives that reason, and not the author', async t => {
  const { frame } = await open(t, 'ch-1', { before: f => { f.data.models[0].waits = false; } });
  await frame.click('toggle-panel');
  assert.match(panel(frame), /With Plain model its tools run without asking\./);
  assert.doesNotMatch(panel(frame), /The author has fixed this/);
  await frame.click('open-picker', { kind: 'model' });
  assert.match(words(frame.find('pick-model', { id: '' }).innerHTML), /The assistant’s own Plain model · Its tools run without asking/);
  await frame.click('pick-model', { id: 'deep' });
  assert.doesNotMatch(panel(frame), /The author has fixed this/, 'nor for a message to another model');
});
test('the author fixed “never ask”: a chosen model whose tools can’t wait doesn’t read as if another one would ask', async t => {
  const { frame } = await open(t, 'ch-1', { before: f => { free(f); Object.assign(f.data.assistants[0], { policy: 'auto', policyLocked: true }); } });
  await frame.click('toggle-panel');
  assert.match(panel(frame), /Never ask\. The author has fixed this\./);
  await choose(frame, { model: 'deep' });
  assert.match(panel(frame), /Never ask\. The author has fixed this\./);
  assert.doesNotMatch(panel(frame), /With Deep model/);
});
test('Connect couldn’t find out in time what applies: the panel says that, and not that tools never ask', async t => {
  const says = /Connect doesn’t know yet whether its tools wait\. It checks before each message\./;
  for (const policyLocked of [true, false]) {
    const { fake, frame } = await open(t, 'ch-1', { before: f => Object.assign(f.data.assistants[0], { unsure: true, policyLocked }) });
    await frame.click('toggle-panel');
    assert.match(panel(frame), says);
    assert.doesNotMatch(panel(frame), /author has fixed|asked as its author|run without asking/);
    const all = frame.doc.querySelectorAll('.config [data-act=policy]');
    assert.equal(all.length, policyLocked ? 0 : 3, 'nothing is offered that may be fixed');
    assert.ok(all.every(b => b.getAttribute('aria-pressed') === 'false'));
    if (policyLocked) continue;
    await frame.click('policy', { id: 'ask' });
    assert.ok(pressed(frame, 'ask'));
    assert.doesNotMatch(panel(frame), says, 'known by now');
    // And before a chat has begun.
    await frame.show('chat', 'new/as-ledger');
    assert.match(panel(frame), says);
    await frame.click('policy', { id: 'ask' });
    await frame.write('First');
    await frame.key('Enter');
    assert.equal(sent(fake).at(-1).ask, true);
    await endAll(fake);
  }
});
test('why tools run without asking isn’t known before the models are: no reason is given', async t => {
  const { fake, frame } = await open(t, 'ch-1', { before: f => { f.data.models[0].waits = false; } });
  const held = fake.hold('models.list');
  await frame.click('toggle-panel');
  assert.match(panel(frame), /Ledger reader Its tools run without asking\./);
  assert.doesNotMatch(panel(frame), /author has fixed/);
  held.release();
  await settle();
  assert.match(panel(frame), /With Plain model its tools run without asking\./);
});
test('the author fixed “ask”, and the message goes to such a model: both are said', async t => {
  const { fake, frame } = await open(t, 'ch-1', { before: f => { free(f); Object.assign(f.data.assistants[0], { policy: 'ask', policyLocked: true }); } });
  await choose(frame, { model: 'deep' });
  await frame.click('toggle-panel');
  assert.match(panel(frame), /Ask before every tool\. The author has fixed this\. “Ask before every tool” can’t be kept with Deep model/);
  assert.match(hint(frame), /can’t be kept with Deep model/);
  fake.dropped.set('h-1', 'chart.png');
  await frame.dropFiles([{ file: 'h-1', name: 'chart.png', size: 40 }]);
  assert.match(hint(frame), /can’t be kept with Deep model.*Deep model can’t read pictures/);
});
test('an assistant that runs outside CodeMie has its own words: nothing about a model’s tools is added', async t => {
  const { frame } = await open(t, 'new/as-ledger', { before: f => { free(f); Object.assign(f.data.assistants[1], { type: 'a2a', model: 'Deep model' }); } });
  await choose(frame, { ask: true });
  await frame.write('How high? @');
  await frame.click('pick-assistant', { id: 'as-tides' });
  assert.match(notice(frame), /runs outside CodeMie, so its tools don’t ask you first/);
  assert.match(hint(frame), /^Return sends/);
});
test('Connect asks before a message to such a model: No leaves it in the box without a word, Yes sends it', async t => {
  const { fake, frame } = await open(t, 'ch-1', { before: free });
  await choose(frame, { model: 'deep' });
  fake.answer = false;
  await frame.write('And winter?');
  await frame.key('Enter');
  assert.equal(box(frame).value, 'And winter?');
  assert.match(hint(frame), /^Return sends/);
  assert.deepEqual(frame.notices, []);
  assert.equal(fake.data.chats[0].turns.length, 1);
  fake.answer = true;
  await frame.key('Enter');
  assert.equal(box(frame).value, '');
  assert.equal(fake.data.chats[0].turns.length, 2);
  await endAll(fake);
});
test('“Don’t allow” where the calls after it can’t be held back: Connect asks first, and its No changes nothing here', async t => {
  const { fake, frame } = await open(t);
  await send(fake, frame);
  const stream = await last(fake);
  fake.step(stream, { id: 's-1', name: 'create_issue', state: 'waiting' });
  fake.end(stream, 'waiting');
  await settle();
  free(fake);
  fake.data.chats[0].model = 'deep';
  const before = thread(frame);
  assert.match(words(before), /A tool waits for your OK/);
  fake.answer = false;
  await frame.click('deny');
  assert.equal(thread(frame), before);
  assert.deepEqual([frame.notices, fake.asked('chat.deny').length, fake.asked('chat.get').length], [[], 1, 1]);
  fake.answer = true;
  await frame.click('deny');
  assert.doesNotMatch(words(thread(frame)), /waits for your OK/);
  await endAll(fake);
});
