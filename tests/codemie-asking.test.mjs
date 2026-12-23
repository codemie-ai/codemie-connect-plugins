// What a chat's tools ask before they run: “ask” that was chosen before there was a chat to keep it, and whose it is.
import assert from 'node:assert/strict';
import test from 'node:test';
import { S } from '../plugins/codemie/ui/kit.js';
import { begin, boxOf as box, choose, endAll, hint, notice, open, send, sent, words } from './helpers/chat-page.mjs';
import { settle } from './helpers/fake-frame.mjs';

const STARTER = 'What changed this week?';
const pressed = (frame, id, assistant = 'as-ledger') => frame.find('policy', { id, assistant }).getAttribute('aria-pressed') === 'true';
const panel = frame => words(frame.doc.querySelector('.config').innerHTML);
const free = f => { f.data.models[1].waits = false; };
/** The starter on an assistant's own page. */
const start = async (frame, id) => { await frame.show('assistants', id); await frame.click('starter'); await settle(); };

// ---------------------------------------------------------------- starters
test('a starter asks no less than the user did for this assistant; what else was chosen stays with its message', async t => {
  const { fake, frame } = await open(t, 'new/as-ledger');
  await choose(frame, { model: 'deep', skill: 'sk-knots', source: 'src-handbook', tool: 'web', ask: true });
  await frame.write('Half a question');
  await start(frame, 'as-ledger');
  assert.deepEqual(sent(fake), [{ assistant: 'as-ledger', text: STARTER, files: [], ask: true }]);
  assert.equal(fake.data.chats[0].policy, 'ask', 'and its chat keeps it');
  await endAll(fake);
  await frame.click('new-with', { id: 'as-ledger' });
  assert.equal(box(frame).value, 'Half a question');
  await frame.key('Enter');
  assert.deepEqual(sent(fake)[1], { assistant: 'as-ledger', text: 'Half a question', files: [], model: 'deep', skills: ['sk-knots'], sources: ['src-handbook'], web: true, ask: true });
  await endAll(fake);
});
test('a starter asks too while the message it was chosen for is on its way, and when nothing was typed; not for another assistant', async t => {
  for (const [text, to, ask] of [['First', 'as-ledger', true], ['', 'as-ledger', true], ['First', 'as-tides', undefined]]) {
    const { fake, frame } = await open(t, 'new/as-ledger');
    await choose(frame, { ask: true });
    const held = text && await begin(fake, frame, text);
    await start(frame, to);
    assert.deepEqual([sent(fake).at(-1).text, sent(fake).at(-1).ask], [STARTER, ask]);
    if (held) held.release();
    await settle();
    await endAll(fake);
  }
});
test('typed and chosen before any assistant was known, then a starter: it is sent alone, and the rest waits', async t => {
  const { fake, frame } = await open(t, 'new', { before: f => { f.data.chats.length = 0; } });
  await choose(frame, { skill: 'sk-knots' });
  await frame.write('Hello');
  await start(frame, 'as-tides');
  assert.deepEqual(sent(fake), [{ assistant: 'as-tides', text: STARTER, files: [] }]);
  await endAll(fake);
  await frame.click('new-with', { id: 'as-tides' });
  assert.equal(box(frame).value, 'Hello');
});

// ---------------------------------------------------------------- until the chat keeps it
test('the page is left before the first message is taken: the chat keeps “ask” once the page is open again, and nobody hears of a missing right', async t => {
  const { fake, frame } = await open(t, 'new/as-ledger');
  await choose(frame, { ask: true });
  const held = await begin(fake, frame, 'First');
  await frame.hide();
  fake.screen = false;
  held.release();
  await settle();
  await endAll(fake);
  assert.equal(fake.data.chats[0].policy, 'smart');
  fake.screen = true;
  await frame.show('chat', '');
  assert.deepEqual(frame.notices, []);
  assert.deepEqual(fake.asked('chat.policy').at(-1), { chat: 'ch-new-1', assistant: 'as-ledger', policy: 'ask' });
  assert.equal(fake.data.chats[0].policy, 'ask');
  const asked = fake.asked('chat.policy').length;
  await frame.show('chat', 'ch-1');
  await frame.show('chat', 'ch-new-1');
  assert.equal(fake.asked('chat.policy').length, asked, 'once');
  await frame.write('Second');
  await frame.key('Enter');
  assert.equal(sent(fake).at(-1).ask, undefined, 'the chat has it now');
  await endAll(fake);
});
test('the page is left while the chat is told to keep “ask”: the same; what fails then is said for its own reason', async t => {
  const { fake, frame } = await open(t, 'new/as-ledger');
  await choose(frame, { ask: true });
  const held = fake.hold('chat.policy');
  await frame.write('First');
  await frame.key('Enter');
  await endAll(fake);
  await frame.hide();
  fake.fail('chat.policy', 'permission');
  held.release();
  await settle();
  fake.fail('chat.policy', 'offline');
  await frame.show('chat', '');
  await settle();
  assert.equal(frame.notices.length, 1);
  assert.match(notice(frame), /This chat doesn’t keep “Ask before every tool” yet\. Can’t reach codemie\.example\.com/);
  await frame.write('Second');
  await frame.key('Enter');
  assert.equal(sent(fake).at(-1).ask, true);
  await endAll(fake);
});

test('the account may not change what a chat asks: that is the reason then', async t => {
  const { fake, frame } = await open(t, 'new/as-ledger');
  await choose(frame, { ask: true });
  fake.fail('chat.policy', 'permission');
  await send(fake, frame, 'First');
  await endAll(fake);
  assert.match(notice(frame), /This chat doesn’t keep “Ask before every tool” yet\. Your account can’t open this/);
  await frame.show('assistants');
  await frame.show('chat', '');
  assert.equal(frame.notices.length, 1, 'and it isn’t tried again by itself');
});

// ---------------------------------------------------------------- whose it is
test('“ask” that the chat doesn’t keep yet goes with every message, whoever answers; only its own assistant’s setting ends that', async t => {
  const { fake, frame } = await open(t, 'new/as-ledger');
  await choose(frame, { ask: true });
  fake.fail('chat.policy', 'offline');
  await send(fake, frame, 'First');
  await endAll(fake);
  await frame.write('How high? @');
  await frame.click('pick-assistant', { id: 'as-tides' });
  await frame.key('Enter');
  await endAll(fake);
  fake.heal('chat.policy');
  await frame.click('toggle-panel');
  assert.deepEqual([pressed(frame, 'ask'), pressed(frame, 'smart', 'as-tides')], [true, true], 'each shows its own');
  await frame.click('policy', { id: 'smart', assistant: 'as-tides' });
  assert.deepEqual([pressed(frame, 'ask'), pressed(frame, 'smart', 'as-tides')], [true, true]);
  await frame.write('Second');
  await frame.key('Enter');
  assert.deepEqual([sent(fake).at(-1).assistant, sent(fake).at(-1).ask], ['as-ledger', true]);
  await endAll(fake);
  free(fake);
  S.chat.lists.clear();
  await choose(frame, { model: 'deep' });
  assert.match(hint(frame), /can’t be kept with Deep model/);
  await frame.write('And tomorrow? @');
  await frame.click('pick-assistant', { id: 'as-tides' });
  assert.match(hint(frame), /can’t be kept with Deep model/, 'nor for this one');
  await frame.key('Enter');
  assert.deepEqual([sent(fake).at(-1).assistant, sent(fake).at(-1).ask], ['as-tides', true]);
  await endAll(fake);
  await frame.click('policy', { id: 'smart', assistant: 'as-ledger' });
  await frame.write('Third');
  await frame.key('Enter');
  assert.equal(sent(fake).at(-1).ask, undefined);
  await endAll(fake);
});
/** A chat with Ledger reader that was to ask before every tool, and that CodeMie doesn't let keep it. */
async function unkept(t, opts) {
  const { fake, frame } = await open(t, 'new/as-ledger', opts);
  await choose(frame, { ask: true });
  fake.fail('chat.policy', 'offline');
  const held = await begin(fake, frame, 'First');
  return { fake, frame, taken: async () => { held.release(); await settle(); await endAll(fake); } };
}
const toTides = async (frame, text) => { await frame.write(`${text} @`); await frame.click('pick-assistant', { id: 'as-tides' }); };
const newest = fake => { const { assistant, text, turn, ask } = sent(fake).at(-1); return [assistant, text ?? turn, ask]; };
test('a chat that doesn’t keep “ask” yet: a message to another assistant asks too, also chosen while the first one was under way, and so does “Answer again”', async t => {
  for (const when of ['after', 'while']) {
    const { fake, frame, taken } = await unkept(t);
    if (when === 'after') await taken();
    await toTides(frame, 'How high?');
    if (when === 'while') await taken();
    assert.match(notice(frame), /Each message you send goes on asking for it/);
    await frame.key('Enter');
    assert.deepEqual(newest(fake), ['as-tides', 'How high?', true], when);
    await endAll(fake);
    await frame.click('answer-again');
    assert.deepEqual(newest(fake), ['as-tides', 1, true], when);
    await endAll(fake);
  }
});
test('CodeMie names another assistant first by now: “ask” stays with the one it was chosen for', async t => {
  const { fake, frame, taken } = await unkept(t);
  await taken();
  await toTides(frame, 'How high?');
  await frame.key('Enter');
  await endAll(fake);
  // The one that answers now.
  fake.data.chats[0].assistant = { id: 'as-tides', name: 'Tide planner' };
  await frame.show('chat', 'ch-1');
  await frame.show('chat', 'ch-new-1');
  assert.match(box(frame).getAttribute('placeholder'), /Tide planner/);
  await frame.click('toggle-panel');
  assert.ok(pressed(frame, 'ask', 'as-ledger'));
  assert.match(panel(frame), /Tide planner.*Every message here asks before every tool until this chat keeps what you chose for Ledger reader\./);
  await frame.write('And now? @');
  await frame.click('pick-assistant', { id: 'as-ledger' });
  await frame.key('Enter');
  assert.deepEqual(newest(fake), ['as-ledger', 'And now?', true]);
  await endAll(fake);
  fake.heal('chat.policy');
  await frame.click('policy', { id: 'smart', assistant: 'as-tides' });
  await frame.write('Second');
  await frame.key('Enter');
  assert.deepEqual(newest(fake), ['as-tides', 'Second', true], 'another one’s setting');
  await endAll(fake);
  await frame.click('policy', { id: 'ask', assistant: 'as-ledger' });
  assert.equal(fake.data.chats[0].policy, 'ask');
  assert.ok(pressed(frame, 'ask', 'as-ledger') && pressed(frame, 'ask', 'as-tides'), 'the chat asks whoever answers');
  assert.doesNotMatch(panel(frame), /until this chat keeps/);
  await frame.write('Third');
  await frame.key('Enter');
  assert.deepEqual(newest(fake), ['as-tides', 'Third', undefined], 'the chat has it now');
  await endAll(fake);
});
test('the panel says of each assistant why it is asked, when the chat doesn’t keep “ask” yet: not of one that always asks', async t => {
  for (const [own, says] of [['smart', true], ['ask', false]]) {
    const { fake, frame, taken } = await unkept(t, { before: f => { f.data.assistants[1].policy = own; } });
    await taken();
    await toTides(frame, 'How high?');
    await frame.key('Enter');
    await endAll(fake);
    await frame.click('toggle-panel');
    assert.equal(/until this chat keeps what you chose for Ledger reader/.test(panel(frame)), says, own);
  }
});
test('the assistant that “ask” was chosen for isn’t in the chat any more: the setting of who is there ends it', async t => {
  const { fake, frame, taken } = await unkept(t);
  await taken();
  Object.assign(fake.data.chats[0], { assistant: { id: 'as-tides', name: 'Tide planner' }, turns: [] });
  await frame.show('chat', 'ch-1');
  await frame.show('chat', 'ch-new-1');
  fake.heal('chat.policy');
  await frame.write('Second');
  await frame.key('Enter');
  assert.equal(sent(fake).at(-1).ask, true);
  await endAll(fake);
  await frame.click('toggle-panel');
  assert.ok(pressed(frame, 'ask', 'as-tides'), 'as the messages go');
  await frame.click('policy', { id: 'smart', assistant: 'as-tides' });
  await frame.write('Third');
  await frame.key('Enter');
  assert.equal(sent(fake).at(-1).ask, undefined);
  await endAll(fake);
});
test('another chat is on screen when “ask” can’t be kept: the words name the chat they are about', async t => {
  for (const [spoil, says] of [
    [f => f.fail('chat.policy', 'offline'), /^“First” doesn’t keep “Ask before every tool” yet\. Can’t reach codemie\.example\.com\. Each message you send there goes on asking for it\.$/],
    [f => { f.data.assistants[0].type = 'a2a'; }, /^“Ask before every tool” can’t be kept in “First”: tools of Ledger reader run without asking\.$/],
  ]) {
    const { fake, frame } = await open(t, 'new/as-ledger');
    await choose(frame, { ask: true });
    const held = fake.hold('chat.policy');
    await send(fake, frame, 'First');
    await endAll(fake);
    await frame.show('chat', 'ch-1');
    spoil(fake);
    held.release();
    await settle();
    assert.match(notice(frame), says);
  }
});
test('“ask” goes along to an assistant whose author fixed something else: said under the box, in the panel and once the chat has begun', async t => {
  const says = /“Ask before every tool” can’t be kept with Tide planner: its author has fixed when it asks\./;
  const { fake, frame } = await open(t, 'new/as-ledger', { before: f => Object.assign(f.data.assistants[1], { policy: 'smart', policyLocked: true }) });
  await choose(frame, { ask: true });
  await toTides(frame, 'How high?');
  assert.match(hint(frame), says);
  await frame.click('toggle-panel');
  assert.match(panel(frame), says);
  await frame.key('Enter');
  box(frame).focus();
  await frame.key('Enter');
  await endAll(fake);
  assert.equal(sent(fake).at(-1).ask, true);
  assert.match(notice(frame), /^“Ask before every tool” can’t be kept in this chat: the author of Tide planner has fixed when it asks\.$/);

  // In a chat that has begun, for one message.
  const { fake: other, frame: page, taken } = await unkept(t);
  Object.assign(other.data.assistants[1], { policy: 'smart', policyLocked: true });
  await taken();
  await toTides(page, 'How high?');
  assert.match(hint(page), says);
});
test('two settings one after the other: what was read after the first one doesn’t bring it back, nor who else answers here', async t => {
  const { fake, frame } = await open(t);
  await toTides(frame, 'How high?');
  await frame.key('Enter');
  await endAll(fake);
  await frame.click('toggle-panel');
  const { call } = fake;
  let late;
  const gate = new Promise(done => { late = done; });
  let isFirst = true;
  fake.call = async (op, args) => { const got = await call(op, args); if (op === 'chat.get' && isFirst) { isFirst = false; await gate; } return got; };
  await frame.click('policy', { id: 'ask', assistant: 'as-ledger' });
  await frame.click('policy', { id: 'smart', assistant: 'as-ledger' });
  assert.ok(pressed(frame, 'smart', 'as-ledger') && pressed(frame, 'ask', 'as-tides'));
  late();
  await settle();
  assert.ok(pressed(frame, 'smart', 'as-ledger') && pressed(frame, 'ask', 'as-tides'));
});
test('nor does what was read when the panel opened', async t => {
  const { fake, frame } = await open(t);
  const { call } = fake;
  let late;
  const gate = new Promise(done => { late = done; });
  fake.call = async (op, args) => { const got = await call(op, args); if (op === 'chat.get') await gate; return got; };
  await frame.click('toggle-panel');
  await frame.click('policy', { id: 'ask', assistant: 'as-ledger' });
  late();
  await settle();
  assert.ok(pressed(frame, 'ask', 'as-ledger'));
});
test('another setting is chosen while the chat is still told to keep “ask”: what fails then isn’t told as if “ask” went on', async t => {
  const { fake, frame } = await open(t, 'new/as-ledger');
  await choose(frame, { ask: true });
  const held = fake.hold('chat.policy');
  await send(fake, frame, 'First');
  await endAll(fake);
  await frame.click('toggle-panel');
  await frame.click('policy', { id: 'smart' });
  fake.fail('chat.policy', 'offline');
  held.release();
  await settle();
  assert.deepEqual(frame.notices, []);
  await frame.write('Second');
  await frame.key('Enter');
  assert.equal(sent(fake).at(-1).ask, undefined);
  await endAll(fake);
});
test('the chat was told to keep “ask” while no page was on screen, and the answer comes when one is: it is told again, without a word about rights', async t => {
  const { fake, frame } = await open(t, 'new/as-ledger');
  await choose(frame, { ask: true });
  const first = await begin(fake, frame, 'First');
  await frame.hide();
  fake.screen = false;
  const held = fake.hold('chat.policy');
  first.release();
  await settle();
  await endAll(fake);
  assert.equal(fake.asked('chat.policy').length, 1);
  fake.screen = true;
  await frame.show('chat', '');
  held.release();
  await settle();
  assert.deepEqual(frame.notices, []);
  assert.equal(fake.data.chats[0].policy, 'ask');
});

// ---------------------------------------------------------------- an answer under way
test('the policy changes while an answer is under way: it says that this one goes on as before', async t => {
  const { fake, frame } = await open(t);
  await send(fake, frame);
  await frame.click('toggle-panel');
  await frame.click('policy', { id: 'ask' });
  assert.match(notice(frame), /The answer under way goes on with the old rule/);
  assert.ok(pressed(frame, 'ask'));
  await endAll(fake);
  await frame.click('policy', { id: 'smart' });
  assert.equal(frame.notices.length, 1, 'nothing is under way');
});
