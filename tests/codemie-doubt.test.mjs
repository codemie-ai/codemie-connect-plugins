// A message that failed on its way in a manner that leaves open whether CodeMie has it: the page says so,
// looks for it, and doesn't have it sent twice; and nothing the user typed is lost.
import assert from 'node:assert/strict';
import test from 'node:test';
import { S } from '../plugins/codemie/ui/kit.js';
import { refreshChats } from '../plugins/codemie/ui/chats.js';
import { boxOf, chips, choose, endAll, hint, listed, notice, open, sent, thread, words } from './helpers/chat-page.mjs';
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
test('files that were being chosen for the next message when a lost one came back: it leaves the box, and they stay with what was typed since', async t => {
  for (const route of ['ch-1', 'new/as-ledger']) {
    for (const [end, typed] of [['found', ''], ['found', 'And two oars'], ['not there', 'And two oars'], ['not found out', 'And two oars']]) {
      const { fake, frame } = await open(t, route);
      const [op, says] = [route === 'ch-1' ? 'chat.get' : 'chat.list', `${route}: ${end}, “${typed}”`];
      if (end === 'found') lose(fake); else fake.fail('chat.send', 'slow');
      const [asks, dialog] = [fake.hold('chat.send'), fake.hold('files.pick')];
      await frame.dropFiles([{ file: 'h-1', name: 'boats.pdf', size: 900 }]);
      await frame.write('Order ten boats');
      await press(frame);
      await frame.click('attach');
      if (typed) await frame.write(typed);
      const reading = fake.hold(op);
      if (end === 'not found out') fake.fail(op, 'offline');
      asks.release();
      await settle();
      const both = ['Order ten boats', typed].filter(Boolean).join('\n\n');
      assert.deepEqual([boxOf(frame).value, chips(frame).length], [both, 2], says);
      dialog.release();
      await settle();
      assert.deepEqual([boxOf(frame).value, chips(frame).map(c => c[0])], [both, ['ready', 'ready']], says);
      // Until it is known, the same doesn't go once more with these files.
      await press(frame);
      assert.equal(sent(fake).length, 1, says);
      reading.release();
      await settle();
      const isThere = end === 'found';
      assert.deepEqual([boxOf(frame).value, chips(frame).length, sent(fake).length], [isThere ? typed : both, isThere ? 1 : 2, 1], says);
      if (isThere) {
        assert.match(chips(frame)[0][1], /^plan\.txt/);
        assert.equal(questions(frame).at(-1), 'Order ten boats');
        await endAll(fake);
        await frame.write('Paint them');
        await press(frame);
        assert.deepEqual([sent(fake).at(-1).text, sent(fake).at(-1).files.length], ['Paint them', 1], says);
      }
      fake.heal('chat.send');
      await endAll(fake);
    }
  }
});
test('files chosen after the lost message came back are a change of it: it stays with them', async t => {
  for (const route of ['ch-1', 'new/as-ledger']) {
    const { fake, frame } = await open(t, route);
    lose(fake);
    await frame.write('Order ten boats');
    const [reading, dialog] = [fake.hold(route === 'ch-1' ? 'chat.get' : 'chat.list'), fake.hold('files.pick')];
    await press(frame);
    assert.equal(boxOf(frame).value, 'Order ten boats');
    await frame.click('attach');
    dialog.release();
    await settle();
    reading.release();
    await settle();
    assert.deepEqual([boxOf(frame).value, chips(frame).map(c => c[0])], ['Order ten boats', ['ready']], route);
    await endAll(fake);
  }
});
test('the lost message was changed before the files came that were chosen for the next one: it stays as it is now, with them', async t => {
  for (const route of ['ch-1', 'new/as-ledger']) {
    const { fake, frame } = await open(t, route);
    lose(fake);
    const [asks, dialog] = [fake.hold('chat.send'), fake.hold('files.pick')];
    await frame.write('Order ten boats');
    await press(frame);
    await frame.click('attach');
    const reading = fake.hold(route === 'ch-1' ? 'chat.get' : 'chat.list');
    asks.release();
    await settle();
    await frame.write('Order ten red boats');
    dialog.release();
    await settle();
    reading.release();
    await settle();
    assert.deepEqual([boxOf(frame).value, chips(frame).map(c => c[0])], ['Order ten red boats', ['ready']], route);
    await endAll(fake);
  }
});
test('a meeting’s notes that were being read for a new chat when a lost message came back there: it leaves the box, and they stay', async t => {
  for (const isLate of [false, true]) {
    let give;
    const notes = new Promise(done => { give = done; });
    const { fake, frame } = await open(t, 'new/as-ledger', { commands: { notes: () => notes } });
    lose(fake);
    const asks = fake.hold('chat.send');
    await frame.write('Order ten boats');
    await press(frame);
    await frame.slots['call.menu'][0].run({ call: { name: 'm-1', title: 'Planning', notes: true } });
    await settle();
    const reading = fake.hold('chat.list');
    asks.release();
    await settle();
    assert.equal(boxOf(frame).value, 'Order ten boats');
    // They come before the message is found, or after.
    const steps = [() => give({ title: 'Planning', text: 'Tea.' }), () => reading.release()];
    for (const step of isLate ? steps.reverse() : steps) { step(); await settle(); }
    assert.deepEqual([S.chat.at.id, boxOf(frame).value, chips(frame).map(c => c[0])], [null, '', ['kept']]);
    assert.match(notice(frame), /^CodeMie has your message to Ledger reader: it is in the chat “Order ten boats”\.$/);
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
test('a changed question that CodeMie has, and no answer to it: the question alone says that it arrived; with another file it is another one', async t => {
  for (const isOurs of [true, false]) {
    const { fake, frame } = await open(t);
    fake.forgets = true;
    lose(fake);
    await frame.dropFiles([{ file: 'h-1', name: 'plan.pdf', size: 900 }]);
    await frame.click('edit-question');
    await frame.write('How did winter go?');
    const reading = fake.hold('chat.get');
    await press(frame);
    fake.end((await fake.call('chat.running')).at(-1).stream, 'error');
    if (!isOurs) fake.data.chats[0].turns[0].user.files = [{ file: 'f-9', name: 'other.pdf', type: 'application/pdf', picture: false }];
    reading.release();
    await settle();
    // The file that waited in the box before stays there.
    assert.deepEqual([boxOf(frame).value, chips(frame).length], [isOurs ? '' : 'How did winter go?', 1]);
  }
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
  for (const op of ['chat.list', 'chat.get']) {
    const { fake, frame } = await open(t, 'new/as-ledger');
    lose(fake);
    await frame.write('Order ten boats');
    const held = fake.hold(op);
    await press(frame);
    const notices = frame.notices.length;
    await frame.section();
    await frame.click('sign-out');
    fake.person = { username: 'oskar.lind', name: 'Oskar Lind' };
    await frame.click('sign-in');
    held.release();
    await settle();
    await frame.show('chat', 'new/as-ledger');
    assert.deepEqual([S.chat.at.id, boxOf(frame).value, frame.notices.slice(notices).join().includes('boats')], [null, '', false], op);
    await endAll(fake);
  }
});

// ---------------------------------------------------------------- mixed cases
/** The new chats that CodeMie made of the messages sent here, as their questions. */
const made = fake => fake.data.chats.filter(c => c.id.startsWith('ch-new')).map(c => c.turns.map(x => x.user.text).join(' | ')).sort();
const LOOKING = /^It isn’t known whether CodeMie has your message\. .*Looking for it…/;
const UNFOUND = /It is still here: look into (the chat|your chats) before you send it again\./;

test('the chat is left while it is read, and opened again: until it is read now, the message is still looked for', async t => {
  const { fake, frame } = await open(t);
  lose(fake);
  const first = fake.hold('chat.get');
  await frame.write('Order ten boats');
  await press(frame);
  await endAll(fake);
  await frame.show('chat', 'ch-2');
  first.release();
  await settle();
  const second = fake.hold('chat.get');
  await frame.show('chat', 'ch-1');
  assert.match(hint(frame), LOOKING);
  await press(frame);
  assert.equal(sent(fake).length, 1);
  second.release();
  await settle();
  assert.deepEqual([boxOf(frame).value, asked(fake, 'ch-1')], ['', ['How did autumn go?', 'Order ten boats']]);
});
test('the same in a new chat, when the list is read once more, or the page is left meanwhile', async t => {
  for (const isLeft of [false, true]) {
    const { fake, frame } = await open(t, 'new/as-ledger');
    lose(fake);
    const first = fake.hold('chat.list');
    await frame.write('Order ten boats');
    await press(frame);
    await endAll(fake);
    const second = fake.hold('chat.list');
    if (isLeft) { await frame.show('assistants'); first.release(); await settle(); await frame.show('chat', 'new/as-ledger'); } else { refreshChats(); first.release(); await settle(); }
    assert.match(hint(frame), LOOKING, `${isLeft}`);
    await press(frame);
    assert.equal(sent(fake).length, 1);
    second.release();
    await settle();
    assert.deepEqual([S.chat.at.id, boxOf(frame).value, made(fake)], ['ch-new-1', '', ['Order ten boats']]);
  }
});
test('the list is read once more while a new chat is looked into: the older search says nothing of it', async t => {
  const { fake, frame } = await open(t, 'new/as-ledger');
  lose(fake);
  const held = [fake.hold('chat.get'), fake.hold('chat.get')];
  await frame.write('Order ten boats');
  await press(frame);
  refreshChats();
  await settle();
  held[0].release();
  await settle();
  assert.match(hint(frame), LOOKING);
  await press(frame);
  assert.equal(sent(fake).length, 1);
  held[1].release();
  await settle();
  assert.deepEqual([boxOf(frame).value, made(fake)], ['', ['Order ten boats']]);
  await endAll(fake);
});
test('a new chat that can’t be looked into, or chats that weren’t known: the page doesn’t say that no chat shows the message', async t => {
  for (const isKnown of [true, false]) {
    const { fake, frame } = await open(t, 'ch-1', { before: f => { if (!isKnown) f.fail('chat.list', 'offline'); } });
    await frame.show('chat', 'new/as-ledger');
    lose(fake);
    if (isKnown) fake.fail('chat.get', 'offline'); else fake.heal('chat.list');
    await frame.write('Order ten boats');
    await press(frame);
    assert.equal(boxOf(frame).value, 'Order ten boats');
    assert.match(hint(frame), UNFOUND, `${isKnown}`);
    await endAll(fake);
    // The next reading finds it, if it can be told from the others.
    fake.heal('chat.get');
    await refreshChats();
    await settle();
    assert.equal(boxOf(frame).value, isKnown ? '' : 'Order ten boats');
  }
});
test('“Answer again” beside a message that is looked for waits until the chat was read', async t => {
  for (const isThere of [true, false]) {
    const { fake, frame } = await open(t);
    if (isThere) lose(fake); else fake.fail('chat.send', 'slow');
    const held = fake.hold('chat.get');
    await frame.write('Order ten boats');
    await press(frame);
    fake.heal('chat.send');
    await frame.click('answer-again');
    assert.equal(sent(fake).length, 1);
    held.release();
    await settle();
    // With another question at the end it isn't what was asked for.
    assert.deepEqual([sent(fake).length, boxOf(frame).value], isThere ? [1, ''] : [2, 'Order ten boats']);
    if (!isThere) assert.doesNotMatch(hint(frame), /Looking/);
    await endAll(fake);
  }
});
test('two new chats with one assistant that CodeMie both has: both copies go, whichever failed first, and whatever could be read then', async t => {
  for (const [isOther, isOff] of [[false, false], [true, false], [false, true]]) {
    const { fake, frame } = await open(t, 'new/as-ledger');
    lose(fake, 'offline', ['Order ten boats', 'Paint the harbor']);
    const held = [fake.hold('chat.send'), fake.hold('chat.send')];
    await frame.write('Order ten boats');
    await press(frame);
    await frame.click('new-with', { id: 'as-ledger' });
    await frame.write('Paint the harbor');
    await press(frame);
    if (isOff) fake.fail('chat.list', 'offline');
    const lists = isOff ? [] : [fake.hold('chat.list'), fake.hold('chat.list')];
    for (const h of isOther ? held.reverse() : held) { h.release(); await settle(); }
    // Each is a message of its own: one in the box, the other under “Not sent”.
    const [here, there] = isOther ? ['Paint the harbor', 'Order ten boats'] : ['Order ten boats', 'Paint the harbor'];
    assert.ok([here, there].includes(boxOf(frame).value), boxOf(frame).value);
    assert.match(words(listed(frame)), new RegExp(`Not sent .*${boxOf(frame).value === here ? there : here}`));
    fake.heal('chat.list');
    for (const l of lists) l.release();
    if (isOff) await refreshChats();
    await settle();
    await endAll(fake);
    assert.doesNotMatch(words(listed(frame)), /Not sent/);
    await frame.show('chat', 'new/as-ledger');
    assert.deepEqual([boxOf(frame).value, made(fake)], ['', ['Order ten boats', 'Paint the harbor']]);
  }
});
/** Two messages go from new chats with one assistant. Gives what lets them go on, the older one first. */
async function sendTwo(fake, frame) {
  const held = [fake.hold('chat.send'), fake.hold('chat.send')];
  for (const [i, text] of ['Order ten boats', 'Paint the harbor'].entries()) {
    if (i) await frame.click('new-with', { id: 'as-ledger' });
    await frame.write(text);
    await press(frame);
  }
  return held;
}
/** A chat that began elsewhere, and isn't here yet. */
const elsewhere = (fake, text = 'Order two boats') => fake.data.chats.unshift({ ...fake.data.chats[0], id: 'ch-other', name: 'Other', updated: '2026-12-22T09:00:00Z', turns: [turn(0, text, [answer('Yes.')])] });
test('two that CodeMie doesn’t have, and nobody can say so: the box that is made empty gets the other one, and each goes once', async t => {
  for (const op of ['chat.list', 'chat.get']) {
    const { fake, frame } = await open(t, 'new/as-ledger');
    fake.fail('chat.send', 'offline');
    const held = await sendTwo(fake, frame);
    elsewhere(fake);
    fake.fail(op, 'offline');
    for (const h of held) h.release();
    await settle();
    fake.heal('chat.send');
    const first = boxOf(frame).value;
    await frame.write('');
    await frame.click('new-with', { id: 'as-ledger' });
    assert.deepEqual([first, boxOf(frame).value].sort(), ['Order ten boats', 'Paint the harbor'], op);
    const other = boxOf(frame).value;
    await press(frame);
    await endAll(fake);
    assert.deepEqual([made(fake), words(listed(frame)).includes('Not sent')], [[other], false]);
  }
});
test('two that CodeMie doesn’t have, as a reading of the list shows: they are one text in one box, as before', async t => {
  const { fake, frame } = await open(t, 'new/as-ledger');
  fake.fail('chat.send', 'offline');
  const held = await sendTwo(fake, frame);
  for (const h of held) h.release();
  await settle();
  assert.equal(boxOf(frame).value, 'Order ten boats\n\nPaint the harbor');
  assert.match(hint(frame), /Your chats don’t show it/);
  assert.doesNotMatch(words(listed(frame)), /Not sent/);
});
test('one that wasn’t found, and an older one that fails after it: that one still leaves the box', async t => {
  const { fake, frame } = await open(t, 'new/as-ledger');
  lose(fake, 'slow', ['Order ten boats']);
  const held = await sendTwo(fake, frame);
  fake.fail('chat.send', 'offline');
  held[1].release();
  await settle();
  assert.match(hint(frame), /Your chats don’t show it/);
  fake.heal('chat.send');
  const list = fake.hold('chat.list');
  held[0].release();
  await settle();
  assert.equal(boxOf(frame).value, 'Order ten boats\n\nPaint the harbor');
  list.release();
  await settle();
  assert.deepEqual([boxOf(frame).value, made(fake)], ['Paint the harbor', ['Order ten boats']]);
  await endAll(fake);
});
test('two wait while a third one goes: they come into the box one after the other, and both leave it', async t => {
  const { fake, frame } = await open(t, 'new/as-ledger');
  lose(fake, 'slow', ['Order ten boats', 'Paint the harbor']);
  const held = await sendTwo(fake, frame);
  await frame.click('new-with', { id: 'as-ledger' });
  await frame.write('Plan the week');
  const third = fake.hold('chat.send');
  await press(frame);
  fake.fail('chat.list', 'offline');
  for (const h of held) h.release();
  await settle();
  third.release();
  await settle();
  await endAll(fake);
  await frame.show('chat', 'new/as-ledger');
  assert.ok(['Order ten boats', 'Paint the harbor'].includes(boxOf(frame).value), boxOf(frame).value);
  fake.heal('chat.list');
  await refreshChats();
  await settle();
  await frame.show('chat', 'new/as-ledger');
  assert.deepEqual([boxOf(frame).value, made(fake)], ['', ['Order ten boats', 'Paint the harbor', 'Plan the week']]);
});
test('messages in doubt to two assistants: the copy that leaves is the one that was found', async t => {
  const { fake, frame } = await open(t, 'new/as-ledger');
  lose(fake, 'slow', ['When is low tide?']);
  const list = [fake.hold('chat.list'), fake.hold('chat.list'), fake.hold('chat.list')];
  fake.fail('chat.send', 'offline');
  await frame.write('Order ten boats');
  await press(frame);
  fake.heal('chat.send');
  await frame.show('chat', 'new/as-tides');
  await frame.write('When is low tide?');
  await press(frame);
  for (const l of list) l.release();
  await settle();
  await endAll(fake);
  const found = boxOf(frame).value;
  await frame.show('chat', 'new/as-ledger');
  assert.deepEqual([found, boxOf(frame).value, made(fake)], ['', 'Order ten boats', ['When is low tide?']]);
});
test('the user opens the chat while it is looked into: it is that one chat, and goes on there', async t => {
  const { fake, frame } = await open(t, 'new/as-ledger');
  lose(fake);
  const held = [fake.hold('chat.get'), fake.hold('chat.get')];
  await frame.write('Order ten boats');
  await press(frame);
  await frame.show('chat', 'ch-new-1');
  for (const h of held) h.release();
  await settle();
  assert.ok(S.chat.one === S.chat.kept.get('ch-new-1'), 'there are two of this chat');
  assert.deepEqual([questions(frame), boxOf(frame).value], [['Order ten boats'], '']);
  await endAll(fake);
  await frame.show('chat', 'new/as-ledger');
  assert.equal(boxOf(frame).value, '');
});
test('one of two messages in doubt is sent again while the other is looked for: that search goes on', async t => {
  // The first one's place is there before, so it is looked for first.
  const { fake, frame } = await open(t, 'new/as-ledger');
  await frame.show('chat', 'new/as-tides');
  fake.fail('chat.send', 'slow');
  await frame.write('When is low tide?');
  await press(frame);
  await frame.show('chat', 'new/as-ledger');
  // A chat of the same assistant that began elsewhere has to be looked into.
  elsewhere(fake);
  const reading = fake.hold('chat.get');
  await frame.write('Order ten boats');
  await press(frame);
  fake.heal('chat.send');
  await frame.show('chat', 'new/as-tides');
  await press(frame);
  assert.equal(sent(fake).at(-1).text, 'When is low tide?');
  reading.release();
  await settle();
  await frame.show('chat', 'new/as-ledger');
  assert.match(hint(frame), /Your chats don’t show it, so it is still here\./);
  await press(frame);
  assert.deepEqual([sent(fake).at(-1).text, boxOf(frame).value], ['Order ten boats', '']);
  await endAll(fake);
});
test('a message in doubt gets into another box while it is looked for: it leaves that one', async t => {
  const { fake, frame } = await open(t, 'new/as-ledger');
  lose(fake, 'slow', ['Order ten boats']);
  const held = [fake.hold('chat.send'), fake.hold('chat.send')];
  await frame.write('Order ten boats');
  await press(frame);
  await frame.click('new-with', { id: 'as-ledger' });
  await frame.write('Paint the shed');
  await press(frame);
  const reading = fake.hold('chat.get');
  held[0].release();
  await settle();
  // The second one is refused only now, and both wait in one box.
  fake.fail('chat.send', 'cancelled');
  held[1].release();
  await settle();
  assert.equal(boxOf(frame).value, 'Order ten boats\n\nPaint the shed');
  reading.release();
  await settle();
  assert.deepEqual([S.chat.at.id, boxOf(frame).value, made(fake)], [null, 'Paint the shed', ['Order ten boats']]);
  await endAll(fake);
});
test('stopped, and then in doubt: once it is found, CodeMie is asked to stop the answer', async t => {
  for (const route of ['ch-1', 'new/as-ledger']) {
    for (const isStopped of [true, false]) {
      const { fake, frame } = await open(t, route);
      lose(fake);
      const held = fake.hold('chat.send');
      await frame.write('Order ten boats');
      await press(frame);
      if (isStopped) await frame.click('stop');
      held.release();
      await settle();
      assert.deepEqual([boxOf(frame).value, fake.asked('chat.stop').length, goLabel(frame)], ['', isStopped ? 1 : 0, isStopped ? 'Send' : 'Stop the answer'], route);
      await endAll(fake);
    }
  }
});
test('“Ask before every tool” chosen beside a message in doubt: what is left in the box doesn’t go to its chat, which asks less', async t => {
  const { fake, frame } = await open(t, 'new/as-ledger');
  lose(fake);
  const held = fake.hold('chat.send');
  const reading = fake.hold('chat.list');
  await frame.write('Order ten boats');
  await press(frame);
  await frame.write('Paint the harbor');
  held.release();
  await settle();
  await choose(frame, { ask: true });
  reading.release();
  await settle();
  await endAll(fake);
  assert.deepEqual([S.chat.at.id, boxOf(frame).value], [null, 'Paint the harbor']);
  assert.match(notice(frame), /^CodeMie has your message to Ledger reader: it is in the chat “Order ten boats”\.$/);
  await press(frame);
  assert.deepEqual(sent(fake).at(-1), { assistant: 'as-ledger', text: 'Paint the harbor', files: [], ask: true });
  await endAll(fake);
});
test('the same words that were asked elsewhere, without the file or in a chat that another message made: the copy stays', async t => {
  const { fake, frame } = await open(t);
  fake.data.chats[0].turns.push(turn(1, 'Summarize this', [answer('Elsewhere.')]));
  await frame.dropFiles([{ file: 'h-1', name: 'plan.pdf', size: 900 }]);
  fake.fail('chat.send', 'offline');
  await frame.write('Summarize this');
  await press(frame);
  assert.deepEqual([boxOf(frame).value, chips(frame).length, questions(frame)], ['Summarize this', 1, ['How did autumn go?', 'Summarize this']]);
  assert.match(hint(frame), /This chat doesn’t show it/);
  // The same for a question that was changed, and for a new chat.
  await frame.show('chat', 'new/as-ledger');
  const held = fake.hold('chat.send');
  await frame.dropFiles([{ file: 'h-2', name: 'plan.pdf', size: 900 }]);
  await frame.write('Summarize this');
  await press(frame);
  elsewhere(fake, 'Summarize this');
  held.release();
  await settle();
  assert.deepEqual([S.chat.at.id, boxOf(frame).value, chips(frame).length], [null, 'Summarize this', 1]);
});
test('two new chats with the same words: the one that arrived isn’t taken for the one that didn’t', async t => {
  const { fake, frame } = await open(t, 'new/as-ledger');
  const held = fake.hold('chat.send');
  await frame.write('Plan the week');
  await press(frame);
  await frame.click('new-with', { id: 'as-ledger' });
  await frame.write('Plan the week');
  await press(frame);
  assert.equal(S.chat.at.id, 'ch-new-1');
  fake.fail('chat.send', 'offline');
  held.release();
  await settle();
  fake.heal('chat.send');
  await endAll(fake);
  assert.deepEqual([frame.notices.length, made(fake)], [1, ['Plan the week']]);
  await frame.show('chat', 'new/as-ledger');
  assert.equal(boxOf(frame).value, 'Plan the week');
  assert.match(hint(frame), /Your chats don’t show it/);
});
test('two in doubt with the same words, and CodeMie has one: one copy goes, the other stays', async t => {
  const { fake, frame } = await open(t, 'new/as-ledger');
  lose(fake, 'slow', ['Plan the week']);
  const held = [fake.hold('chat.send'), fake.hold('chat.send')];
  await frame.write('Plan the week');
  await press(frame);
  await frame.click('new-with', { id: 'as-ledger' });
  await frame.write('Plan the week');
  await press(frame);
  const list = fake.hold('chat.list');
  held[0].release();
  await settle();
  fake.fail('chat.send', 'slow');
  held[1].release();
  await settle();
  list.release();
  await settle();
  await endAll(fake);
  await refreshChats();
  await settle();
  await frame.show('chat', 'new/as-ledger');
  assert.deepEqual([boxOf(frame).value, made(fake)], ['Plan the week', ['Plan the week']]);
  assert.match(hint(frame), /Your chats don’t show it/);
});
test('a new chat that has no question yet may be the one: it is looked into again', async t => {
  const { fake, frame } = await open(t, 'new/as-ledger');
  lose(fake, 'slow', ['Order ten boats']);
  const held = fake.hold('chat.send');
  await frame.write('Order ten boats');
  await press(frame);
  const { call } = fake;
  let isEmpty = true;
  fake.call = async (op, args) => { const got = await call(op, args); return op === 'chat.get' && isEmpty ? { ...got, turns: [] } : got; };
  held.release();
  await settle();
  assert.equal(boxOf(frame).value, 'Order ten boats');
  assert.match(hint(frame), UNFOUND);
  isEmpty = false;
  await endAll(fake);
  await refreshChats();
  await settle();
  assert.deepEqual([boxOf(frame).value, questions(frame)], ['', ['Order ten boats']]);
});
test('a starter leaves a message in doubt in the new chat, with its mark; the same choices go with both', async t => {
  for (const isFound of [true, false]) {
    const { fake, frame } = await open(t, 'new/as-ledger');
    await choose(frame, { skill: 'sk-digest' });
    if (isFound) lose(fake); else fake.fail('chat.send', 'offline');
    fake.fail('chat.list', 'offline');
    await frame.write('Order ten boats');
    await press(frame);
    fake.heal('chat.send');
    await endAll(fake);
    await frame.click('say');
    assert.deepEqual([sent(fake).map(a => a.skills), questions(frame), boxOf(frame).value], [[['sk-digest'], ['sk-digest']], ['What changed this week?'], '']);
    assert.match(words(listed(frame)), /Not sent Order ten boats/);
    await endAll(fake);
    await frame.show('chat', 'new/as-ledger');
    assert.equal(boxOf(frame).value, 'Order ten boats');
    assert.match(hint(frame), UNFOUND);
    fake.heal('chat.list');
    await refreshChats();
    await settle();
    assert.equal(boxOf(frame).value, isFound ? '' : 'Order ten boats');
    assert.deepEqual(made(fake), isFound ? ['Order ten boats', 'What changed this week?'] : ['What changed this week?']);
  }
});
test('a starter in a chat without messages, while one to it is looked for: it goes into the box, and the copy still leaves', async t => {
  const { fake, frame } = await open(t, 'ch-1', { before: f => { f.data.chats[0].turns = []; } });
  lose(fake);
  const held = fake.hold('chat.get');
  await frame.write('Order ten boats');
  await press(frame);
  await frame.click('say');
  assert.deepEqual([sent(fake).length, boxOf(frame).value], [1, 'Order ten boats\n\nWhat changed this week?']);
  held.release();
  await settle();
  assert.deepEqual([questions(frame), boxOf(frame).value], [['Order ten boats'], 'What changed this week?']);
  await endAll(fake);
});
test('a starter that wasn’t taken is in the box: pressed again, it goes from there', async t => {
  for (const code of ['busy', 'offline']) {
    const { fake, frame } = await open(t, 'new/as-ledger');
    await frame.write('A thought');
    fake.fail('chat.send', code);
    await frame.click('say');
    assert.equal(boxOf(frame).value, 'A thought\n\nWhat changed this week?', code);
    fake.heal('chat.send');
    await frame.click('say');
    assert.deepEqual([questions(frame), boxOf(frame).value], [['What changed this week?'], 'A thought'], code);
    await endAll(fake);
  }
});
test('the chat is deleted under “Answer again” beside a message in doubt: that is a message of a new chat now, and can go', async t => {
  const { fake, frame } = await open(t);
  fake.fail('chat.send', 'slow');
  fake.fail('chat.get', 'offline');
  await frame.write('Order ten boats');
  await press(frame);
  fake.heal('chat.send');
  fake.heal('chat.get');
  const held = fake.hold('chat.send');
  await frame.click('answer-again');
  await frame.click('head-menu');
  await frame.click('delete-chat');
  held.release();
  await settle();
  await frame.show('chat', 'new/as-ledger');
  assert.equal(boxOf(frame).value, 'Order ten boats');
  assert.doesNotMatch(hint(frame), /isn’t known/);
  await press(frame);
  assert.deepEqual([sent(fake).at(-1).text, boxOf(frame).value], ['Order ten boats', '']);
  await endAll(fake);
});
