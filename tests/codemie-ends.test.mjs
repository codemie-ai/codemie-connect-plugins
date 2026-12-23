// How an answer ends: stopped, failed, or in a shape that can't be drawn. What was there stays.
import assert from 'node:assert/strict';
import test from 'node:test';
import { boxOf, HOSTILE, open, send, step, thread, words } from './helpers/chat-page.mjs';
import { answer, turn } from './helpers/fake-codemie.mjs';
import { settle } from './helpers/fake-frame.mjs';

// ---------------------------------------------------------------- stopped or failed
test('Stop: the answer ends with what it has', async t => {
  const { fake, frame } = await open(t);
  const stream = await send(fake, frame);
  fake.write(stream, 'Colder');
  await settle();
  await frame.click('stop');
  assert.deepEqual(fake.asked('chat.stop'), [{ chat: 'ch-1' }]);
  assert.match(words(thread(frame)), /Colder.*Stopped before it was done/);
  assert.ok(frame.find('send'));
});
test('Stop while calls wait: they aren’t said to have run', async t => {
  const { fake, frame } = await open(t);
  const stream = await send(fake, frame);
  fake.step(stream, { id: 's-1', name: 'send_mail', state: 'waiting' });
  fake.end(stream, 'waiting');
  await settle();
  await frame.click('stop');
  const said = words(frame.main.querySelector('#cm-a-1').innerHTML);
  assert.match(said, /One call stopped/);
  assert.doesNotMatch(said, /Sent|Created/);
  assert.ok(!frame.doc.querySelector('[data-act=review]'));
});
test('an answer that fails says why, in CodeMie’s words, and can be asked again', async t => {
  const { fake, frame } = await open(t);
  const stream = await send(fake, frame);
  fake.end(stream, 'error', { code: 'server', message: `The model is busy ${HOSTILE}` });
  await settle();
  assert.match(frame.html(), /ended with an error.*The model is busy &lt;img/s);
  await frame.click('answer-again');
  assert.deepEqual(fake.asked('chat.send').at(-1), { chat: 'ch-1', assistant: 'as-ledger', turn: 1 });
});
test('an answer that failed or was stopped keeps its text and its reason, also when CodeMie stored none', async t => {
  for (const forgets of [false, true]) {
    const { fake, frame } = await open(t);
    fake.forgets = forgets;
    const stream = await send(fake, frame);
    fake.write(stream, 'Colder, but');
    fake.end(stream, 'error', { code: 'server', message: 'The model is busy' });
    await settle();
    const all = /And winter\?.*Colder, but.*The model is busy/;
    assert.match(words(frame.html()), all);
    await frame.show('chat', 'ch-2');
    await frame.show('chat', 'ch-1');
    assert.match(words(frame.html()), all, `read again, ${forgets}`);
    await frame.click('answer-again');
    const next = (await fake.call('chat.running')).at(-1).stream;
    fake.write(next, 'Much colder.');
    await settle();
    fake.end(next);
    await settle();
    assert.match(words(frame.html()), /Much colder\./);
    assert.doesNotMatch(words(frame.html()), /model is busy/, 'the new answer has no reason to give');
    if (!forgets) {
      await frame.click('variant', { to: 0 });
      assert.match(words(frame.html()), all);
    }
    await frame.show('chat', 'ch-2');
    await frame.show('chat', 'ch-1');
    assert.match(words(frame.html()), forgets ? /And winter\?.*Much colder\./ : all);
    // Stopped, not failed.
    const last = await send(fake, frame, 'And spring?');
    fake.write(last, 'Milder');
    await settle();
    await frame.click('stop');
    await frame.show('chat', 'ch-2');
    await frame.show('chat', 'ch-1');
    assert.match(words(frame.html()), /And spring\?.*Milder.*Stopped before it was done/);
  }
});
test('CodeMie has nothing of a question that failed: it stays where it was asked, and is asked again as a new one', async t => {
  const { fake, frame } = await open(t);
  const back = async () => { await frame.show('chat', 'ch-2'); await frame.show('chat', 'ch-1'); return words(thread(frame)); };
  const end = async (stream, text, ...how) => { fake.write(stream, text); fake.end(stream, ...how); await settle(); };
  const now = async () => (await fake.call('chat.running')).at(-1).stream;
  fake.forgets = 'turn';
  await end(await send(fake, frame), 'Colder, but', 'error', { code: 'server', message: 'The model is busy' });
  assert.match(await back(), /How did autumn go\?.*And winter\?.*Colder, but.*The model is busy/);
  assert.equal(frame.doc.querySelectorAll('[data-act=rate]').length, 2, 'only what CodeMie has can be rated');
  await frame.click('answer-again');
  assert.deepEqual(fake.asked('chat.send').at(-1), { chat: 'ch-1', assistant: 'as-ledger', text: 'And winter?', files: [] });
  await end(await now(), 'Much colder.');
  assert.match(await back(), /And winter\?.*Much colder\..*2\/2/);
  assert.equal(frame.doc.querySelectorAll('.bubble').length, 2);
  await frame.click('rate', { turn: 1, mark: 'up' });
  assert.deepEqual(fake.asked('chat.rate'), [{ chat: 'ch-1', turn: 1, answer: 0, mark: 'up' }], 'CodeMie counts without the one it hasn’t');
  await frame.click('export-answer', { turn: 1 });
  await frame.click('export-answer-as', { format: 'pdf' });
  assert.equal(fake.asked('chat.export').at(-1).answer, 0);
  await frame.click('variant', { turn: 1, to: 0 });
  assert.match(words(thread(frame)), /Colder, but.*The model is busy/);
  // Two more fail, one is stopped; the next one that is answered takes their number.
  await end(await send(fake, frame, 'And spring?'), 'Mild', 'error', { code: 'server', message: 'Still busy' });
  await back();
  const stream = await send(fake, frame, 'And the tides?');
  fake.write(stream, 'High');
  await settle();
  await frame.click('stop');
  await back();
  await end(await send(fake, frame, 'And summer?'), 'Warm.');
  for (const read of [words(thread(frame)), await back()]) assert.match(read, /autumn.*And winter\?.*And spring\?.*Mild.*Still busy.*And the tides\?.*High.*Stopped before.*And summer\?.*Warm\./);
  assert.equal(frame.doc.querySelectorAll('.bubble').length, 5);
  frame.html();
});
test('a question that failed is changed before it is asked again: its answer stays there, under the question it was given to', async t => {
  const { fake, frame } = await open(t);
  fake.forgets = true;
  const stream = await send(fake, frame);
  fake.write(stream, 'Colder, but');
  fake.end(stream, 'error', { code: 'server', message: 'The model is busy' });
  await settle();
  await frame.click('edit-question');
  await send(fake, frame, 'And last winter?');
  const next = (await fake.call('chat.running')).at(-1).stream;
  fake.write(next, 'Milder.');
  fake.end(next);
  await settle();
  await frame.show('chat', 'ch-2');
  await frame.show('chat', 'ch-1');
  assert.match(words(thread(frame)), /And last winter\?.*Milder\..*2\/2/);
  await frame.click('variant', { turn: 1, to: 0 });
  assert.match(words(thread(frame)), /And winter\?.*Colder, but.*The model is busy/);
  assert.doesNotMatch(words(thread(frame)), /last winter/);
});

test('the same question fails twice and CodeMie has neither: both are there, each with its answer', async t => {
  for (const isRead of [true, false]) {
    const { fake, frame } = await open(t);
    fake.forgets = 'turn';
    for (const text of ['Colder, but', 'Snow, but']) {
      const held = isRead ? null : fake.hold('chat.get');
      const stream = await send(fake, frame);
      fake.write(stream, text);
      fake.end(stream, 'error', { code: 'server', message: `Busy after ${text}` });
      await settle();
      held?.release();
      if (isRead) await settle();
    }
    await settle();
    for (const again of [false, true]) {
      if (again) { await frame.show('chat', 'ch-2'); await frame.show('chat', 'ch-1'); }
      assert.match(words(thread(frame)), /And winter\?.*Colder, but.*Busy after Colder.*And winter\?.*Snow, but.*Busy after Snow/, `${isRead} ${again}`);
    }
    assert.equal(frame.doc.querySelectorAll('.bubble').length, 3);
  }
});
test('a failed answer that CodeMie has nothing of: the first click on “Answer again” asks it', async t => {
  for (const isRead of [true, false]) {
    const { fake, frame } = await open(t);
    fake.forgets = 'turn';
    const stream = await send(fake, frame);
    const held = isRead ? null : fake.hold('chat.get');
    fake.end(stream, 'error', { code: 'server', message: 'The model is busy' });
    await settle();
    await frame.click('answer-again');
    held?.release();
    await settle();
    assert.deepEqual(frame.notices, []);
    assert.equal(fake.asked('chat.send').length, 2);
    assert.deepEqual(fake.asked('chat.send').at(-1), { chat: 'ch-1', assistant: 'as-ledger', text: 'And winter?', files: [] });
    fake.end((await fake.call('chat.running')).at(-1).stream);
    await settle();
  }
});
test('a failed question is being changed when CodeMie is found to have nothing of it: the change goes on', async t => {
  const { fake, frame } = await open(t);
  fake.forgets = 'turn';
  const stream = await send(fake, frame);
  const held = fake.hold('chat.get');
  fake.end(stream, 'error', { code: 'server', message: 'The model is busy' });
  await settle();
  await frame.click('edit-question');
  await frame.key('Enter');
  assert.equal(fake.asked('chat.send').length, 1, 'whether CodeMie has the question isn’t known yet');
  held.release();
  await settle();
  assert.match(words(frame.html()), /changing your last message/);
  assert.equal(boxOf(frame).value, 'And winter?');
  await send(fake, frame, 'And last winter?');
  assert.deepEqual(fake.asked('chat.send').at(-1), { chat: 'ch-1', assistant: 'as-ledger', text: 'And last winter?', files: [] });
  fake.end((await fake.call('chat.running')).at(-1).stream);
  await settle();
});
test('an answer was stopped, and CodeMie has it whole later: there is one answer, CodeMie’s', async t => {
  for (const begun of ['Colder', '']) {
    const { fake, frame } = await open(t);
    fake.forgets = true;
    const stream = await send(fake, frame);
    if (begun) fake.write(stream, begun);
    await settle();
    await frame.click('stop');
    fake.data.chats[0].turns[1].answers.push(answer('Colder than autumn.'));
    await frame.show('chat', 'ch-2');
    await frame.show('chat', 'ch-1');
    const all = words(thread(frame));
    assert.match(all, /And winter\?.*Colder than autumn\./);
    assert.doesNotMatch(all, /2\/2|Stopped before/, `“${begun}”`);
  }
});
test('an answer was stopped, and CodeMie has something odd in its place: the rest of the chat is still there', async t => {
  const { fake, frame } = await open(t);
  fake.forgets = true;
  const stream = await send(fake, frame);
  fake.write(stream, 'Colder');
  await settle();
  await frame.click('stop');
  fake.data.chats[0].turns[1].answers.push({ ...answer('x'), text: null });
  await frame.show('chat', 'ch-2');
  await frame.show('chat', 'ch-1');
  assert.match(words(thread(frame)), /How did autumn go\?.*And winter\?/);
  assert.doesNotMatch(words(frame.html()), /had a problem/);
});
test('an answer that ended without a word stays beside the one that came after it', async t => {
  for (const [how, said] of [['error', /The model is busy/], ['stopped', /Stopped before/]]) {
    const { fake, frame } = await open(t);
    fake.forgets = true;
    const stream = await send(fake, frame);
    if (how === 'error') fake.end(stream, 'error', { code: 'server', message: 'The model is busy' }); else await frame.click('stop');
    await settle();
    await frame.click('answer-again');
    const next = (await fake.call('chat.running')).at(-1).stream;
    fake.write(next, 'Much colder.');
    fake.end(next);
    await settle();
    await frame.show('chat', 'ch-2');
    await frame.show('chat', 'ch-1');
    assert.match(words(thread(frame)), /Much colder\..*2\/2/, how);
    await frame.click('variant', { turn: 1, to: 0 });
    assert.match(words(thread(frame)), said);
  }
});
test('a question failed, and another one was asked in CodeMie’s own window: that one has its number, and not its answer', async t => {
  const { fake, frame } = await open(t);
  fake.forgets = 'turn';
  const stream = await send(fake, frame);
  fake.write(stream, 'Colder, but');
  fake.end(stream, 'error', { code: 'server', message: 'The model is busy' });
  await settle();
  fake.data.chats.find(c => c.id === 'ch-1').turns.push(turn(1, 'And the tides?', [answer('Low.')]));
  await frame.show('chat', 'ch-2');
  await frame.show('chat', 'ch-1');
  assert.match(words(thread(frame)), /And winter\?.*Colder, but.*The model is busy.*And the tides\?.*Low\./);
  assert.doesNotMatch(words(thread(frame)), /2\/2/);
});

// ---------------------------------------------------------------- odd ones
test('one answer that can’t be drawn says so in its place; the rest of the chat is there', async t => {
  const odd = { ...answer('x'), files: 5, text: { a: 1 } };
  const { frame } = await open(t, 'ch-1', { before: f => { f.data.chats[0].turns = [
    turn(0, 'First?', [answer('Good.'), odd]),
    { index: 1, user: null, answers: [answer('To nobody.')] },
    turn(2, 'Third?', [{ ...answer('Three.'), steps: null }]),
    turn(3, 'Fourth?', [answer('Four.', { steps: [step('a', { parent: 'a' })], seconds: null })]),
    { index: 4, user: { text: 'Fifth?', files: [], date: null }, answers: null },
  ]; } });
  const all = words(frame.html());
  assert.match(all, /First\?.*This answer can’t be shown here/);
  assert.match(all, /This message can’t be shown here.*To nobody\./);
  assert.match(all, /Third\?.*Fourth\?.*Four\..*Fifth\?/);
  await frame.click('variant', { turn: 0, to: 0 });
  assert.match(words(frame.html()), /First\?.*Good\./, 'the answer before it can still be read');
  assert.ok(boxOf(frame));
});
test('a step that can’t be drawn comes while the answer is written: the answer says so, and the chat goes on', async t => {
  const { fake, frame } = await open(t);
  const stream = await send(fake, frame);
  fake.write(stream, 'Colder.');
  await settle();
  // No text can be made of this one.
  fake.step(stream, { id: 's-1', kind: 'text', name: null, output: { toString: 1, valueOf: 1 }, state: 'done' });
  await settle();
  assert.match(words(thread(frame)), /How did autumn go\?.*Better than summer.*And winter\?.*This answer can’t be shown here/);
  fake.step(stream, { id: 's-1', kind: 'text', name: null, output: 'I looked.', state: 'done' });
  fake.write(stream, ' Much.');
  fake.end(stream);
  await settle();
  assert.match(words(thread(frame)), /And winter\?.*Colder\. Much\./);
  assert.doesNotMatch(words(thread(frame)), /can’t be shown/);
});
