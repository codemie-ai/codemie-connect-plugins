// A message that failed on its way in a manner that leaves open whether CodeMie has it: the page says so,
// looks for it, and doesn't have it sent twice; and nothing the user typed is lost.
import assert from 'node:assert/strict';
import test from 'node:test';
import { S } from '../plugins/codemie/ui/kit.js';
import { refreshChats } from '../plugins/codemie/ui/chats.js';
import { boxOf, chips, endAll, hint, listed, notice, open, sent, thread, words } from './helpers/chat-page.mjs';
import { answer, turn } from './helpers/fake-codemie.mjs';
import { settle } from './helpers/fake-frame.mjs';

const OPEN = ['slow', 'offline', 'server', 'unknown'];
const questions = frame => frame.doc.querySelectorAll('.msgs .bubble').map(b => b.textContent);
const asked = (fake, id) => fake.data.chats.find(c => c.id === id).turns.map(x => x.user.text);
const goLabel = frame => frame.doc.querySelector('.go-slot button').getAttribute('aria-label');
/** CodeMie takes the next message, or those that `are` lost, and the page hears that it failed. */
function lose(fake, code = 'slow', are = null) {
  const { call } = fake;
  fake.call = async (op, args) => {
    const got = await call(op, args);
    if (op !== 'chat.send' || (are && !are.includes(args.text))) return got;
    if (!are) fake.call = call;
    throw Object.assign(new Error('the service says so'), { code });
  };
}
const press = async frame => { boxOf(frame).focus(); await frame.key('Enter'); };

test('in a chat: the chat is read again, the message is there, and its copy has left the box', async t => {
  for (const code of OPEN) {
    const { fake, frame } = await open(t);
    lose(fake, code);
    await frame.dropFiles([{ file: 'h-1', name: 'plan.pdf', size: 900 }]);
    await frame.write('Order ten boats');
    await press(frame);
    assert.deepEqual([boxOf(frame).value, chips(frame), questions(frame)], ['', [], ['How did autumn go?', 'Order ten boats']], code);
    assert.equal(goLabel(frame), 'Stop the answer');
    assert.match(hint(frame), /^Return sends/);
    await press(frame);
    assert.deepEqual([asked(fake, 'ch-1'), frame.notices], [['How did autumn go?', 'Order ten boats'], []]);
    // Its answer is followed.
    fake.write((await fake.call('chat.running')).at(-1).stream, 'Ten it is.');
    await settle();
    assert.match(words(thread(frame)), /Ten it is\./);
    await endAll(fake);
  }
});
test('it isn’t there: the words say that it isn’t known, and the user can send it again', async t => {
  for (const code of OPEN) {
    for (const route of ['ch-1', 'new/as-ledger']) {
      const { fake, frame } = await open(t, route);
      fake.fail('chat.send', code);
      await frame.write('Order ten boats');
      await press(frame);
      assert.equal(boxOf(frame).value, 'Order ten boats');
      assert.match(hint(frame), route === 'ch-1' ? /^It isn’t known whether CodeMie has your message\. .*This chat doesn’t show it, so it is still here\./
        : /^It isn’t known whether CodeMie has your message\. .*Your chats don’t show it, so it is still here\./, code);
      fake.heal('chat.send');
      await press(frame);
      assert.deepEqual([sent(fake).length, boxOf(frame).value, questions(frame).at(-1)], [2, '', 'Order ten boats']);
      assert.match(hint(frame), /^Return sends/);
      await endAll(fake);
    }
  }
});
test('any other failure means that CodeMie doesn’t have it, and one before the message went too', async t => {
  for (const code of ['busy', 'limit', 'bad', 'permission', 'unavailable', 'not_found']) {
    const { fake, frame } = await open(t);
    fake.fail('chat.send', code);
    await frame.write('Order ten boats');
    await press(frame);
    assert.match(hint(frame), /^Not sent\./, code);
  }
  const { fake, frame } = await open(t);
  const reads = fake.asked('chat.get').length;
  await frame.slots['call.menu'][0].run({ call: { name: 'm-1', title: 'Planning', notes: true } });
  await settle();
  fake.fail('files.paste', 'offline');
  await frame.write('What did we decide?');
  await press(frame);
  assert.match(hint(frame), /^Not sent\. Can’t reach/);
  assert.deepEqual([sent(fake).length, fake.asked('chat.get').length], [0, reads]);
});
test('while it is looked for, Return doesn’t send the same once more, and changed words go when they may', async t => {
  for (const route of ['ch-1', 'new/as-ledger']) {
    const { fake, frame } = await open(t, route);
    fake.fail('chat.send', 'slow');
    await frame.write('Order ten boats');
    const held = fake.hold(route === 'ch-1' ? 'chat.get' : 'chat.list');
    await press(frame);
    fake.heal('chat.send');
    assert.match(hint(frame), /^It isn’t known whether CodeMie has your message\. .*Looking for it…/);
    assert.equal(frame.doc.querySelector('.go-slot button').getAttribute('aria-disabled'), 'true');
    await press(frame);
    assert.deepEqual([sent(fake).length, boxOf(frame).value], [1, 'Order ten boats']);
    assert.match(hint(frame), /Looking for it…/);
    // Another message isn't kept from going.
    await frame.write('Order ten red boats');
    await press(frame);
    assert.deepEqual(sent(fake).map(a => a.text), ['Order ten boats', 'Order ten red boats']);
    held.release();
    await settle();
    assert.deepEqual([boxOf(frame).value, questions(frame).at(-1)], ['', 'Order ten red boats']);
    await endAll(fake);
  }
});
test('it couldn’t be looked for: that is said, and a later reading that has it takes the copy away', async t => {
  const { fake, frame } = await open(t);
  lose(fake, 'offline');
  fake.fail('chat.get', 'offline');
  await frame.write('Order ten boats');
  await press(frame);
  assert.equal(boxOf(frame).value, 'Order ten boats');
  assert.match(hint(frame), /^It isn’t known whether CodeMie has your message\. .*It is still here: look into the chat before you send it again\./);
  fake.heal('chat.get');
  await frame.show('chat', 'ch-2');
  await frame.show('chat', 'ch-1');
  assert.deepEqual([boxOf(frame).value, questions(frame)], ['', ['How did autumn go?', 'Order ten boats']]);
  assert.match(hint(frame), /^Return sends/);
  await endAll(fake);
});
test('the copy was changed before it was found: it stays as it is, and goes when the answer is there', async t => {
  const { fake, frame } = await open(t);
  lose(fake);
  await frame.write('Order ten boats');
  const held = fake.hold('chat.get');
  await press(frame);
  await frame.write('Order ten boats, red ones');
  held.release();
  await settle();
  assert.deepEqual([boxOf(frame).value, questions(frame).at(-1)], ['Order ten boats, red ones', 'Order ten boats']);
  await endAll(fake);
  await press(frame);
  assert.equal(questions(frame).at(-1), 'Order ten boats, red ones');
  await endAll(fake);
});
test('changed and changed back is the same copy; a file taken out makes it another', async t => {
  const { fake, frame } = await open(t);
  for (const isOut of [false, true]) {
    lose(fake);
    await frame.dropFiles([{ file: 'h-1', name: 'plan.pdf', size: 900 }]);
    await frame.write('Order ten boats');
    const held = fake.hold('chat.get');
    await press(frame);
    if (isOut) await frame.click('drop-file'); else { await frame.write('Order'); await frame.write('Order ten boats'); }
    held.release();
    await settle();
    assert.deepEqual([boxOf(frame).value, chips(frame).length], [isOut ? 'Order ten boats' : '', 0]);
    await endAll(fake);
  }
});
test('what was typed while it was on its way stays, whether it is found or not', async t => {
  for (const isThere of [true, false]) {
    const { fake, frame } = await open(t);
    if (isThere) lose(fake); else fake.fail('chat.send', 'slow');
    const held = fake.hold('chat.send');
    await frame.write('Order ten boats');
    await press(frame);
    await frame.write('And two oars');
    held.release();
    await settle();
    assert.equal(boxOf(frame).value, isThere ? 'And two oars' : 'Order ten boats\n\nAnd two oars');
    fake.heal('chat.send');
    await endAll(fake);
  }
});
test('a changed question: what stood in the box before is back once CodeMie shows the new one', async t => {
  const { fake, frame } = await open(t);
  await frame.write('Half a thought');
  await frame.click('edit-question');
  await frame.write('How did winter go?');
  lose(fake);
  await press(frame);
  assert.deepEqual([boxOf(frame).value, questions(frame)], ['Half a thought', ['How did winter go?']]);
  assert.doesNotMatch(words(frame.html()), /changing your last message/);
  await endAll(fake);
  // Not there: it is being changed as before.
  await frame.click('edit-question');
  await frame.write('How did spring go?');
  fake.fail('chat.send', 'server');
  await press(frame);
  assert.deepEqual([boxOf(frame).value, questions(frame)], ['How did spring go?', ['How did winter go?']]);
  assert.match(words(frame.html()), /changing your last message/);
  await frame.key('Escape');
  assert.equal(boxOf(frame).value, 'Half a thought');
});
test('“Answer again”: the chat is read again, and the notice doesn’t say more than is known', async t => {
  for (const isThere of [true, false]) {
    const { fake, frame } = await open(t);
    if (isThere) lose(fake); else fake.fail('chat.send', 'slow');
    const held = fake.hold('chat.send');
    await frame.click('answer-again');
    await frame.show('chat', 'ch-2');
    held.release();
    await settle();
    assert.match(notice(frame), /^It isn’t known whether “Autumn figures” gets another answer\. CodeMie takes too long/);
    await frame.show('chat', 'ch-1');
    assert.equal(goLabel(frame), isThere ? 'Stop the answer' : 'Send');
    await endAll(fake);
  }
});
test('the first message of a new chat: the list is read again, and the page goes to the chat it became', async t => {
  for (const code of OPEN) {
    const { fake, frame } = await open(t, 'new/as-ledger');
    lose(fake, code);
    await frame.write('Order ten boats');
    await press(frame);
    const made = fake.data.chats.filter(c => /boats/.test(c.name));
    assert.equal(made.length, 1);
    assert.deepEqual([S.chat.at.id, boxOf(frame).value, questions(frame), goLabel(frame)], [made[0].id, '', ['Order ten boats'], 'Stop the answer'], code);
    assert.doesNotMatch(words(listed(frame)), /Not sent/);
    await press(frame);
    assert.equal(fake.data.chats.filter(c => /boats/.test(c.name)).length, 1);
    fake.write((await fake.call('chat.running')).at(-1).stream, 'Ten it is.');
    await settle();
    assert.match(words(thread(frame)), /Ten it is\./);
    await endAll(fake);
    // A new chat with the same assistant is empty.
    await frame.show('chat', 'new/as-ledger');
    assert.equal(boxOf(frame).value, '');
  }
});
test('a new chat whose first message was changed meanwhile: the page and the words stay, and it says where the message is', async t => {
  const { fake, frame } = await open(t, 'new/as-ledger');
  lose(fake);
  await frame.write('Order ten boats');
  const held = fake.hold('chat.list');
  await press(frame);
  await frame.write('Order ten red boats');
  held.release();
  await settle();
  assert.deepEqual([S.chat.at.id, boxOf(frame).value], [null, 'Order ten red boats']);
  assert.match(notice(frame), /^CodeMie has your message to Ledger reader: it is in the chat “Order ten boats”\. What you changed is still in the new chat\./);
  await endAll(fake);
  await press(frame);
  assert.equal(sent(fake).at(-1).text, 'Order ten red boats');
  await endAll(fake);
});
test('a new chat that was left meanwhile: its message is found, and the user stays where they are', async t => {
  const { fake, frame } = await open(t, 'new/as-ledger');
  lose(fake);
  const held = fake.hold('chat.send');
  await frame.write('Order ten boats');
  await press(frame);
  await frame.show('chat', 'ch-2');
  held.release();
  await settle();
  const { id } = fake.data.chats.find(c => /boats/.test(c.name));
  assert.equal(S.chat.at.id, 'ch-2');
  assert.match(frame.notices[0], /^It isn’t known whether CodeMie has your message to Ledger reader\. CodeMie takes too long.* It is back in the new chat with Ledger reader, under “Not sent” in your chats\./);
  assert.doesNotMatch(words(listed(frame)), /Not sent/);
  await frame.show('chat', id);
  assert.deepEqual([boxOf(frame).value, questions(frame)], ['', ['Order ten boats']]);
  await endAll(fake);
});
test('only a new chat with this assistant and these words is the one: no other takes the copy away', async t => {
  const { fake, frame } = await open(t, 'new/as-ledger');
  const [ledger, tides] = fake.data.chats;
  const one = (id, chat, text, more = {}) => ({ ...chat, id, name: id, updated: '2026-12-22T09:00:00Z', folder: null, pinned: false, turns: [turn(0, text, [answer('Yes.')])], ...more });
  fake.fail('chat.send', 'slow');
  await frame.write('Order ten boats');
  const held = fake.hold('chat.send');
  await press(frame);
  fake.data.chats.unshift(one('ch-other', ledger, 'Order two boats'), one('ch-tides', tides, 'Order ten boats'),
    one('ch-long', ledger, 'Order ten boats', { turns: [turn(0, 'Order ten boats', [answer('Yes.')]), turn(1, 'Thanks', [answer('Welcome.')])] }));
  held.release();
  await settle();
  assert.deepEqual([S.chat.at.id, boxOf(frame).value], [null, 'Order ten boats']);
  // One that was there before isn't it either.
  ledger.turns = [turn(0, 'Order ten boats', [answer('Yes.')])];
  await refreshChats();
  await settle();
  assert.deepEqual([S.chat.at.id, boxOf(frame).value], [null, 'Order ten boats']);
  // It comes with a later reading of the list.
  fake.data.chats.unshift(one('ch-late', ledger, 'Order ten boats', { updated: '2026-12-22T10:00:00Z' }));
  await refreshChats();
  await settle();
  assert.deepEqual([S.chat.at.id, boxOf(frame).value, questions(frame)], ['ch-late', '', ['Order ten boats']]);
});
test('in a chat too: a turn with other words that came from elsewhere doesn’t take the copy away', async t => {
  const { fake, frame } = await open(t);
  fake.fail('chat.send', 'slow');
  const held = fake.hold('chat.send');
  await frame.write('Order ten boats');
  await press(frame);
  fake.data.chats[0].turns.push(turn(1, 'Order two oars', [answer('Done.')]));
  held.release();
  await settle();
  assert.deepEqual([boxOf(frame).value, questions(frame).at(-1)], ['Order ten boats', 'Order two oars']);
});
test('a chat that the list names no assistant for is looked into, and is the one only with the same assistant', async t => {
  for (const isOurs of [false, true]) {
    const { fake, frame } = await open(t, 'new/as-ledger');
    const chat = { ...fake.data.chats[isOurs ? 0 : 1], id: 'ch-late', name: 'Boats', updated: '2026-12-22T09:00:00Z', folder: null, pinned: false, turns: [turn(0, 'Order ten boats', [answer('Yes.')])] };
    const { call } = fake;
    fake.call = async (op, args) => { const got = await call(op, args); if (op === 'chat.list') for (const c of got.items) if (c.id === 'ch-late') c.assistant = null; return got; };
    fake.fail('chat.send', 'slow');
    const held = fake.hold('chat.send');
    await frame.write('Order ten boats');
    await press(frame);
    fake.data.chats.unshift(chat);
    held.release();
    await settle();
    assert.deepEqual([S.chat.at.id, boxOf(frame).value], isOurs ? ['ch-late', ''] : [null, 'Order ten boats']);
  }
});
test('two unsent messages to one assistant in one box: the one that CodeMie has goes, the other stays in the new chat', async t => {
  // The one in doubt comes in front of what was typed since; or another one that was refused comes in front of it.
  for (const isFirst of [true, false]) {
    const { fake, frame } = await open(t, 'new/as-ledger');
    lose(fake, 'slow', ['Order ten boats']);
    const held = [fake.hold('chat.send'), fake.hold('chat.send')];
    await frame.write(isFirst ? 'Order ten boats' : 'Paint the shed');
    await press(frame);
    await frame.click('new-with', { id: 'as-ledger' });
    await frame.write(isFirst ? 'Paint the shed' : 'Order ten boats');
    const list = fake.hold('chat.list');
    if (isFirst) held[0].release(); else {
      await press(frame);
      held[1].release();
      await settle();
      fake.fail('chat.send', 'cancelled');
      held[0].release();
      await settle();
      fake.heal('chat.send');
    }
    await settle();
    assert.equal(boxOf(frame).value, isFirst ? 'Order ten boats\n\nPaint the shed' : 'Paint the shed\n\nOrder ten boats');
    list.release();
    await settle();
    assert.deepEqual([S.chat.at.id, boxOf(frame).value], [null, 'Paint the shed'], `${isFirst}`);
    assert.match(notice(frame), /^CodeMie has your message to Ledger reader: it is in the chat “Order ten boats”\.$/);
    await endAll(fake);
  }
});
test('the copy was given to another assistant: it is that one’s message now, and stays', async t => {
  const { fake, frame } = await open(t, 'new/as-ledger');
  lose(fake);
  await frame.write('Order ten boats');
  // The new address has the list read once more.
  const held = [fake.hold('chat.list'), fake.hold('chat.list')];
  await press(frame);
  await frame.write('Order ten boats @');
  await frame.click('pick-assistant', { id: 'as-tides' });
  await frame.write('Order ten boats');
  for (const h of held) h.release();
  await settle();
  assert.deepEqual([S.chat.at.id, S.chat.at.assistant, boxOf(frame).value], [null, 'as-tides', 'Order ten boats']);
  await endAll(fake);
  await press(frame);
  assert.deepEqual(sent(fake).map(a => a.assistant), ['as-ledger', 'as-tides']);
  await endAll(fake);
});
test('a starter: pressed again while its message is looked for, it isn’t sent twice', async t => {
  const { fake, frame } = await open(t, 'new/as-ledger');
  fake.fail('chat.send', 'slow');
  const held = fake.hold('chat.list');
  await frame.click('say');
  fake.heal('chat.send');
  await frame.click('say');
  assert.deepEqual([sent(fake).length, boxOf(frame).value], [1, 'What changed this week?']);
  held.release();
  await settle();
});
test('another account signs in while it is looked for: nothing of it stays', async t => {
  const { fake, frame } = await open(t, 'new/as-ledger');
  lose(fake);
  await frame.write('Order ten boats');
  const held = fake.hold('chat.list');
  await press(frame);
  await frame.section();
  await frame.click('sign-out');
  fake.person = { username: 'oskar.lind', name: 'Oskar Lind' };
  await frame.click('sign-in');
  held.release();
  await settle();
  await frame.show('chat', 'new/as-ledger');
  assert.equal(boxOf(frame).value, '');
  await endAll(fake);
});
