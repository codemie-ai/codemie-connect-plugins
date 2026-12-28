// An answer that has become another one in CodeMie while the chat is on screen: what the page shows is what Connect
// gave it last, and a rating, a comment or an export never goes to an answer that nobody has seen.
import assert from 'node:assert/strict';
import test from 'node:test';
import { boxOf as box, endAll, last, open, send, thread, words } from './helpers/chat-page.mjs';
import { answer, turn } from './helpers/fake-codemie.mjs';
import { settle } from './helpers/fake-frame.mjs';
import { same } from './helpers/same.mjs';

const CHANGED = 'This answer has changed in CodeMie, so that wasn’t done.';
/** A cost of the first chat is still to come, so its costs are read when the panel opens. */
const pending = f => { Object.assign(f.data.chats[0].turns[0].answers[0], { cost: null, costPending: true }); };
/** Somebody has the first question answered again, in CodeMie's own window. */
const anew = f => { f.data.chats[0].turns[0].answers = [answer('Worse, after all.')]; };
const reads = f => f.asked('chat.get').length;
const isPressed = (frame, mark) => frame.find('rate', { mark }).getAttribute('aria-pressed') === 'true';

test('the costs are read, and an answer has changed meanwhile: the thread shows it, what is typed stays, and a rating is for what is seen', async t => {
  for (const act of ['toggle-panel', 'usage']) {
    const { fake, frame } = await open(t, 'ch-1', { before: pending });
    await frame.write('And winter?');
    box(frame).setSelectionRange(3, 3);
    anew(fake);
    await frame.click(act);
    assert.match(words(thread(frame)), /Worse, after all\./, act);
    assert.doesNotMatch(words(thread(frame)), /Better than/);
    assert.deepEqual([box(frame).value, box(frame).selectionStart], ['And winter?', 3]);
    await frame.click('rate', { mark: 'up' });
    assert.equal(fake.data.chats[0].turns[0].answers[0].mark, 'up');
    assert.deepEqual(frame.notices, []);
  }
});
test('the costs are read, and there is another answer, another turn, or none any more: the thread shows that too', async t => {
  for (const [how, change, shows] of [
    ['a second answer', c => c.turns[0].answers.push(answer('Worse, after all.')), /Worse, after all\..*2\/2/],
    ['one less', c => c.turns.pop(), /How did autumn go\?(?!.*And spring\?)/],
    ['one more turn', c => c.turns.push(turn(2, 'And winter?', [answer('Colder.')])), /And winter\?.*Colder\./],
    ['a cleared chat', c => { c.turns = []; }, /There are no messages in this chat/],
  ]) {
    const { fake, frame } = await open(t, 'ch-1', { before: f => { pending(f); f.data.chats[0].turns.push(turn(1, 'And spring?', [answer('Milder.')])); } });
    change(fake.data.chats[0]);
    await frame.click('toggle-panel');
    assert.match(words(thread(frame)), shows, how);
  }
});
test('the costs are read and nothing else has changed: once, also with older turns here and while an answer is on its way', async t => {
  const long = f => { f.data.chats[0].turns = Array.from({ length: 40 }, (_, i) => turn(i, `Question ${i}.`, [answer(`Answer ${i}.`)])); f.data.chats[0].turns[39].answers[0].costPending = true; };
  const { fake, frame } = await open(t, 'ch-1', { before: long });
  await frame.click('earlier');
  const stream = await send(fake, frame, 'And now?');
  fake.write(stream, 'Cold');
  await settle();
  const before = reads(fake);
  // A thumb is no other answer.
  fake.data.chats[0].turns[38].answers[0].mark = 'up';
  await frame.click('toggle-panel');
  assert.equal(reads(fake), before + 1);
  fake.write(stream, 'er.');
  await endAll(fake);
  assert.match(words(thread(frame)), /Question 0\..*And now\? .*Colder\./);
  assert.equal(reads(fake), before + 2, 'and once after the answer');
});
test('an older answer has changed while another one is on its way: it is shown, and the new one goes on', async t => {
  const { fake, frame } = await open(t, 'ch-1', { before: pending });
  const stream = await send(fake, frame);
  fake.write(stream, 'Cold');
  await settle();
  anew(fake);
  await frame.click('toggle-panel');
  assert.match(words(thread(frame)), /Worse, after all\..*And winter\?.*Cold/);
  fake.write(await last(fake), 'er.');
  await endAll(fake);
  assert.match(words(thread(frame)), /Worse, after all\..*And winter\?.*Colder\./);
});
test('a changed answer above the reader: what they look at stays where it is', async t => {
  const { fake, frame } = await open(t, 'ch-1', { before: f => { f.data.chats[0].turns = Array.from({ length: 4 }, (_, i) => turn(i, `Question ${i}.`, [answer(`Answer ${i}.`)])); pending(f); } });
  const el = frame.doc.querySelector('.msgs');
  const all = () => [...frame.doc.querySelectorAll('.msgs .msg')];
  const high = m => (words(m.innerHTML).includes('Worse, after all.') ? 500 : 200);
  const topAt = m => all().slice(0, all().indexOf(m)).reduce((sum, x) => sum + high(x), 0);
  for (const m of all()) m.getBoundingClientRect = () => ({ top: topAt(m) - el.scrollTop, bottom: topAt(m) + high(m) - el.scrollTop });
  Object.defineProperty(el, 'scrollHeight', { get: () => all().reduce((sum, m) => sum + high(m), 0) });
  el.clientHeight = 300;
  for (const top of [1300, 650]) { el.scrollTop = top; frame.doc.fire('scroll', el); }
  anew(fake);
  // The usage menu changes nothing else in the thread.
  await frame.click('usage');
  assert.match(words(thread(frame)), /Worse, after all\./);
  assert.equal(el.scrollTop, 950, 'the fourth message, 50 of it out of sight');
});

// ---------------------------------------------------------------- what Connect refuses
test('a rating for an answer that has changed: the chat is read again by itself, it is said once, and no comment is asked for', async t => {
  for (const mark of ['up', 'down']) {
    const { fake, frame } = await open(t);
    await frame.write('And winter?');
    anew(fake);
    await frame.click('rate', { mark });
    assert.match(words(thread(frame)), /Worse, after all\./, mark);
    assert.deepEqual([frame.notices, isPressed(frame, mark), fake.data.chats[0].turns[0].answers[0].mark, box(frame).value], [[CHANGED], false, null, 'And winter?']);
    same(frame.sheet, null);
    await frame.click('rate', { mark });
    assert.equal(fake.data.chats[0].turns[0].answers[0].mark, mark, 'now it is the one that is seen');
  }
});
test('the same for an answer among the older turns, which aren’t read with the newest ones', async t => {
  const { fake, frame } = await open(t, 'ch-1', { before: f => { f.data.chats[0].turns = Array.from({ length: 40 }, (_, i) => turn(i, `Question ${i}.`, [answer(`Answer ${i}.`)])); } });
  await frame.click('earlier');
  fake.data.chats[0].turns[2].answers = [answer('Worse, after all.')];
  await frame.click('rate', { turn: 2, mark: 'up' });
  assert.match(words(thread(frame)), /Answer 1\..*Worse, after all\..*Answer 3\..*Answer 39\./);
  assert.deepEqual([frame.notices, fake.data.chats[0].turns[2].answers[0].mark], [[CHANGED], null]);
  await frame.click('rate', { turn: 2, mark: 'up' });
  assert.deepEqual([frame.notices.length, fake.data.chats[0].turns[2].answers[0].mark], [1, 'up']);
});
test('the same for the export of an answer; the whole chat is saved as it is', async t => {
  const { fake, frame } = await open(t);
  anew(fake);
  await frame.click('export-chat');
  await frame.click('export-chat-as', { format: 'pdf' });
  assert.deepEqual(frame.notices, ['Saved as Autumn figures.pdf.']);
  await frame.click('export-answer');
  await frame.click('export-answer-as', { format: 'pdf' });
  assert.deepEqual(frame.notices.slice(1), [CHANGED]);
  assert.match(words(thread(frame)), /Worse, after all\./);
});
test('a comment never goes to another answer than the one it is about, and its words stay to be copied', async t => {
  for (const isRead of [false, true]) {
    const { fake, frame } = await open(t);
    await frame.click('rate', { mark: 'down' });
    frame.doc.querySelector('.plug-sheet textarea').value = 'It missed two figures';
    anew(fake);
    // The chat may have been read again under the sheet.
    if (isRead) { await frame.show('chat', 'ch-2'); await frame.show('chat', 'ch-1'); }
    for (const times of [1, 2]) {
      await frame.click('send-comment');
      assert.deepEqual(frame.notices, Array(times).fill(CHANGED));
      assert.equal(frame.doc.querySelector('.plug-sheet textarea')?.value, 'It missed two figures');
    }
    assert.equal(fake.data.chats[0].turns[0].answers[0].mark, null);
    assert.match(words(thread(frame)), /Worse, after all\./);
  }
});
test('the chat itself is gone, or can’t be read just now: that is what the page says', async t => {
  const { fake, frame } = await open(t);
  fake.data.chats.shift();
  await frame.click('rate', { mark: 'up' });
  assert.match(words(thread(frame)), /This chat is gone/);
  assert.deepEqual(frame.notices, []);
  const other = await open(t);
  anew(other.fake);
  other.fake.fail('chat.get', 'offline');
  await other.frame.click('rate', { mark: 'up' });
  assert.deepEqual(other.frame.notices, [CHANGED]);
  assert.match(words(thread(other.frame)), /This is what was read before\. Try again/);
});
