// What a chat's tools ask before they run: models and answers that can't keep “ask”, and what the page says then.
import assert from 'node:assert/strict';
import test from 'node:test';
import { boxOf as box, choose, endAll, hint, HOSTILE, last, notice, open, send, sent, thread, words } from './helpers/chat-page.mjs';
import { BARRED } from './helpers/fake-codemie.mjs';
import { settle } from './helpers/fake-frame.mjs';

const pressed = (frame, id, assistant = 'as-ledger') => frame.find('policy', { id, assistant }).getAttribute('aria-pressed') === 'true';
const panel = frame => words(frame.doc.querySelector('.config').innerHTML);

// ---------------------------------------------------------------- models whose tools can't wait
const free = f => { f.data.models[1].waits = false; };
const NO = '“Ask before every tool” can’t be kept with Deep model. Choose another model.';
/** The first chat asks before every tool, and its own model is one of these. */
const barred = f => { free(f); Object.assign(f.data.chats[0], { model: 'deep', policy: 'ask' }); };
/** Return in the message box, wherever the keyboard was. */
const enter = async frame => { box(frame).focus(); await frame.key('Enter'); await settle(); };
const rows = frame => frame.doc.querySelectorAll('.pop [data-act=pick-model]').map(el => [el.dataset.id, words(el.innerHTML).trim(), el.getAttribute('aria-checked') === 'true']);
test('a model whose tools can’t be made to wait: the picker and the panel say so, and the line under the box doesn’t while nothing was to ask', async t => {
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
test('“Ask before changes” stays pressed with such a model, and the panel says that it doesn’t count: in a new chat, and in one that has begun', async t => {
  const says = 'With Deep model its tools run without asking, whatever is chosen here.';
  const buttons = frame => Object.fromEntries(['ask', 'smart', 'auto'].map(id => [id, pressed(frame, id)]));
  for (const route of ['new/as-ledger', 'ch-1']) {
    const { frame } = await open(t, route, { before: free });
    await frame.click('toggle-panel');
    assert.ok(!panel(frame).includes('without asking'), route);
    await choose(frame, { model: 'deep' });
    assert.deepEqual(buttons(frame), { ask: false, smart: true, auto: false }, route);
    assert.equal(panel(frame).split(says).length, 2, `${route}: once`);
    assert.match(hint(frame), /^Return sends/, 'nothing new under the box');
    // The rule that was chosen says it in its own words, and “Never ask” keeps its word.
    await frame.click('policy', { id: 'ask' });
    assert.deepEqual(buttons(frame), { ask: true, smart: false, auto: false }, route);
    assert.ok(!panel(frame).includes(says), route);
    assert.match(panel(frame), /“Ask before every tool” can’t be kept with Deep model/);
    await choose(frame, { model: 'plain' });
    assert.doesNotMatch(panel(frame), /without asking/, route);
  }
  const { frame } = await open(t, 'ch-1', { before: f => { free(f); f.data.chats[0].notes = { 'as-ledger': { policy: 'auto', over: 'smart' } }; } });
  await choose(frame, { model: 'deep' });
  await frame.click('toggle-panel');
  assert.deepEqual(buttons(frame), { ask: false, smart: false, auto: true });
  assert.doesNotMatch(panel(frame), /whatever is chosen|can’t be kept/);
});
test('a chat that got such a model in between, in CodeMie: known after the next answer, with its name', async t => {
  for (const isOpen of [true, false]) {
    const { fake, frame } = await open(t, 'ch-1', { before: free });
    if (isOpen) { await frame.click('toggle-panel'); assert.ok(pressed(frame, 'smart')); }
    await send(fake, frame, 'And winter?');
    fake.data.chats[0].model = 'deep';
    await endAll(fake);
    if (!isOpen) await frame.click('toggle-panel');
    assert.match(panel(frame), /Deep model: its tools run without asking\..* Model Deep model Its tools run without asking\./);
    assert.equal(frame.doc.querySelectorAll('.config [data-act=policy][aria-pressed=true]').length, 0, 'nothing says that it asks');
    assert.match(words(frame.html()), /And winter/);
    assert.deepEqual(frame.doc.querySelectorAll('[data-act=open-picker][data-kind=model]').map(b => words(b.innerHTML).trim()), ['Deep model', 'Deep model'], 'under the message box too');
  }
});
test('Connect couldn’t find out what applies, but the model can’t wait: that is known, and said alone', async t => {
  const { frame } = await open(t, 'new/as-ledger', { before: f => { free(f); f.data.assistants[0].unsure = true; } });
  await frame.click('toggle-panel');
  await choose(frame, { model: 'deep' });
  assert.match(panel(frame), /With Deep model its tools run without asking, whatever is chosen here\./);
  assert.doesNotMatch(panel(frame), /doesn’t know/);
  await frame.click('policy', { id: 'ask' });
  assert.match(panel(frame), /can’t be kept with Deep model\. Choose another model\. Press “Ask before every tool” again to take it back\./);
  assert.doesNotMatch(panel(frame), /doesn’t know/);
});
test('“Ask before every tool” with such a model: said under the box and in the panel that it can’t be kept, in a new chat and in one that has begun', async t => {
  for (const route of ['new/as-ledger', 'ch-1']) {
    const { frame } = await open(t, route, { before: free });
    await choose(frame, { model: 'deep' });
    await frame.click('toggle-panel');
    assert.doesNotMatch(panel(frame), /can’t be kept/);
    await frame.click('policy', { id: 'ask' });
    assert.equal(hint(frame), NO, route);
    assert.ok(panel(frame).includes(NO), route);
    assert.doesNotMatch(panel(frame), /without asking/, 'a message isn’t sent so');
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
test('the chat’s model is one of these: that counts for somebody picked with @ too, whose own model waits', async t => {
  const { fake, frame } = await open(t, 'ch-1', { before: barred });
  await frame.write('How high? @');
  await frame.click('pick-assistant', { id: 'as-tides' });
  assert.equal(hint(frame), NO);
  await choose(frame, { model: 'plain' });
  await enter(frame);
  await endAll(fake);
  await choose(frame, { model: 'deep' });
  await frame.click('toggle-panel');
  assert.ok(panel(frame).includes(`Tide planner ${NO}`), 'they answered there');
  // The other way round: the chat's model waits, and their own doesn't. It isn't the one that answers.
  const other = await open(t, 'ch-1', { before: f => { free(f); Object.assign(f.data.chats[0], { model: 'plain', policy: 'ask' }); f.data.assistants[1].model = 'Deep model'; } });
  await other.frame.write('How high? @');
  await other.frame.click('pick-assistant', { id: 'as-tides' });
  assert.equal(hint(other.frame), 'Tools of Tide planner run without asking, and that can’t be changed here.');
});
test('Connect can’t keep “ask” as it was asked to: it is said under the box, and the panel shows what applies', async t => {
  const { fake, frame } = await open(t, 'ch-1', { before: free });
  await frame.click('toggle-panel');
  // Changed in CodeMie meanwhile.
  fake.data.chats[0].model = 'deep';
  await frame.click('policy', { id: 'ask' });
  assert.equal(hint(frame), NO);
  assert.ok(panel(frame).includes(NO));
  assert.ok(!frame.doc.querySelector('.config [data-act=policy]'));
});
test('a model’s name never becomes a tag, wherever these words stand', async t => {
  const { frame } = await open(t, 'ch-1', { before: f => { free(f); f.data.models[1].name = HOSTILE; } });
  await choose(frame, { model: 'deep', ask: true });
  await frame.click('toggle-panel');
  assert.match(hint(frame), /can’t be kept with <img/);
  await frame.click('open-picker', { kind: 'model' });
  assert.equal(frame.doc.querySelectorAll('img').length, 0);
});
test('an assistant whose own model is one of these: the panel gives that reason', async t => {
  const { frame } = await open(t, 'ch-1', { before: f => { f.data.models[0].waits = false; } });
  await frame.click('toggle-panel');
  assert.match(panel(frame), /can’t be kept with Plain model: its tools run without asking\./);
  assert.doesNotMatch(panel(frame), /author|can’t be changed/);
  await frame.click('open-picker', { kind: 'model' });
  assert.match(words(frame.find('pick-model', { id: '' }).innerHTML), /The assistant’s own Plain model · Its tools run without asking/);
  await frame.click('pick-model', { id: 'deep' });
  assert.doesNotMatch(panel(frame), /author|can’t be changed/, 'nor for a message to another model');
});
test('“never ask” can’t be changed: a chosen model whose tools can’t wait doesn’t read as if another one would ask', async t => {
  const { frame } = await open(t, 'ch-1', { before: f => { free(f); Object.assign(f.data.assistants[0], { policy: 'auto', policyLocked: true }); } });
  await frame.click('toggle-panel');
  assert.match(panel(frame), /Tools of Ledger reader run without asking, and that can’t be changed here\./);
  await choose(frame, { model: 'deep' });
  assert.match(panel(frame), /Tools of Ledger reader run without asking, and that can’t be changed here\./);
  assert.doesNotMatch(panel(frame), /with Deep model/);
});
test('Connect couldn’t find out in time what applies: the panel says that, and not that tools never ask', async t => {
  const says = /Connect doesn’t know whether its tools wait: they may run without asking\./;
  for (const policyLocked of [true, false]) {
    const { fake, frame } = await open(t, 'ch-1', { before: f => Object.assign(f.data.assistants[0], { unsure: true, policyLocked }) });
    await frame.click('toggle-panel');
    assert.match(panel(frame), says);
    assert.doesNotMatch(panel(frame), /author|tools run without asking|Tools of/);
    const all = frame.doc.querySelectorAll('.config [data-act=policy]');
    assert.equal(all.length, policyLocked ? 0 : 3, 'nothing is offered that may be fixed');
    assert.ok(all.every(b => b.getAttribute('aria-pressed') === 'false'));
    if (policyLocked) continue;
    await frame.click('policy', { id: 'ask' });
    assert.ok(pressed(frame, 'ask'), 'the chat asks');
    assert.match(panel(frame), says);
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
  assert.match(panel(frame), /Tools of Ledger reader run without asking\./);
  assert.doesNotMatch(panel(frame), /author|can’t be changed/);
  held.release();
  await settle();
  assert.match(panel(frame), /can’t be kept with Plain model: its tools run without asking\./);
});
test('“ask” can’t be changed, and the message goes to such a model: that is said, and nothing else', async t => {
  const { fake, frame } = await open(t, 'ch-1', { before: f => { free(f); Object.assign(f.data.assistants[0], { policy: 'ask', policyLocked: true }); } });
  await choose(frame, { model: 'deep' });
  await frame.click('toggle-panel');
  assert.match(panel(frame), /Ledger reader “Ask before every tool” can’t be kept with Deep model: its tools run without asking\. Model/);
  assert.match(hint(frame), /can’t be kept with Deep model/);
  fake.dropped.set('h-1', 'chart.png');
  await frame.dropFiles([{ file: 'h-1', name: 'chart.png', size: 40 }]);
  assert.match(hint(frame), /can’t be kept with Deep model.*Deep model can’t read pictures/);
});
test('only the author wants to be asked, or the assistant’s own model can’t wait either: the message goes, and it is said that nothing asks', async t => {
  for (const [how, before, says] of [
    ['the author', f => { free(f); f.data.chats[0].model = 'deep'; f.data.assistants[0].policy = 'ask'; }, /can’t be kept with Deep model: its tools run without asking\./],
    ['its own', f => { barred(f); f.data.models[0].waits = false; }, /can’t be kept with Deep model: its tools run without asking\./],
    ['its own, and its rule isn’t known', f => { barred(f); f.data.models[0].waits = false; f.data.assistants[0].unsure = true; }, /can’t be kept with Deep model: its tools run without asking\./],
    ['fixed “never”', f => { barred(f); Object.assign(f.data.assistants[0], { policy: 'auto', policyLocked: true }); }, /can’t be kept with Deep model: its tools run without asking\./],
  ]) {
    const { fake, frame } = await open(t, 'ch-1', { before });
    await frame.click('toggle-panel');
    assert.match(panel(frame), says, how);
    await frame.write('And winter?');
    await frame.key('Enter');
    assert.deepEqual([box(frame).value, frame.notices, sent(fake).length], ['', [], 1], how);
    await endAll(fake);
  }
});
test('a message that Connect doesn’t send in a chat that asks before every tool: it stays in the box with the reason, and goes with another model', async t => {
  for (const [route, before] of [['new/as-ledger', free], ['ch-1', free], ['ch-1', barred]]) {
    const { fake, frame } = await open(t, route, { before });
    if (before === free) await choose(frame, { model: 'deep', ask: true });
    const chats = fake.data.chats.length;
    await frame.write('And winter?');
    assert.equal(hint(frame), NO, 'said before it is sent');
    await frame.key('Enter');
    await settle();
    assert.equal(box(frame).value, 'And winter?');
    assert.equal(hint(frame).trim(), `Not sent. ${BARRED}. Your message is still here.`, 'once, and for certain');
    assert.doesNotMatch(words(frame.html()), /isn’t known/);
    assert.deepEqual([frame.notices, fake.data.chats.length, sent(fake).length], [[], chats, 1]);
    await choose(frame, { model: 'plain' });
    assert.match(hint(frame), /^Return sends/, 'the reason is gone');
    await enter(frame);
    assert.deepEqual([box(frame).value, sent(fake).length, sent(fake).at(-1).model], ['', 2, 'plain']);
    await endAll(fake);
  }
});
test('the chat got such a model meanwhile: Connect’s refusal says it, and then the page knows it', async t => {
  const { fake, frame } = await open(t, 'ch-1', { before: f => { free(f); f.data.chats[0].policy = 'ask'; } });
  fake.data.chats[0].model = 'deep';
  await frame.write('And winter?');
  assert.match(hint(frame), /^Return sends/);
  await frame.key('Enter');
  await settle();
  assert.equal(hint(frame).trim(), `Not sent. ${BARRED}. Your message is still here.`);
  await frame.click('open-picker', { kind: 'model' });
  assert.match(rows(frame)[0][1], /^As this chat is set Deep model/);
  await frame.key('Escape');
  // “Answer again” has no box: the reason is a notice.
  await frame.click('answer-again');
  await settle();
  assert.deepEqual(frame.notices, [`${BARRED}.`]);
  await choose(frame, { model: 'plain' });
  await enter(frame);
  assert.equal(sent(fake).at(-1).model, 'plain');
  await endAll(fake);
});
test('the user lets the tools of this assistant run in a chat that asks: any model will do, and the reason goes', async t => {
  const { fake, frame } = await open(t, 'ch-1', { before: free });
  await choose(frame, { model: 'deep', ask: true });
  await frame.write('And winter?');
  await frame.key('Enter');
  await settle();
  assert.match(hint(frame), /^Not sent\./);
  await frame.click('toggle-panel');
  await frame.click('policy', { id: 'auto' });
  assert.doesNotMatch(hint(frame), /Not sent|Choose another/);
  assert.doesNotMatch(panel(frame), /Choose another/);
  await enter(frame);
  assert.deepEqual([box(frame).value, sent(fake).length], ['', 2]);
  await endAll(fake);
});
test('another model is picked in such a chat: Connect holds the tools back, so nothing is in doubt', async t => {
  const { fake, frame } = await open(t, 'ch-1', { before: barred });
  await frame.click('toggle-panel');
  assert.ok(panel(frame).includes(NO));
  await choose(frame, { model: 'plain' });
  assert.match(hint(frame), /^Return sends/);
  assert.doesNotMatch(panel(frame), /doesn’t know|without asking|can’t be kept/);
  assert.match(panel(frame), /Ledger reader Ask before every tool\. /);
  // What its author has fixed holds all the same.
  const fixed = await open(t, 'ch-1', { before: f => { barred(f); Object.assign(f.data.assistants[0], { policy: 'smart', policyLocked: true }); } });
  assert.equal(hint(fixed.frame), NO);
  await choose(fixed.frame, { model: 'plain' });
  assert.equal(hint(fixed.frame), 'Tools of Ledger reader ask before changes only, and that can’t be changed here.');
  // A chat that doesn't ask by itself: nobody knows.
  const other = await open(t, 'ch-1', { before: f => { free(f); f.data.chats[0].model = 'deep'; } });
  await choose(other.frame, { model: 'plain' });
  await other.frame.click('toggle-panel');
  assert.match(panel(other.frame), /Connect doesn’t know whether its tools wait/);
  await endAll(fake);
});
test('the menu of models in such a chat: which ones don’t go, and the assistant’s own first, by its name', async t => {
  const { fake, frame } = await open(t, 'ch-1', { before: f => { barred(f); f.data.models.reverse(); } });
  await frame.click('open-picker', { kind: 'model' });
  const not = 'Not while this chat asks before every tool';
  assert.deepEqual(rows(frame), [['', `As this chat is set Deep model · ${not}`, true], ['plain', 'Plain model The assistant’s own · The default', false], ['deep', `Deep model ${not}`, false]]);
  await frame.click('pick-model', { id: 'plain' });
  await frame.click('open-picker', { kind: 'model' });
  assert.deepEqual(rows(frame).map(r => r[2]), [false, true, false]);
  await frame.key('Escape');
  await frame.write('And winter?');
  await frame.key('Enter');
  assert.equal(sent(fake).at(-1).model, 'plain');
  await endAll(fake);
});
test('a message to such a model goes without a question, from the page and from Connect; that its tools don’t ask stays to be read', async t => {
  const { fake, frame } = await open(t, 'ch-1', { before: free });
  await choose(frame, { model: 'deep' });
  await frame.click('toggle-panel');
  // Whatever Connect would ask, the user says No to.
  fake.answer = false;
  await frame.write('And winter?');
  await frame.key('Enter');
  assert.deepEqual([box(frame).value, frame.notices, frame.sheet ?? null, sent(fake).length], ['', [], null, 1]);
  assert.match(panel(frame), /Its tools run without asking\./);
  await endAll(fake);
});
test('“Don’t allow” where the calls after it can’t be held back goes without a question, too', async t => {
  const { fake, frame } = await open(t);
  await send(fake, frame);
  const stream = await last(fake);
  fake.step(stream, { id: 's-1', name: 'create_issue', state: 'waiting' });
  fake.end(stream, 'waiting');
  await settle();
  free(fake);
  fake.data.chats[0].model = 'deep';
  assert.match(words(thread(frame)), /A tool waits for your OK/);
  fake.answer = false;
  await frame.click('deny');
  assert.doesNotMatch(words(thread(frame)), /waits for your OK/);
  assert.deepEqual([frame.notices, fake.asked('chat.deny').length], [[], 1]);
  await endAll(fake);
});
