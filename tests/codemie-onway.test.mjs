// A message on its way to CodeMie: it has left its box and stands in the thread, as it will once CodeMie
// has it; and it is back in the box when CodeMie doesn't take it. Whose message it is, is in codemie-sending.
import assert from 'node:assert/strict';
import test from 'node:test';
import { S } from '../plugins/codemie/ui/kit.js';
import { begin, boxOf as box, chips, endAll, hint, last, notice, open, sent, thread, words } from './helpers/chat-page.mjs';
import { answer, turn } from './helpers/fake-codemie.mjs';
import { settle } from './helpers/fake-frame.mjs';
import { same } from './helpers/same.mjs';

/** The questions in the thread; and how the answer of the last turn stands. */
const questions = frame => frame.doc.querySelectorAll('.msgs .bubble').map(b => b.textContent);
const count = (frame, text) => questions(frame).filter(q => q === text).length;
const answers = frame => frame.doc.querySelectorAll('.msgs .msg.bot').map(a => [a.getAttribute('id'), a.getAttribute('aria-busy')]);
const goLabel = frame => frame.doc.querySelector('.go-slot button').getAttribute('aria-label');
/** Lets CodeMie do what is asked at once and give its answer to that only with `release()`. */
function late(fake, op) {
  const { call } = fake;
  let release;
  const gate = new Promise(done => { release = done; });
  fake.call = async (name, args) => { const got = await call(name, args); if (name === op) await gate; return got; };
  return { release() { fake.call = call; release(); } };
}

// ---------------------------------------------------------------- it leaves the box at once
test('Send: the box is empty at once and has the keyboard, and the message stands in the thread with its answer waiting', async t => {
  const { fake, frame } = await open(t);
  const held = await begin(fake, frame, 'And winter?');
  assert.deepEqual([box(frame).value, questions(frame), answers(frame)], ['', ['How did autumn go?', 'And winter?'], [['cm-a-0', null], ['cm-a-1', 'true']]]);
  same(frame.doc.activeElement, box(frame));
  assert.equal(goLabel(frame), 'Stop the answer');
  assert.doesNotMatch(words(frame.html()), /Sending/);
  assert.equal(frame.doc.querySelectorAll('.composer .spin').length, 0);
  held.release();
  await settle();
  assert.equal(count(frame, 'And winter?'), 1);
  await endAll(fake);
});
test('nothing in the thread changes when CodeMie has it', async t => {
  for (const route of ['ch-1', 'new/as-ledger']) {
    const { fake, frame } = await open(t, route);
    await frame.dropFiles([{ file: 'h-1', name: 'plan.pdf', size: 900 }]);
    const held = await begin(fake, frame, 'And winter?');
    const before = thread(frame);
    const head = () => { const el = frame.doc.querySelector('.thread-head'); return [el.querySelector('h1').textContent, el.querySelector('.under-title').textContent, el.querySelectorAll('.head-acts button').map(b => b.dataset.act)]; };
    const bar = head();
    const [question, reply] = ['.msg.user', '.msg.bot'].map(x => frame.doc.querySelectorAll(x).at(-1));
    held.release();
    await settle();
    // A file can be opened once CodeMie has the message.
    assert.equal(thread(frame) === before, true, route);
    assert.deepEqual(head(), bar);
    same(frame.doc.querySelectorAll('.msg.user').at(-1), question);
    same(frame.doc.querySelectorAll('.msg.bot').at(-1), reply);
    await endAll(fake);
  }
});
test('a new chat is a thread at once, with its assistant on top; the list gets it with its id', async t => {
  const { fake, frame } = await open(t, 'new/as-tides');
  const held = await begin(fake, frame, 'When is high tide?');
  assert.deepEqual([questions(frame), answers(frame)], [['When is high tide?'], [['cm-a-0', 'true']]]);
  assert.match(words(thread(frame)), /When is high tide\?.*Tide planner/);
  assert.equal(frame.doc.querySelectorAll('.welcome').length, 0);
  assert.equal(frame.doc.querySelector('h1').textContent, 'When is high tide?');
  assert.ok(frame.doc.querySelectorAll('.head-acts button').filter(b => b.dataset.act !== 'toggle-panel').every(b => b.getAttribute('aria-disabled') === 'true'));
  const inList = () => frame.doc.querySelectorAll('.rail [data-act=chat]').map(b => b.textContent);
  assert.ok(!inList().includes('When is high tide?'));
  held.release();
  await settle();
  assert.equal(frame.went.at(-1), 'chat/ch-new-1');
  assert.ok(inList().includes('When is high tide?'));
  await endAll(fake);
});
test('a new chat gets its address: an open menu stays with what was typed in it, and the keyboard stays where it was', async t => {
  for (const at of ['menu', 'thread', 'title', 'box']) {
    const { fake, frame } = await open(t, 'new/as-tides');
    const held = await begin(fake, frame, 'When is high tide?');
    if (at === 'menu') { await frame.click('open-picker', { kind: 'skill' }); await frame.type('find-pick', 'no'); }
    if (at === 'thread') frame.doc.querySelector('.msgs').focus();
    if (at === 'title') frame.doc.querySelector('.under-title button').focus();
    const [had, menu] = [frame.doc.activeElement, frame.menu()];
    held.release();
    await settle();
    assert.equal(frame.went.at(-1), 'chat/ch-new-1');
    same(frame.doc.activeElement, had, at);
    assert.equal(frame.menu(), menu, at);
    if (at === 'menu') {
      assert.notEqual(menu, '');
      // What is picked goes with the next message of this chat.
      const { id } = frame.doc.querySelector('.pop [data-act=pick-skill]').dataset;
      await frame.click('pick-skill', { id });
      await endAll(fake);
      await frame.write('And low?');
      await frame.key('Enter');
      assert.deepEqual([sent(fake).at(-1).chat, sent(fake).at(-1).skills], ['ch-new-1', [id]]);
    }
    // Another chat is another place, as ever.
    await frame.click('open-picker', { kind: 'skill' });
    await frame.show('chat', 'ch-1');
    assert.equal(frame.menu(), '');
    same(frame.doc.activeElement, box(frame), at);
    await endAll(fake);
  }
});
test('its files stand in the turn at once, also notes that are still uploaded', async t => {
  const { fake, frame } = await open(t, 'new');
  await frame.slots['call.menu'][0].run({ call: { name: 'm-1', title: 'Planning', notes: true } });
  await settle();
  await frame.dropFiles([{ file: 'h-1', name: 'plan.pdf', size: 900 }]);
  await frame.write('What did we decide?');
  const held = fake.hold('files.paste');
  await frame.key('Enter');
  const inTurn = () => frame.doc.querySelectorAll('.msg.user .file').map(f => [f.textContent.trim(), f.dataset.act ?? null]);
  assert.deepEqual([chips(frame), inTurn().map(f => f[0].slice(0, 3)).sort()], [[], ['Pla', 'h-1']]);
  assert.deepEqual(inTurn().filter(f => f[0].startsWith('Plan')).map(f => f[1]), [null], 'nothing to open yet');
  assert.equal(sent(fake).length, 0);
  held.release();
  await settle();
  assert.deepEqual([sent(fake)[0].files.length, inTurn().map(f => f[1])], [2, ['file', 'file']]);
  await endAll(fake);
});
test('a starter: the same, and what stands in the box stays there', async t => {
  const { fake, frame } = await open(t, 'new/as-ledger');
  await frame.write('Half a thought');
  const held = fake.hold('chat.send');
  await frame.click('say');
  assert.deepEqual([box(frame).value, questions(frame)], ['Half a thought', ['What changed this week?']]);
  held.release();
  await settle();
  assert.deepEqual([box(frame).value, count(frame, 'What changed this week?')], ['Half a thought', 1]);
  await endAll(fake);
});

test('the thread goes to the message; a reader who goes up meanwhile stays there when CodeMie has it, and finds the way back', async t => {
  for (const route of ['ch-1', 'new/as-ledger']) {
    const { fake, frame } = await open(t, route);
    const el = frame.doc.querySelector('.msgs');
    const scroll = top => { el.scrollTop = top; frame.doc.fire('scroll', el); };
    Object.assign(el, { scrollHeight: 1000, clientHeight: 400 });
    scroll(600);
    scroll(100);
    const held = await begin(fake, frame, 'And winter?');
    assert.equal(el.scrollTop, 1000, route);
    scroll(600);
    scroll(200);
    await settle();
    assert.equal(frame.doc.querySelectorAll('[data-act=newest]').length, 1);
    held.release();
    await settle();
    assert.equal(el.scrollTop, 200, route);
    await endAll(fake);
  }
});

test('that the chat couldn’t be read again isn’t said under a message that is on its way', async t => {
  const { fake, frame } = await open(t);
  const warnings = () => frame.doc.querySelectorAll('.msgs [data-act=read-again]').length;
  await frame.show('chat', 'ch-2');
  fake.fail('chat.get', 'server');
  await frame.show('chat', 'ch-1');
  assert.equal(warnings(), 1);
  const held = await begin(fake, frame, 'And winter?');
  assert.equal(warnings(), 0);
  held.release();
  await settle();
  assert.equal(warnings(), 0);
  await endAll(fake);
});
test('after a turn that only this page has, a message is one more turn of CodeMie’s', async t => {
  const { fake, frame } = await open(t);
  const failed = async text => {
    const held = await begin(fake, frame, text);
    held.release();
    await settle();
    fake.forgets = 'turn';
    fake.end(await last(fake), 'error', { code: 'server', message: 'The model failed.' });
    await settle();
    await frame.show('chat', 'ch-2');
    await frame.show('chat', 'ch-1');
    fake.forgets = false;
  };
  await failed('And winter?');
  assert.deepEqual(S.chat.one.turns.map(x => x.index), [0, 0.5]);
  // The same words once more: the turn that is here isn't this message's.
  const held = await begin(fake, frame, 'And winter?');
  assert.deepEqual([count(frame, 'And winter?'), goLabel(frame)], [2, 'Stop the answer']);
  fake.fail('chat.send', 'limit');
  held.release();
  await settle();
  fake.heal('chat.send');
  await frame.write('');
  // The answer comes with a reading of the chat, before the reply to the message.
  const reply = late(fake, 'chat.send');
  await frame.write('And spring?');
  await frame.key('Enter');
  await frame.show('chat', 'ch-2');
  await frame.show('chat', 'ch-1');
  assert.deepEqual([S.chat.one.turns.map(x => x.index), questions(frame)], [[0, 0.5, 1], ['How did autumn go?', 'And winter?', 'And spring?']]);
  reply.release();
  await settle();
  assert.deepEqual([S.chat.one.turns.map(x => x.index), count(frame, 'And spring?')], [[0, 0.5, 1], 1]);
  await endAll(fake);
  // The same without a reading in between: its number is CodeMie's.
  await failed('And summer?');
  const dawn = await begin(fake, frame, 'And dawn?');
  assert.deepEqual(answers(frame).at(-1), ['cm-a-2', 'true']);
  dawn.release();
  await settle();
  assert.deepEqual(answers(frame).at(-1), ['cm-a-2', 'true']);
  await endAll(fake);
  await frame.click('answer-again');
  assert.deepEqual([S.chat.one.turns.map(x => x.index), sent(fake).at(-1).turn], [[0, 0.5, 1, 1.5, 2], 2]);
  await endAll(fake);
});

// ---------------------------------------------------------------- the next message, and the keys
test('a key right after Return is the next message’s, before anything was drawn', async t => {
  const { fake, frame } = await open(t);
  await frame.write('First');
  const held = fake.hold('chat.send');
  frame.doc.fire('keydown', box(frame), { key: 'Enter' });
  assert.equal(box(frame).value, '');
  await frame.write('S');
  held.release();
  await settle();
  assert.deepEqual([sent(fake).map(m => m.text), box(frame).value], [['First'], 'S']);
  await endAll(fake);
});
test('the next message is typed meanwhile: it stays in the box, whatever becomes of the first', async t => {
  for (const isTaken of [true, false]) {
    const { fake, frame } = await open(t);
    const held = await begin(fake, frame, 'First');
    await frame.write('Second');
    await frame.key('Enter');
    assert.deepEqual([sent(fake).map(m => m.text), box(frame).value], [['First'], 'Second']);
    assert.match(hint(frame), /^Ledger reader is still answering\. Your message stays here/);
    if (!isTaken) fake.fail('chat.send', 'offline');
    held.release();
    await settle();
    assert.deepEqual([box(frame).value, questions(frame)], isTaken ? ['Second', ['How did autumn go?', 'First']] : ['First\n\nSecond', ['How did autumn go?']]);
    fake.heal('chat.send');
    await endAll(fake);
  }
});
test('a second click, a second Return and Return held down send nothing twice, and say nothing', async t => {
  const { fake, frame } = await open(t);
  const held = await begin(fake, frame, 'First');
  const before = hint(frame);
  await frame.key('Enter');
  await frame.key('Enter', { repeat: true });
  frame.doc.fire('click', frame.doc.querySelector('.go-slot button'), { detail: 2 });
  await settle();
  assert.deepEqual([sent(fake).length, hint(frame), goLabel(frame)], [1, before, 'Stop the answer']);
  held.release();
  await settle();
  assert.equal(fake.asked('chat.stop').length, 0);
  await endAll(fake);
});
test('Stop while it is on its way: the answer is stopped as soon as it begins', async t => {
  const { fake, frame } = await open(t);
  const held = await begin(fake, frame, 'First');
  await frame.click('stop');
  assert.deepEqual([goLabel(frame), fake.asked('chat.stop').length], ['Stopping…', 0]);
  held.release();
  await settle();
  assert.deepEqual(fake.asked('chat.stop'), [{ chat: 'ch-1' }]);
  await endAll(fake);
});

// ---------------------------------------------------------------- a reading of the chat in the middle
test('a reading that has the message already doesn’t double it, before CodeMie’s reply and after', async t => {
  const { fake, frame } = await open(t);
  const reply = late(fake, 'chat.send');
  await frame.write('And winter?');
  await frame.key('Enter');
  await frame.show('chat', 'ch-2');
  await frame.show('chat', 'ch-1');
  assert.equal(fake.asked('chat.get').filter(a => a.chat === 'ch-1').length, 2);
  assert.deepEqual([count(frame, 'And winter?'), answers(frame).at(-1)], [1, ['cm-a-1', 'true']]);
  reply.release();
  await settle();
  assert.deepEqual([count(frame, 'And winter?'), answers(frame).length], [1, 2]);
  const stream = await last(fake);
  fake.write(stream, 'Cold.');
  await settle();
  assert.match(words(thread(frame)), /And winter\?.*Cold\./);
  await endAll(fake);
});
test('CodeMie keeps the message in other words: while it is answered that is still this one', async t => {
  const { fake, frame } = await open(t);
  const reply = late(fake, 'chat.send');
  await frame.write('And winter?');
  await frame.key('Enter');
  fake.data.chats[0].turns.at(-1).user.text = 'And winter? (1 file)';
  await frame.show('chat', 'ch-2');
  await frame.show('chat', 'ch-1');
  assert.deepEqual(questions(frame), ['How did autumn go?', 'And winter? (1 file)']);
  reply.release();
  await settle();
  assert.deepEqual(questions(frame), ['How did autumn go?', 'And winter? (1 file)']);
  await endAll(fake);
});
test('a reading from before the message doesn’t take it away', async t => {
  const { fake, frame } = await open(t);
  await frame.show('chat', 'ch-2');
  const reading = late(fake, 'chat.get');
  await frame.show('chat', 'ch-1');
  const held = fake.hold('chat.send');
  await frame.write('And winter?');
  await frame.key('Enter');
  reading.release();
  await settle();
  assert.deepEqual(questions(frame), ['How did autumn go?', 'And winter?']);
  held.release();
  await settle();
  assert.deepEqual(questions(frame), ['How did autumn go?', 'And winter?']);
  await endAll(fake);
});
test('a question asked elsewhere comes in with a reading: both stand in the thread', async t => {
  const { fake, frame } = await open(t);
  await frame.show('chat', 'ch-2');
  fake.data.chats[0].turns.push(turn(1, 'And spring?', [answer('Mild.')]));
  const reading = fake.hold('chat.get');
  await frame.show('chat', 'ch-1');
  const held = fake.hold('chat.send');
  await frame.write('And winter?');
  await frame.key('Enter');
  reading.release();
  await settle();
  const all = ['How did autumn go?', 'And spring?', 'And winter?'];
  assert.deepEqual(questions(frame), all);
  held.release();
  await settle();
  assert.deepEqual(questions(frame), all);
  fake.write(await last(fake), 'Cold.');
  await settle();
  assert.match(words(thread(frame)), /And winter\?.*Cold\./, 'its answer is followed');
  await endAll(fake);
  assert.deepEqual(questions(frame), all);
});

// ---------------------------------------------------------------- CodeMie doesn't take it
test('not taken: the turn goes, and words, files and who should answer are back in the box', async t => {
  for (const [code, says] of [['offline', /^It isn’t known whether .* Can’t reach/], ['cancelled', /^Return sends/], ['expired', /Sign in to send/], ['limit', /^Not sent\./]]) {
    const { fake, frame } = await open(t);
    await frame.dropFiles([{ file: 'h-1', name: 'plan.pdf', size: 900 }]);
    await frame.write('@');
    await frame.click('pick-assistant', { id: 'as-tides' });
    const held = await begin(fake, frame, 'And winter?');
    assert.match(words(thread(frame)), /And winter\?.*Tide planner/);
    assert.doesNotMatch(words(frame.html()), /answers this message/);
    fake.fail('chat.send', code);
    held.release();
    await settle();
    assert.deepEqual([box(frame).value, chips(frame).length, questions(frame)], ['And winter?', 1, ['How did autumn go?']], code);
    assert.match(words(frame.html()), /Tide planner answers this message/);
    assert.match(hint(frame), says);
    assert.equal(goLabel(frame), 'Send');
  }
});
test('the first message of a new chat isn’t taken: its assistant’s page is back, with the words in the box', async t => {
  const { fake, frame } = await open(t, 'new/as-ledger');
  const held = await begin(fake, frame, 'First');
  fake.fail('chat.send', 'offline');
  held.release();
  await settle();
  assert.deepEqual([box(frame).value, questions(frame), frame.doc.querySelectorAll('.welcome').length, frame.doc.querySelector('h1').textContent], ['First', [], 1, 'New chat']);
});
test('it isn’t taken after its chat was left: the words are in that chat’s box, before what was typed there', async t => {
  const { fake, frame } = await open(t);
  const held = await begin(fake, frame, 'First');
  await frame.write('Second');
  await frame.show('chat', 'ch-2');
  assert.deepEqual([box(frame).value, count(frame, 'First')], ['', 0]);
  fake.fail('chat.send', 'offline');
  held.release();
  await settle();
  assert.match(notice(frame), /^It isn’t known whether CodeMie has your message to Ledger reader\. Can’t reach .* It is back in the message box of its chat\./);
  await frame.show('chat', 'ch-1');
  assert.deepEqual([box(frame).value, questions(frame)], ['First\n\nSecond', ['How did autumn go?']]);
});
test('signed out while it is on its way: the page stays, and the words come back', async t => {
  const { fake, frame } = await open(t, 'new/as-ledger', { before: f => { f.data.chats.length = 0; } });
  const held = await begin(fake, frame, 'First');
  fake.data.account.state = 'expired';
  await frame.show('assistants');
  await frame.show('chat', '');
  assert.deepEqual(questions(frame), ['First']);
  held.release();
  await settle();
  assert.equal(box(frame).value, 'First');
  assert.match(words(frame.html()), /What you typed is kept/);
});

// ---------------------------------------------------------------- the last message changed, and another answer
test('a changed question takes the old one’s place at once; the answer it had is another variant', async t => {
  const { fake, frame } = await open(t);
  await frame.write('Half a thought');
  await frame.click('edit-question');
  await frame.write('How did winter go?');
  const held = fake.hold('chat.send');
  await frame.key('Enter');
  assert.deepEqual([box(frame).value, questions(frame), answers(frame)], ['Half a thought', ['How did winter go?'], [['cm-a-0', 'true']]]);
  assert.doesNotMatch(words(frame.html()), /changing your last message/);
  assert.match(words(thread(frame)), /2\/2/);
  await frame.click('variant', { to: 0 });
  assert.match(words(thread(frame)), /How did autumn go\?.*Better than summer/);
  await frame.click('variant', { to: 1 });
  const before = thread(frame);
  held.release();
  await settle();
  assert.equal(thread(frame) === before, true);
  await endAll(fake);
});
test('a changed question that isn’t taken: it is in the box, over the thought that stood there with what was typed since', async t => {
  const { fake, frame } = await open(t);
  await frame.write('Half a thought');
  await frame.click('edit-question');
  await frame.write('How did winter go?');
  const held = fake.hold('chat.send');
  await frame.key('Enter');
  await frame.write('Half a thought and more');
  fake.fail('chat.send', 'offline');
  held.release();
  await settle();
  assert.deepEqual([box(frame).value, questions(frame)], ['How did winter go?', ['How did autumn go?']]);
  assert.match(words(thread(frame)), /Better than summer/);
  assert.match(words(frame.html()), /changing your last message/);
  await frame.key('Escape');
  assert.equal(box(frame).value, 'Half a thought and more');
});
test('“Answer again”: the new answer waits at once; not taken, the old one is back', async t => {
  const { fake, frame } = await open(t);
  const held = fake.hold('chat.send');
  await frame.click('answer-again');
  assert.deepEqual([questions(frame), answers(frame)], [['How did autumn go?'], [['cm-a-0', 'true']]]);
  assert.match(words(thread(frame)), /2\/2/);
  fake.fail('chat.send', 'limit', 'The budget is used up.');
  held.release();
  await settle();
  assert.deepEqual(answers(frame), [['cm-a-0', null]]);
  assert.match(words(thread(frame)), /Better than summer/);
  assert.equal(notice(frame), 'The budget is used up.');
});
test('a question that only this page has is asked again, and its chat is read meanwhile: it is there once', async t => {
  const { fake, frame } = await open(t);
  await frame.write('And winter?');
  await frame.key('Enter');
  const stream = await last(fake);
  // CodeMie keeps nothing of an answer that failed at once.
  fake.end(stream, 'error', { code: 'limit', message: 'Not now.' });
  fake.data.chats[0].turns.length = 1;
  await settle();
  await frame.show('chat', 'ch-2');
  await frame.show('chat', 'ch-1');
  assert.equal(count(frame, 'And winter?'), 1);
  const held = fake.hold('chat.send');
  await frame.click('answer-again');
  assert.equal(count(frame, 'And winter?'), 1);
  await frame.show('chat', 'ch-2');
  await frame.show('chat', 'ch-1');
  assert.equal(count(frame, 'And winter?'), 1);
  held.release();
  await settle();
  assert.deepEqual([count(frame, 'And winter?'), S.chat.one.turns.length], [1, 2]);
  await endAll(fake);
});
