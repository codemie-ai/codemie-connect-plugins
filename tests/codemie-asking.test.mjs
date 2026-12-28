// What a chat's tools ask before they run: “ask” chosen for a new chat, which Connect keeps from its first message
// on, the settings of a chat that exists, and who asks less all the same.
import assert from 'node:assert/strict';
import test from 'node:test';
import { begin, boxOf as box, choose, endAll, hint, HOSTILE, notice, open, send, sent, words } from './helpers/chat-page.mjs';
import { settle } from './helpers/fake-frame.mjs';
import { same } from './helpers/same.mjs';

const STARTER = 'What changed this week?';
const pressed = (frame, id, assistant = 'as-ledger') => frame.find('policy', { id, assistant }).getAttribute('aria-pressed') === 'true';
/** What the panel says under “Before a tool runs”. */
const panel = frame => words(frame.doc.querySelector('.config section').innerHTML).trim();
/** How much Tide planner asks can't be changed. */
const fixed = policy => f => Object.assign(f.data.assistants[1], { policy, policyLocked: true });
const free = f => { f.data.models[1].waits = false; };
/** The starter on an assistant's own page. */
const start = async (frame, id) => { await frame.show('assistants', id); await frame.click('starter'); await settle(); };
const toTides = async (frame, text) => { await frame.write(`${text} @`); await frame.click('pick-assistant', { id: 'as-tides' }); };
/** `chat.get` answers with what it had read, once the promise it gives is let go. */
function late(fake) {
  const { call } = fake;
  let go;
  const gate = new Promise(done => { go = done; });
  let isFirst = true;
  fake.call = async (op, args) => { const got = await call(op, args); if (op === 'chat.get' && isFirst) { isFirst = false; await gate; } return got; };
  return go;
}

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

// ---------------------------------------------------------------- a new chat
test('“ask” goes with the first message only: from then on the chat has it, whoever answers and wherever the page was', async t => {
  for (const isAway of [false, true]) {
    const { fake, frame } = await open(t, 'new/as-ledger');
    await choose(frame, { ask: true });
    const held = await begin(fake, frame, 'First');
    if (isAway) await frame.hide();
    fake.screen = !isAway;
    held.release();
    await settle();
    fake.screen = true;
    await endAll(fake);
    if (isAway) await frame.show('chat', '');
    assert.equal(fake.data.chats[0].policy, 'ask');
    await frame.click('toggle-panel');
    assert.ok(pressed(frame, 'ask'));
    await toTides(frame, 'How high?');
    await frame.key('Enter');
    await endAll(fake);
    assert.ok(pressed(frame, 'ask', 'as-tides'));
    await frame.click('answer-again');
    await endAll(fake);
    assert.deepEqual(sent(fake).map(x => x.ask), [true, undefined, undefined]);
    assert.deepEqual([fake.asked('chat.policy'), frame.notices], [[], []]);
  }
});
test('what applies shows as soon as the chat is there, before anything of it is read', async t => {
  const says = 'Tools of Tide planner run without asking, and that can’t be changed here.';
  for (const [first, change, shows] of [['as-ledger', {}, null], ['as-tides', {}, says], ['as-ledger', { unsure: true }, 'Connect doesn’t know whether its tools wait: they may run without asking.']]) {
    const { fake, frame } = await open(t, 'new/as-ledger', { before: f => { fixed('auto')(f); Object.assign(f.data.assistants[0], change); } });
    await choose(frame, { ask: true });
    if (first === 'as-tides') await toTides(frame, '');
    await frame.click('toggle-panel');
    const held = fake.hold('chat.get');
    await send(fake, frame, 'First');
    await endAll(fake);
    if (shows) assert.ok(panel(frame).includes(shows)); else assert.doesNotMatch(panel(frame), /doesn’t know/);
    if (first === 'as-ledger') { assert.ok(pressed(frame, 'ask')); await toTides(frame, 'How high?'); }
    assert.equal(hint(frame), says);
    held.release();
    await settle();
  }
});
test('while the first message is on its way it can’t be chosen what its tools ask: the message has gone without that', async t => {
  const { fake, frame } = await open(t, 'new/as-ledger');
  await frame.click('toggle-panel');
  const held = await begin(fake, frame, 'First');
  assert.ok(['ask', 'smart', 'auto'].every(id => frame.find('policy', { id }).getAttribute('aria-disabled') === 'true'));
  assert.match(panel(frame), /These can be chosen once the chat has begun\./);
  held.release();
  await settle();
  await endAll(fake);
  await frame.click('policy', { id: 'ask' });
  assert.equal(fake.data.chats[0].policy, 'ask');
  assert.ok(pressed(frame, 'ask'));
});
test('an assistant Connect couldn’t find out about in time: “ask” is taken back by pressing it again', async t => {
  const { fake, frame } = await open(t, 'new/as-ledger', { before: f => { f.data.assistants[0].unsure = true; } });
  await frame.click('toggle-panel');
  await frame.click('policy', { id: 'ask' });
  assert.ok(pressed(frame, 'ask'));
  assert.match(panel(frame), /Connect doesn’t know whether its tools wait: they may run without asking\. Press “Ask before every tool” again to take it back\./);
  await frame.click('policy', { id: 'ask' });
  assert.ok(!pressed(frame, 'ask'));
  await send(fake, frame, 'First');
  assert.equal(sent(fake)[0].ask, undefined);
  await endAll(fake);
  // Where another button takes it back, a double click doesn’t.
  await frame.show('chat', 'new/as-tides');
  await frame.click('policy', { id: 'ask', assistant: 'as-tides' });
  await frame.click('policy', { id: 'ask', assistant: 'as-tides' });
  assert.ok(pressed(frame, 'ask', 'as-tides'));
  assert.doesNotMatch(panel(frame), /take it back/);
  await frame.click('policy', { id: 'smart', assistant: 'as-tides' });
  assert.ok(pressed(frame, 'smart', 'as-tides'));
});

// ---------------------------------------------------------------- a chat that exists
test('a setting that isn’t kept is said, and changes nothing here', async t => {
  const { fake, frame } = await open(t);
  await frame.click('toggle-panel');
  fake.fail('chat.policy', 'server', 'CodeMie didn’t save that this chat asks before tools run');
  await frame.click('policy', { id: 'ask' });
  assert.equal(frame.notices.length, 1);
  assert.ok(pressed(frame, 'smart'));
  await send(fake, frame);
  assert.equal(sent(fake)[0].ask, undefined);
  await endAll(fake);
});
test('two settings one after the other: what was read after the first one doesn’t bring it back, nor who else answers here', async t => {
  const { fake, frame } = await open(t);
  await toTides(frame, 'How high?');
  await frame.key('Enter');
  await endAll(fake);
  await frame.click('toggle-panel');
  const go = late(fake);
  await frame.click('policy', { id: 'ask', assistant: 'as-ledger' });
  await frame.click('policy', { id: 'smart', assistant: 'as-ledger' });
  assert.ok(pressed(frame, 'smart', 'as-ledger') && pressed(frame, 'ask', 'as-tides'));
  go();
  await settle();
  assert.ok(pressed(frame, 'smart', 'as-ledger') && pressed(frame, 'ask', 'as-tides'));
});
test('nor does what was read when the panel opened', async t => {
  const { fake, frame } = await open(t);
  const go = late(fake);
  await frame.click('toggle-panel');
  await frame.click('policy', { id: 'ask', assistant: 'as-ledger' });
  go();
  await settle();
  assert.ok(pressed(frame, 'ask', 'as-ledger'));
});
test('nor what was read when the chat was opened again; what is new in the chat comes all the same', async t => {
  const { fake, frame } = await open(t);
  await frame.click('toggle-panel');
  await frame.show('chat', 'ch-2');
  fake.data.chats[0].turns[0].answers[0].text = 'Worse than spring';
  const go = late(fake);
  await frame.show('chat', 'ch-1');
  await frame.click('policy', { id: 'ask' });
  assert.ok(pressed(frame, 'ask'));
  go();
  await settle();
  assert.ok(pressed(frame, 'ask'));
  assert.match(words(frame.html()), /Worse than spring/);
});
test('a chat that was told to ask is deleted under a message before it was read again: the new chat asks', async t => {
  const { fake, frame } = await open(t);
  await frame.click('toggle-panel');
  const reading = fake.hold('chat.get');
  await frame.click('policy', { id: 'ask' });
  assert.ok(pressed(frame, 'ask'), 'it shows at once');
  const held = await begin(fake, frame, 'And winter?');
  await frame.click('head-menu');
  await frame.click('delete-chat');
  fake.fail('chat.send', 'not_found');
  held.release();
  reading.release();
  await settle();
  fake.heal('chat.send');
  await frame.show('chat', 'new/as-ledger');
  box(frame).focus();
  await frame.key('Enter');
  assert.deepEqual(sent(fake).at(-1), { assistant: 'as-ledger', text: 'And winter?', files: [], ask: true });
  await endAll(fake);
});

// ---------------------------------------------------------------- who asks less all the same
const LESS = [
  ['fixed “never”', fixed('auto'), 'Tools of Tide planner run without asking, and that can’t be changed here.'],
  ['fixed “changes”', fixed('smart'), 'Tools of Tide planner ask before changes only, and that can’t be changed here.'],
  ['outside', f => { f.data.assistants[1].type = 'A2A'; }, 'Tide planner runs outside CodeMie: its tools run without asking.'],
  ['its model', f => { free(f); f.data.assistants[1].model = 'Deep model'; }, '“Ask before every tool” can’t be kept with Deep model: its tools run without asking.'],
];
test('an assistant that asks less, in a chat that asks: one line under the box as soon as it is the one who answers, and the same in the panel', async t => {
  for (const [why, before, says] of LESS) {
    // Its own new chat; one that was begun for another assistant; and a chat that asks, for one message.
    const own = await open(t, 'new/as-ledger', { before });
    await choose(own.frame, { ask: true });
    await toTides(own.frame, 'How high?');
    assert.equal(hint(own.frame), says, `${why}: along with the text`);
    assert.deepEqual(own.frame.notices, [], why);
    await own.frame.click('toggle-panel');
    assert.equal(panel(own.frame), `Before a tool runs TP Tide planner ${says}`, why);

    const chat = await open(t, 'ch-1', { before: f => { before(f); f.data.chats[0].policy = 'ask'; } });
    assert.match(hint(chat.frame), /^Return sends/);
    await toTides(chat.frame, 'How high?');
    assert.equal(hint(chat.frame), says, `${why}: for one message`);
    assert.equal(words(chat.frame.html()).split('without asking').length + words(chat.frame.html()).split('don’t ask you').length, why === 'fixed “changes”' ? 2 : 3, 'once');
    await chat.frame.key('Enter');
    await endAll(chat.fake);
    assert.match(hint(chat.frame), /^Return sends/, 'the other one answers again');
    await chat.frame.click('toggle-panel');
    assert.match(panel(chat.frame), new RegExp(`Never ask.* Tide planner ${says}$`));

    // A chat of its own that asks, and one that doesn’t.
    for (const policy of ['ask', 'smart']) {
      const { frame } = await open(t, 'ch-2', { before: f => { before(f); f.data.chats[1].policy = policy; } });
      if (policy === 'ask') assert.equal(hint(frame), says, why); else assert.match(hint(frame), /^Return sends/, why);
      await frame.click('toggle-panel');
      assert.equal(panel(frame), `Before a tool runs TP Tide planner ${says}`, `${why}, ${policy}`);
    }
  }
});
test('the chat and its assistant are changed in CodeMie meanwhile: the line is there after the next answer, and when the chat is opened again', async t => {
  for (const how of ['answered', 'opened']) {
    const { fake, frame } = await open(t, 'ch-2');
    await frame.click('toggle-panel');
    fixed('auto')(fake);
    fake.data.chats[1].policy = 'ask';
    if (how === 'answered') { await send(fake, frame, 'And tomorrow?'); await endAll(fake); } else { await frame.show('chat', 'ch-1'); await frame.show('chat', 'ch-2'); }
    assert.equal(hint(frame), LESS[0][2], how);
  }
});
test('the line stays when the message wasn’t taken: Return sends it once more', async t => {
  const { fake, frame } = await open(t, 'ch-2', { before: f => { fixed('auto')(f); f.data.chats[1].policy = 'ask'; } });
  fake.fail('chat.send', 'offline');
  await frame.write('And tomorrow?');
  await frame.key('Enter');
  assert.match(hint(frame), /^It isn’t known whether CodeMie has your message\. .* Tools of Tide planner run without asking, and that can’t be changed here\.$/);
});
test('the assistant’s own model can’t wait and another one is chosen: nobody knows what applies then, and that is said', async t => {
  const { frame } = await open(t, 'ch-1', { before: f => { f.data.models[0].waits = false; f.data.chats[0].policy = 'ask'; } });
  await frame.click('toggle-panel');
  assert.match(hint(frame), /can’t be kept with Plain model/);
  await choose(frame, { model: 'deep' });
  assert.match(hint(frame), /^Connect doesn’t know whether its tools wait: they may run without asking\.$/);
});
test('an assistant whose rule the page doesn’t know, in a chat that asks: that is said, while it is read and when it can’t be', async t => {
  const says = 'Connect doesn’t know whether its tools wait: they may run without asking.';
  for (const how of ['reading', 'failed']) {
    const { fake, frame } = await open(t, 'ch-1', { before: f => { fixed('auto')(f); f.data.chats[0].policy = 'ask'; } });
    const held = how === 'reading' ? fake.hold('assistants.get') : fake.fail('assistants.get', 'offline');
    await toTides(frame, 'How high?');
    assert.equal(hint(frame), says, how);
    if (how === 'failed') continue;
    held.release();
    await settle();
    assert.equal(hint(frame), LESS[0][2]);
  }
  const { fake, frame } = await open(t);
  fake.fail('assistants.get', 'offline');
  await toTides(frame, 'How high?');
  assert.match(hint(frame), /^Return sends/, 'nothing was to ask');
});
test('an assistant’s name never becomes a tag in these words', async t => {
  const { frame } = await open(t, 'ch-2', { before: f => { fixed('auto')(f); f.data.chats[1].policy = 'ask'; f.data.assistants[1].name = HOSTILE; f.data.chats[1].assistant.name = HOSTILE; } });
  await frame.click('toggle-panel');
  assert.match(hint(frame), /^Tools of <img .* run without asking/);
  assert.equal(frame.doc.querySelectorAll('img').length, 0);
});
test('a policy that is fixed and that nobody knows, in a new chat that asks: the panel says so, and not only the name', async t => {
  const { frame } = await open(t, 'new/as-ledger', { before: f => Object.assign(f.data.assistants[1], { unsure: true, policyLocked: true }) });
  await choose(frame, { ask: true });
  await toTides(frame, 'How high?');
  await frame.click('toggle-panel');
  assert.match(panel(frame), /Tide planner Connect doesn’t know whether its tools wait: they may run without asking\.$/);
});

// ---------------------------------------------------------------- before it is known who answers, or what they ask
/** The model's button under the message box, and what a screen reader says of it. */
const modelButton = frame => { const b = frame.doc.querySelector('.composer [data-kind=model]'); return [words(b.innerHTML).trim(), b.getAttribute('aria-label')]; };
test('a new chat with an assistant used lately, its settings open at once: its details are being read, and nobody is to be chosen', async t => {
  const { fake, frame } = await open(t, 'new');
  const held = fake.hold('assistants.get');
  await frame.click('new-with', { id: 'as-tides' });
  await frame.click('toggle-panel');
  assert.equal(panel(frame), 'Before a tool runs TP Tide planner Loading…');
  assert.equal(frame.doc.querySelector('.config section p').getAttribute('role'), 'status');
  assert.deepEqual(modelButton(frame), ['Loading…', 'Model: Loading…']);
  assert.equal(frame.doc.querySelector('.composer [data-kind=source]').getAttribute('title'), 'Data', 'nor is it known that it has no project');
  held.release();
  await settle();
  assert.match(panel(frame), /^Before a tool runs TP Tide planner Ask before every tool/);
  assert.ok(pressed(frame, 'smart', 'as-tides'));
  assert.deepEqual(modelButton(frame), ['Plain model', 'Model: Plain model']);
});
test('the settings of a chat say “Choose an assistant first.” only when none is chosen, and not while that isn’t known', async t => {
  const none = await open(t, 'new', { before: f => { f.data.chats = []; } });
  await none.frame.click('toggle-panel');
  assert.equal(panel(none.frame), 'Before a tool runs Choose an assistant first.');
  assert.deepEqual(modelButton(none.frame), ['Model', 'Model']);
  // The one used last comes with the list of chats, and the one of a chat with the chat.
  for (const [route, op] of [['new', 'chat.list'], ['ch-1', 'chat.get']]) {
    let held;
    const { frame } = await open(t, route, { before: f => { held = f.hold(op); } });
    await frame.click('toggle-panel');
    assert.match(panel(frame), /^Before a tool runs (LR Ledger reader )?Loading…$/, route);
    if (route === 'new') assert.equal(modelButton(frame)[0], 'Loading…');
    held.release();
    await settle();
    assert.match(panel(frame), /^Before a tool runs LR Ledger reader Ask before every tool/, route);
    assert.equal(modelButton(frame)[0], 'Plain model', route);
  }
});
test('the settings of a chat say why nothing is known of its assistant; “Try again” reads it, and the keyboard goes to the message box', async t => {
  for (const [route, op] of [['new/as-ledger', 'assistants.get'], ['ch-1', 'chat.get']]) {
    const { fake, frame } = await open(t, route, { before: f => f.fail(op, 'offline') });
    await frame.click('toggle-panel');
    assert.match(panel(frame), /^Before a tool runs LR Ledger reader Can’t reach codemie\.example\.com\. Try again$/, route);
    if (op === 'assistants.get') assert.equal(modelButton(frame)[0], 'Model', 'nothing is on its way');
    fake.heal(op);
    const held = fake.hold(op);
    const again = frame.find('who-again');
    again.focus();
    await frame.click('who-again');
    assert.match(panel(frame), /Loading…$/, route);
    if (op === 'assistants.get') assert.equal(modelButton(frame)[0], 'Loading…');
    same(frame.doc.activeElement, box(frame));
    held.release();
    await settle();
    assert.match(panel(frame), /^Before a tool runs LR Ledger reader Ask before every tool/, route);
    assert.equal(modelButton(frame)[0], 'Plain model', route);
  }
});
test('the usual assistant proved deleted: the one that takes its place is read too', async t => {
  let held;
  const { frame } = await open(t, 'new', { settings: { assistant: 'as-gone' }, before: f => { held = f.hold('assistants.get'); } });
  await frame.click('toggle-panel');
  // The list of chats is here already, and says who it is.
  held.release();
  await settle();
  assert.match(panel(frame), /^Before a tool runs LR Ledger reader Ask before every tool/);
});
test('an assistant or a chat that is gone, and a sign-in that has ended: said in the settings of the chat, where another try is no use', async t => {
  const { frame } = await open(t, 'new/as-gone');
  await frame.click('toggle-panel');
  assert.match(panel(frame), /This assistant is gone\.$/);
  const chat = await open(t, 'ch-gone');
  await chat.frame.click('toggle-panel');
  assert.match(panel(chat.frame), /This chat is gone\.$/);
  const out = await open(t, 'ch-1');
  out.fake.data.account.state = 'expired';
  await out.frame.click('new-with', { id: 'as-tides' });
  await settle();
  await out.frame.click('toggle-panel');
  assert.match(panel(out.frame), /Tide planner Sign in to see what its tools ask\.$/);
  assert.equal(modelButton(out.frame)[0], 'Model');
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
