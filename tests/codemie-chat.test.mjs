// The thread of the chat page: what is on screen when chats are changed quickly, approvals, variants,
// and what comes from CodeMie. The stream, the list of chats and the message box have their own files.
import assert from 'node:assert/strict';
import test from 'node:test';
import { boxOf, endAll, HOSTILE, listed, open, send, step, thread, words } from './helpers/chat-page.mjs';
import { answer, turn } from './helpers/fake-codemie.mjs';
import { settle } from './helpers/fake-frame.mjs';
import { same } from './helpers/same.mjs';

// ---------------------------------------------------------------- one chat after the other
test('chats opened quickly one after the other: only the last one is on screen', async t => {
  const { fake, frame } = await open(t, 'new');
  const held = fake.hold('chat.get');
  await frame.show('chat', 'ch-1');
  await frame.show('chat', 'ch-2');
  assert.match(words(thread(frame)), /low tide.*At 14:20/i);
  held.release();
  await settle();
  assert.match(words(frame.html()), /At 14:20/);
  assert.doesNotMatch(thread(frame), /summer/);
});
test('an answer goes on while another chat is read: it never shows there, and its chat is marked', async t => {
  const { fake, frame } = await open(t);
  const stream = await send(fake, frame);
  fake.write(stream, 'Colder');
  await settle();
  await frame.click('chat', { id: 'ch-2' });
  assert.equal(frame.went.at(-1), 'chat/ch-2');
  fake.write(stream, ' than autumn.');
  await settle();
  assert.doesNotMatch(thread(frame), /Colder/);
  assert.match(listed(frame), /aria-label="Answering"/);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  await frame.show('chat', 'ch-2');
  await frame.show('chat', 'new');
  fake.end(stream);
  t.mock.timers.tick(4_000);
  await settle();
  assert.match(listed(frame), /aria-label="New answer"/);
  await frame.click('chat', { id: 'ch-1' });
  assert.match(words(thread(frame)), /Colder than autumn\./);
  assert.doesNotMatch(listed(frame), /aria-label="New answer"/);
  const looks = fake.asked('chat.running').length;
  t.mock.timers.tick(60_000);
  await settle();
  assert.equal(fake.asked('chat.running').length, looks, 'nothing runs elsewhere, so nobody asks');
});
test('a chat that can’t be read says so and tries again; one that is gone leads on', async t => {
  const { fake, frame } = await open(t, 'new');
  fake.fail('chat.get', 'offline');
  await frame.show('chat', 'ch-1');
  assert.match(words(thread(frame)), /Can’t reach codemie\.example\.com/);
  fake.heal('chat.get');
  await frame.click('again');
  assert.match(words(thread(frame)), /How did autumn go\?/);
  await frame.show('chat', 'ch-gone');
  assert.match(words(thread(frame)), /This chat is gone/);
  assert.match(words(await frame.show('chat', '..%2F')), /This chat is gone/);
  assert.equal(fake.asked('chat.get').filter(a => a.chat.includes('%')).length, 0);
});
test('older turns join the list once, above, and the ones that are here stay as they are', async t => {
  const { fake, frame } = await open(t, 'ch-1', { before: f => { f.data.chats[0].turns = Array.from({ length: 65 }, (_, i) => turn(i, `Question ${i}.`, [answer(`Answer ${i}.`)])); } });
  const questions = () => frame.doc.querySelectorAll('.bubble').map(b => Number(b.textContent.match(/\d+/)[0]));
  assert.deepEqual(questions(), Array.from({ length: 30 }, (_, i) => i + 35));
  const last = frame.doc.querySelector('#cm-a-64');
  const held = fake.hold('chat.get');
  await frame.click('earlier');
  assert.match(words(thread(frame)), /Loading…/);
  await frame.click('earlier').catch(() => {});
  held.release();
  await settle();
  frame.html();
  assert.deepEqual(questions(), Array.from({ length: 60 }, (_, i) => i + 5));
  same(frame.doc.querySelector('#cm-a-64'), last);
  assert.deepEqual(fake.asked('chat.get').at(-1), { chat: 'ch-1', before: 35 });
  await frame.click('earlier');
  assert.deepEqual(questions(), Array.from({ length: 65 }, (_, i) => i));
  assert.ok(!frame.doc.querySelector('[data-act=earlier]'));
  await frame.show('chat', 'ch-2');
  await frame.show('chat', 'ch-1');
  assert.deepEqual(questions(), Array.from({ length: 65 }, (_, i) => i), 'read again, they are still there, once');
});

// ---------------------------------------------------------------- approvals
test('calls that wait: Review and Don’t allow answer for all of them, and the service says what came of it', async t => {
  const { fake, frame } = await open(t);
  const stream = await send(fake, frame);
  fake.step(stream, { id: 's-1', name: 'send_mail', input: '{"to":"mira@example.com"}', state: 'waiting' });
  fake.step(stream, { id: 's-2', name: 'delete_page', state: 'waiting' });
  fake.end(stream, 'waiting');
  await settle();
  assert.match(words(frame.html()), /2 tools wait for your OK.*send_mail.*delete_page/);
  assert.equal(frame.doc.querySelector('.said').textContent, 'Ledger reader waits for your OK.');
  fake.answer = false;
  await frame.click('review');
  assert.deepEqual(fake.asked('chat.review'), [{ chat: 'ch-1' }]);
  assert.match(words(frame.html()), /2 tools wait/, 'the dialog was closed: they wait on');
  assert.deepEqual(frame.notices, []);
  fake.answer = true;
  const held = fake.hold('chat.review');
  await frame.click('review');
  assert.match(words(thread(frame)), /Waiting for Connect…/);
  held.release();
  await settle();
  assert.doesNotMatch(words(frame.html()), /tools wait/);
  assert.equal(fake.waiting(stream), 1);
  fake.step(stream, { id: 's-1', state: 'done' });
  fake.step(stream, { id: 's-3', name: 'send_mail', state: 'waiting' });
  fake.end(stream, 'waiting');
  await settle();
  await frame.click('deny');
  assert.deepEqual(fake.asked('chat.deny'), [{ chat: 'ch-1' }]);
  assert.match(words(frame.html()), /Not allowed: send_mail/);
  fake.end(stream);
  await settle();
});
test('calls that wait stand under the answer’s text, at every Activity level, also for an assistant that hides its steps', async t => {
  for (const hidesSteps of [false, true]) {
    const { fake, frame } = await open(t, 'ch-1', { before: f => { f.data.assistants[0].hidesSteps = hidesSteps; } });
    const stream = await send(fake, frame);
    fake.write(stream, 'Shall I send it?');
    await settle();
    assert.equal(frame.main.querySelector('#cm-a-1 .asks').innerHTML, '');
    fake.step(stream, { id: 's-1', name: 'send_mail', state: 'waiting' });
    fake.end(stream, 'waiting');
    await settle();
    await frame.click('toggle-panel');
    // An assistant that hides its steps leaves no choice of a level.
    assert.equal(frame.doc.querySelectorAll('[data-act=level]').length, hidesSteps ? 0 : 3);
    for (const id of hidesSteps ? [null] : ['hidden', 'summary', 'full']) {
      if (id) await frame.click('level', { id });
      assert.match(words(frame.main.querySelector('#cm-a-1').innerHTML), /Shall I send it\?.*waits for your OK.*send_mail/, String(id));
      assert.equal(frame.main.querySelectorAll('#cm-a-1 [data-act=review]').length, 1);
    }
    fake.end(stream);
    await settle();
    assert.equal(frame.main.querySelector('#cm-a-1 .asks').innerHTML, '');
  }
});
test('calls that wait no more: the chat is read again', async t => {
  const { fake, frame } = await open(t);
  const stream = await send(fake, frame);
  fake.step(stream, { id: 's-1', name: 'send_mail', state: 'waiting' });
  fake.end(stream, 'waiting');
  await settle();
  fake.fail('chat.deny', 'not_found');
  const before = fake.asked('chat.get').length;
  await frame.click('deny');
  assert.equal(fake.asked('chat.get').length, before + 1);
  assert.deepEqual(frame.notices, []);
  fake.end(stream);
  await settle();
});

// ---------------------------------------------------------------- variants, edits, marks
test('Answer again: the same turn gets another variant, and both can be read', async t => {
  const { fake, frame } = await open(t);
  await frame.click('answer-again');
  assert.deepEqual(fake.asked('chat.send'), [{ chat: 'ch-1', assistant: 'as-ledger', turn: 0 }]);
  const { stream } = (await fake.call('chat.running'))[0];
  fake.write(stream, `About the same. ${HOSTILE}`);
  await settle();
  assert.equal(frame.doc.querySelectorAll('.bubble').length, 1, 'no second question');
  assert.match(words(thread(frame)), /2\/2/);
  await frame.click('variant', { to: 0 });
  assert.match(words(thread(frame)), /Better than summer/);
  fake.write(stream, ' Really.');
  await settle();
  assert.doesNotMatch(words(frame.html()), /Really/, 'the one that arrives goes on out of sight');
  fake.end(stream);
  await settle();
  assert.match(words(frame.html()), /1\/2/);
  await frame.click('variant', { to: 1 });
  assert.match(thread(frame), /About the same\. &#60;img.*Really/s);
});
test('Edit and send again: the turn stays the same one, and Cancel gives back what was typed', async t => {
  const { fake, frame } = await open(t);
  await frame.write('Half a thought');
  await frame.click('edit-question');
  assert.equal(boxOf(frame).value, 'How did autumn go?');
  assert.match(words(frame.html()), /changing your last message/);
  await frame.click('end-edit');
  assert.equal(boxOf(frame).value, 'Half a thought');
  await frame.click('edit-question');
  await frame.write('How did spring go?');
  await frame.key('Enter');
  assert.deepEqual(fake.asked('chat.send'), [{ chat: 'ch-1', assistant: 'as-ledger', text: 'How did spring go?', files: [], turn: 0 }]);
  assert.deepEqual(frame.doc.querySelectorAll('.bubble').map(b => b.textContent), ['How did spring go?']);
  assert.match(words(thread(frame)), /2\/2/);
  assert.equal(boxOf(frame).value, 'Half a thought', 'the draft from before is back');
  const { stream } = (await fake.call('chat.running'))[0];
  fake.write(stream, 'Wet.');
  fake.end(stream);
  await settle();
  assert.match(words(frame.html()), /How did spring go\?.*Wet\./);
});
test('thumbs: shown at once, taken back when CodeMie refuses, and down asks for a comment', async t => {
  const { fake, frame } = await open(t);
  await frame.click('rate', { mark: 'up' });
  assert.deepEqual(fake.asked('chat.rate').at(-1), { chat: 'ch-1', turn: 0, answer: 0, mark: 'up' });
  assert.equal(frame.find('rate', { mark: 'up' }).getAttribute('aria-pressed'), 'true');
  await frame.click('rate', { mark: 'up' });
  assert.equal(fake.asked('chat.rate').at(-1).mark, null);
  fake.fail('chat.rate', 'permission');
  await frame.click('rate', { mark: 'down' });
  assert.equal(frame.find('rate', { mark: 'down' }).getAttribute('aria-pressed'), 'false');
  assert.equal(frame.notices.at(-1), 'the service says permission.');
  same(frame.sheet, null);
  fake.heal('chat.rate');
  await frame.click('rate', { mark: 'down' });
  frame.doc.querySelector('.plug-sheet textarea').value = 'It missed two figures';
  await frame.click('send-comment');
  assert.deepEqual(fake.asked('chat.rate').at(-1), { chat: 'ch-1', turn: 0, answer: 0, mark: 'down', comment: 'It missed two figures' });
  same(frame.sheet, null);
});

// ---------------------------------------------------------------- what comes from CodeMie
test('nothing of CodeMie’s becomes a tag: names, texts, tools, files, folders', async t => {
  const { fake, frame } = await open(t, 'ch-1', {
    settings: { steps: 'full' },
    before(f) {
      Object.assign(f.data.assistants[0], { name: HOSTILE, about: HOSTILE, starters: [HOSTILE], model: HOSTILE, sources: [{ name: HOSTILE, kind: HOSTILE }], helpers: [{ id: 'as-x', name: HOSTILE }], variables: [{ key: HOSTILE, about: HOSTILE }] });
      const files = [{ file: 'ZmlsZS0y', name: HOSTILE, type: HOSTILE, picture: false }, { file: 'ZmlsZS0z', name: HOSTILE, type: 'image/png', picture: true }];
      Object.assign(f.data.chats[0], { name: HOSTILE, folder: HOSTILE, assistant: { id: 'as-ledger', name: HOSTILE } });
      f.data.chats[0].turns = [turn(0, HOSTILE, [answer(HOSTILE), answer(`\`\`\`${HOSTILE}\n${HOSTILE}`, { files, steps: [step(`"${HOSTILE}`, { name: HOSTILE, input: `{"${HOSTILE}":"${HOSTILE.replaceAll('"', '\\"')}"}`, output: HOSTILE, cut: true }), step('t', { kind: 'text', output: HOSTILE })] })], { files })];
      f.data.folders = [HOSTILE];
      f.data.models[0].name = HOSTILE;
      f.data.sources[0].name = HOSTILE;
    },
  });
  const clean = html => { assert.doesNotMatch(html, /<img/); assert.match(html, /&(#60|lt);img/); };
  clean(frame.html());
  assert.equal(frame.doc.querySelectorAll('img').length, 0);
  await frame.click('rail-part', { id: 'folders' });
  await frame.click('folder');
  await frame.click('toggle-panel');
  clean(frame.html());
  for (const [act, data] of [['head-menu', {}], ['chat-files', {}], ['usage', {}], ['open-picker', { kind: 'model' }], ['open-picker', { kind: 'source' }], ['folder-menu', {}], ['open-picker', { kind: 'assistant' }]]) {
    if (act === 'open-picker' && data.kind === 'assistant') { await frame.write('@'); } else await frame.click(act, data);
    assert.equal(frame.doc.querySelectorAll('img').length, 0, act);
    await frame.key('Escape');
  }
  await frame.write('');
  clean(await frame.show('chat', 'new/as-ledger'));
  assert.equal(frame.doc.querySelectorAll('img').length, 0);
  assert.ok(fake.calls.length > 0);
});
test('a long output is read in full on request, once', async t => {
  const { fake, frame } = await open(t, 'ch-1', {
    before: f => { f.data.chats[0].turns = [turn(0, 'Read it', [answer('First.'), answer('Done.', { steps: [step('s/1:x', { output: 'The beginning', cut: true })] })])]; },
  });
  await frame.click('step-open');
  await frame.click('step-open', { key: 'ch-1:0:1/s/1:x' });
  assert.match(words(thread(frame)), /The beginning.*only the beginning/);
  fake.data.chats[0].turns[0].answers[1].steps[0].output = 'The beginning and the end';
  await frame.click('step-rest');
  assert.deepEqual(fake.asked('chat.step'), [{ chat: 'ch-1', turn: 0, answer: 1, step: 's/1:x' }]);
  assert.match(words(thread(frame)), /The beginning and the end/);
  assert.ok(!frame.doc.querySelector('[data-act=step-rest]'));
});
test('files: a picture opens here, any other file is saved; a wrong picture isn’t drawn', async t => {
  const files = [{ file: 'ZmlsZS0x', name: 'figures.csv', type: 'text/csv', picture: false }, { file: 'ZmlsZS0z', name: 'chart.png', type: 'image/png', picture: true }];
  const { fake, frame } = await open(t, 'ch-1', { before: f => { f.data.chats[0].turns = [turn(0, 'Draw it', [answer('Here.', { files })])]; } });
  await frame.click('file', { file: 'ZmlsZS0x' });
  assert.deepEqual([fake.asked('files.save'), frame.notices], [[{ file: 'ZmlsZS0x' }], ['Saved as figures.csv.']]);
  await frame.click('file', { file: 'ZmlsZS0z' });
  assert.match(frame.sheet.html, /<img class="picture" src="data:image\/png;base64,iVBORw0KGgo=" alt="chart\.png">/);
  await frame.key('Escape');
  fake.data.picture = 'data:image/svg+xml;base64,PHN2Zz4=';
  await frame.click('file', { file: 'ZmlsZS0z' });
  assert.doesNotMatch(frame.sheet.html, /<img/);
  await frame.key('Escape');
  const held = fake.hold('files.picture');
  await frame.click('file', { file: 'ZmlsZS0z' });
  await frame.key('Escape');
  held.release();
  await settle();
  same(frame.sheet, null, 'closed before it came: it stays closed');
});

test('a picture’s sheet that was closed in any way stays closed, and what is typed in the next one stays', async t => {
  const files = [{ file: 'ZmlsZS0z', name: 'chart.png', type: 'image/png', picture: true }, { file: 'ZmlsZS00', name: 'buoy.png', type: 'image/png', picture: true }];
  const ways = {
    cross: frame => frame.click('close-sheet', { act: 'close-sheet' }), Done: async frame => { frame.sheet.box.querySelectorAll('[data-act=close-sheet]').at(-1).click(); await settle(); },
    Escape: frame => frame.key('Escape'), 'another sheet in its place': () => {},
  };
  for (const [name, close] of Object.entries(ways)) {
    for (const code of [null, 'offline']) {
      const { fake, frame } = await open(t, 'ch-1', { before: f => { f.data.chats[0].turns = [turn(0, 'Draw it', [answer('Here.', { files })])]; } });
      const held = fake.hold('files.picture');
      await frame.click('file', { file: 'ZmlsZS0z' });
      await close(frame);
      await frame.click('chat-menu', { id: 'ch-1' });
      await frame.click('rename-chat');
      const field = () => frame.sheet.box.querySelector('input');
      field().value = 'Winter';
      if (code) fake.fail('files.picture', code);
      held.release();
      await settle();
      assert.deepEqual([frame.sheet.label, field()?.value], ['Rename chat', 'Winter'], name);
      await frame.key('Escape');
      assert.ok(!frame.sheet, name);
    }
  }
  // Of two pictures the one asked for last is shown, whichever comes first.
  const { fake, frame } = await open(t, 'ch-1', { before: f => { f.data.chats[0].turns = [turn(0, 'Draw it', [answer('Here.', { files })])]; } });
  const [first, second] = [fake.hold('files.picture'), fake.hold('files.picture')];
  await frame.click('file', { file: 'ZmlsZS0z' });
  await frame.click('close-sheet');
  await frame.click('file', { file: 'ZmlsZS00' });
  second.release();
  await settle();
  first.release();
  await settle();
  assert.match(words(frame.sheet.html), /buoy\.png/);
});
test('“What went wrong?” doesn’t take the place of a sheet that was opened meanwhile', async t => {
  const { fake, frame } = await open(t);
  const held = fake.hold('chat.rate');
  await frame.click('rate', { mark: 'down' });
  await frame.click('chat-menu', { id: 'ch-1' });
  await frame.click('rename-chat');
  frame.sheet.box.querySelector('input').value = 'Winter';
  held.release();
  await settle();
  assert.deepEqual([frame.sheet.label, frame.sheet.box.querySelector('input')?.value], ['Rename chat', 'Winter']);
});

// ---------------------------------------------------------------- rarer ways it goes
test('a message is taken after its chat was left: the list still learns how its answer ends', async t => {
  const { fake, frame } = await open(t);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  await frame.write('And winter?');
  const held = fake.hold('chat.send');
  await frame.key('Enter');
  await frame.show('chat', 'ch-2');
  held.release();
  await settle();
  assert.match(listed(frame), /aria-label="Answering"/);
  fake.end((await fake.call('chat.running')).at(-1).stream);
  t.mock.timers.tick(4_000);
  await settle();
  assert.match(listed(frame), /aria-label="New answer"/);
});
test('CodeMie counted a turn we didn’t know of: the question isn’t shown twice', async t => {
  const { fake, frame } = await open(t);
  const stream = await send(fake, frame);
  fake.write(stream, 'Colder.');
  await settle();
  const { turns } = fake.data.chats[0];
  turns.splice(1, 0, turn(1, 'Asked on another device', [answer('There.')]));
  Object.assign(turns[2], { index: 2 });
  fake.move(stream, 2);
  fake.end(stream);
  await settle();
  frame.html();
  assert.deepEqual(frame.doc.querySelectorAll('.bubble').map(b => b.textContent), ['How did autumn go?', 'Asked on another device', 'And winter?']);
});
test('a chat opened after the sign-in ended says what it needs', async t => {
  const { fake, frame } = await open(t);
  fake.data.account.state = 'expired';
  await frame.click('rate', { mark: 'up' });
  const html = await frame.show('chat', 'ch-2');
  assert.match(words(html), /sign-in has ended/);
  assert.match(words(thread(frame)), /Sign in to read this chat/);
  await frame.click('sign-in');
  assert.match(words(thread(frame)), /At 14:20/);
});
test('the thread stays where it is when a row of it is opened, and follows again from its end', async t => {
  const { fake, frame } = await open(t, 'ch-1', { before: f => { f.data.chats[0].turns[0].answers[0].steps = [step('s-1')]; } });
  const el = frame.doc.querySelector('.msgs');
  const scroll = top => { el.scrollTop = top; frame.doc.fire('scroll', el); };
  Object.assign(el, { scrollHeight: 1000, clientHeight: 400 });
  scroll(600);
  el.scrollHeight = 1400;
  await frame.click('step-open');
  assert.equal(el.scrollTop, 600);
  scroll(1000);
  el.scrollHeight = 1500;
  const stream = await send(fake, frame);
  assert.equal(el.scrollTop, 1500, 'a message that is sent is seen');
  scroll(700);
  el.scrollHeight = 1600;
  fake.write(stream, 'Colder.');
  await settle();
  assert.equal(el.scrollTop, 700, 'the reader went up: the answer goes on below');
  scroll(1190);
  el.scrollHeight = 1700;
  fake.write(stream, ' Much.');
  await settle();
  assert.equal(el.scrollTop, 1700);
  fake.end(stream);
  await settle();
});
test('older turns come in above while the thread still counts as being at its end: the reader’s place is kept', async t => {
  const { frame } = await open(t, 'ch-1', { before: f => { f.data.chats[0].turns = Array.from({ length: 40 }, (_, i) => turn(i, `Question ${i}.`, [answer(`Answer ${i}.`)])); } });
  const el = frame.doc.querySelector('.msgs');
  Object.assign(el, { scrollHeight: 3000, clientHeight: 400, scrollTop: 10 });
  await frame.click('earlier');
  assert.equal(el.scrollTop, 10);
  await frame.click('toggle-panel');
  assert.equal(el.scrollTop, 10);
});
test('a chat is read while a message is sent: the older answer doesn’t take the message away', async t => {
  const { fake, frame } = await open(t);
  await frame.show('chat', 'ch-2');
  const { call } = fake;
  let release;
  const gate = new Promise(done => { release = done; });
  // What CodeMie had when it was asked, before the message; it arrives after it.
  fake.call = async (op, args) => { const got = await call(op, args); if (op !== 'chat.get') return got; const old = structuredClone(got); await gate; return old; };
  await frame.show('chat', 'ch-1');
  fake.call = call;
  const stream = await send(fake, frame);
  fake.write(stream, 'Colder.');
  await settle();
  release();
  await settle();
  assert.match(words(thread(frame)), /And winter\?.*Colder\./);
  fake.write(stream, ' Much colder.');
  await settle();
  assert.match(words(thread(frame)), /Colder\. Much colder\./, 'and the answer is still followed');
  fake.end(stream);
  await settle();
});
test('older turns that overlap with the ones here are shown once', async t => {
  const { fake, frame } = await open(t, 'ch-1', { before: f => { f.data.chats[0].turns = Array.from({ length: 40 }, (_, i) => turn(i, `Question ${i}.`, [answer('Yes.')])); } });
  const { call } = fake;
  fake.call = async (op, args) => { const got = await call(op, args); if (op === 'chat.get' && args.before) got.turns.push(turn(10, 'Question 10.', [answer('Yes.')]), turn(11, 'Question 11.', [answer('Yes.')])); return got; };
  await frame.click('earlier');
  assert.deepEqual(frame.doc.querySelectorAll('.bubble').map(b => b.textContent), Array.from({ length: 40 }, (_, i) => `Question ${i}.`));
});
test('steps an author hides stay hidden when that assistant answers one message, before and after it is known', async t => {
  const { fake, frame } = await open(t, 'ch-1', { settings: { steps: 'full' }, before: f => { f.data.assistants[1].hidesSteps = true; } });
  await frame.write('@');
  const held = fake.hold('assistants.get');
  await frame.click('pick-assistant', { id: 'as-tides' });
  const stream = await send(fake, frame, 'And on Friday?');
  fake.step(stream, { id: 's-1', name: 'peek_secret', state: 'running' });
  await settle();
  assert.doesNotMatch(thread(frame), /secret/, 'nobody said yet whether they may be seen');
  held.release();
  await settle();
  assert.doesNotMatch(thread(frame), /secret/);
  fake.step(stream, { id: 's-1', state: 'done' });
  fake.end(stream);
  await settle();
  assert.match(words(frame.html()), /And on Friday\?.*Tide planner/);
  assert.doesNotMatch(thread(frame), /secret/);
  await frame.show('chat', 'ch-2');
  await frame.show('chat', 'ch-1');
  assert.doesNotMatch(thread(frame), /secret/);
});
test('steps of another assistant that hides nothing are shown once that is known', async t => {
  const { fake, frame } = await open(t, 'ch-1', { settings: { steps: 'full' } });
  await frame.write('@');
  await frame.click('pick-assistant', { id: 'as-tides' });
  const stream = await send(fake, frame, 'And on Friday?');
  fake.step(stream, { id: 's-1', name: 'get_tide', state: 'running' });
  await settle();
  assert.match(words(thread(frame)), /Reading a tide/);
  fake.end(stream);
  await settle();
});
test('the chat answers with another assistant now: the bar, the box and the list say so', async t => {
  const { fake, frame } = await open(t);
  await frame.write('@');
  await frame.click('pick-assistant', { id: 'as-tides' });
  const stream = await send(fake, frame, 'And on Friday?');
  fake.data.chats[0].assistant = { id: 'as-tides', name: 'Tide planner' };
  fake.fail('chat.list', 'offline');
  fake.write(stream, 'High.');
  fake.end(stream);
  await settle();
  frame.html();
  assert.equal(boxOf(frame).getAttribute('placeholder'), 'Message Tide planner');
  assert.match(words(frame.main.querySelector('.thread-head').innerHTML), /Tide planner and 1 other/);
  assert.equal(frame.main.querySelector('.rail [data-part=used] .face').textContent, 'TP');
});
test('an older answer is on screen: the calls the newest waits with can still be decided', async t => {
  const { fake, frame } = await open(t);
  await frame.click('answer-again');
  const { stream } = (await fake.call('chat.running')).at(-1);
  await frame.click('variant', { to: 0 });
  fake.step(stream, { id: 's-1', name: 'send_mail', state: 'waiting' });
  fake.end(stream, 'waiting');
  await settle();
  assert.match(words(frame.html()), /Better than summer.*A tool waits for your OK.*send_mail/);
  fake.step(stream, { id: 's-2', name: 'delete_page', state: 'waiting' });
  await settle();
  assert.match(words(thread(frame)), /2 tools wait/);
  await frame.click('review');
  assert.deepEqual(fake.asked('chat.review'), [{ chat: 'ch-1' }]);
  fake.end(stream);
  await settle();
});
test('a message’s chat is left and opened before CodeMie took it: the message is there once', async t => {
  for (const how of ['new', 'again']) {
    const { fake, frame } = await open(t);
    const { call } = fake;
    let release;
    const gate = new Promise(done => { release = done; });
    fake.call = async (op, args) => { const got = await call(op, args); if (op === 'chat.send') await gate; return got; };
    if (how === 'new') { await frame.write('And winter?'); await frame.key('Enter'); } else await frame.click('answer-again');
    await frame.show('chat', 'ch-2');
    await frame.show('chat', 'ch-1');
    const { stream } = (await fake.call('chat.running')).at(-1);
    fake.write(stream, 'Colder.');
    await settle();
    release();
    await settle();
    frame.html();
    assert.equal(frame.doc.querySelectorAll('.bubble').length, how === 'new' ? 2 : 1, how);
    if (how === 'again') assert.match(words(thread(frame)), /2\/2/);
    assert.match(words(thread(frame)), /Colder\./);
    assert.equal(fake.waiting(stream), 1);
    assert.equal(boxOf(frame).value, '');
    fake.end(stream);
    await settle();
    assert.equal(frame.doc.querySelectorAll('.bubble').length, how === 'new' ? 2 : 1, how);
  }
});
test('the keyboard stays in the chat: after Send, Review, Don’t allow, Answer again and a starter', async t => {
  const { fake, frame } = await open(t);
  const at = () => frame.doc.activeElement;
  await frame.write('And winter?');
  const slot = frame.doc.querySelector('.go-slot button');
  const held = fake.hold('chat.send');
  await frame.click('send');
  same(frame.doc.querySelector('.go-slot button'), slot, 'one button, whatever it says');
  assert.equal(slot.dataset.act, 'stop');
  held.release();
  await settle();
  same(frame.doc.querySelector('.go-slot button'), slot);
  same(at(), boxOf(frame));
  const { stream } = (await fake.call('chat.running')).at(-1);
  for (const [act, id] of [['review', 's-1'], ['deny', 's-2']]) {
    fake.step(stream, { id, name: 'send_mail', state: 'waiting' });
    fake.end(stream, 'waiting');
    await settle();
    fake.answer = false;
    if (act === 'review') { await frame.click(act); same(at(), frame.find('review'), 'the dialog was closed: the button is still there'); }
    fake.answer = true;
    await frame.click(act);
    same(at(), boxOf(frame), act);
  }
  fake.end(stream);
  await settle();
  await frame.click('answer-again');
  same(at(), boxOf(frame));
  fake.end((await fake.call('chat.running')).at(-1).stream);
  await settle();
  await frame.show('chat', 'new/as-ledger');
  await frame.click('say');
  same(at(), boxOf(frame));
  await frame.click('toggle-panel');
  const close = frame.doc.querySelector('.config header [data-act=toggle-panel]');
  close.focus();
  frame.doc.fire('click', close);
  await settle();
  assert.ok(at()?.closest('.head-acts'), 'the panel’s own Close button is gone');
  fake.end((await fake.call('chat.running')).at(-1).stream);
  await settle();
});
test('a double click on Send doesn’t stop the answer it began', async t => {
  const { fake, frame } = await open(t);
  await frame.write('And winter?');
  await frame.click('send');
  const stop = frame.find('stop');
  frame.doc.fire('click', stop, { detail: 2 });
  await settle();
  assert.equal(fake.asked('chat.stop').length, 0);
  frame.doc.fire('click', stop, { detail: 1 });
  await settle();
  assert.equal(fake.asked('chat.stop').length, 1);
});
test('a chat opened by something else closes the menu of the one before: nothing in it reaches the new one', async t => {
  const { fake, frame } = await open(t);
  for (const menu of ['head-menu', 'tools-menu', 'export-chat']) {
    await frame.show('chat', 'ch-1');
    await frame.click(menu);
    assert.notEqual(frame.menu(), '');
    await frame.show('chat', 'ch-2');
    assert.equal(frame.menu(), '', menu);
  }
  assert.equal(fake.asked('chat.clear').length, 0);
});

test('an answer stands under the question it was given to, also when that was changed since', async t => {
  const { fake, frame } = await open(t);
  const asks = () => frame.doc.querySelector('.msg.user .bubble').textContent;
  const change = async text => {
    await frame.click('edit-question');
    await frame.write(text);
    await frame.key('Enter');
  };
  const older = async to => { await frame.click('variant', { to }); return asks(); };
  await change('How did winter go?');
  assert.equal(asks(), 'How did winter go?');
  assert.equal(await older(0), 'How did autumn go?', 'at once, before CodeMie was read again');
  assert.ok(!frame.doc.querySelector('[data-act=edit-question]'));
  await frame.click('copy-question');
  assert.equal(frame.copied.at(-1), 'How did autumn go?');
  await endAll(fake);
  assert.equal(asks(), 'How did autumn go?');
  assert.ok(!frame.doc.querySelector('[data-act=edit-question]'), 'it would change the other one');
  await frame.show('chat', 'ch-2');
  await frame.show('chat', 'ch-1');
  assert.equal(asks(), 'How did autumn go?');
  assert.equal(await older(1), 'How did winter go?');
  await change('How did autumn go?');
  await endAll(fake);
  assert.equal(await older(1), 'How did winter go?');
  assert.equal(await older(0), 'How did autumn go?');
  assert.ok(frame.doc.querySelector('[data-act=edit-question]'), 'that is the question again');
  // An older Connect doesn't say it.
  for (const a of fake.data.chats[0].turns[0].answers) delete a.asked;
  await frame.show('chat', 'ch-2');
  await frame.show('chat', 'ch-1');
  assert.equal(asks(), 'How did autumn go?');
});
test('the answer to an older question is on screen: “Answer again” isn’t offered, and Up changes the newest question', async t => {
  // The first answer failed: its note offers the same.
  const { fake, frame } = await open(t, 'ch-1', { before: f => { Object.assign(f.data.chats[0].turns[0].answers[0], { state: 'error', error: { code: 'failed', message: 'Too many words' } }); } });
  assert.equal(frame.doc.querySelectorAll('[data-act=answer-again]').length, 2);
  await frame.click('edit-question');
  await frame.write('How did winter go?');
  await frame.key('Enter');
  await endAll(fake);
  const asks = () => frame.doc.querySelector('.msg.user .bubble').textContent;
  assert.ok(frame.doc.querySelector('[data-act=answer-again]'));
  await frame.click('variant', { to: 0 });
  assert.equal(asks(), 'How did autumn go?');
  assert.ok(!frame.doc.querySelector('[data-act=answer-again]'), 'it would ask the other one');
  boxOf(frame).focus();
  await frame.key('ArrowUp');
  assert.deepEqual([asks(), boxOf(frame).value], ['How did winter go?', 'How did winter go?']);
  await frame.key('Escape');
  // Another answer to the same question: both ask that one.
  await frame.click('answer-again');
  await endAll(fake);
  await frame.click('variant', { to: 1 });
  assert.ok(frame.doc.querySelector('[data-act=answer-again]'));
});
test('a cost that comes later is announced, and found once the chat’s totals are read', async t => {
  const { fake, frame } = await open(t, 'ch-1', { before: f => { Object.assign(f.data.chats[0].turns[0].answers[0], { cost: null, costPending: true }); } });
  assert.match(words(thread(frame)), /5 s · cost follows/);
  const read = fake.asked('chat.get').length;
  Object.assign(fake.data.chats[0].turns[0].answers[0], { cost: 0.04, costPending: false });
  await frame.click('toggle-panel');
  assert.equal(fake.asked('chat.get').length, read + 1);
  assert.match(words(thread(frame)), /5 s · \$0\.04/);
  await frame.click('toggle-panel');
  await frame.click('toggle-panel');
  assert.equal(fake.asked('chat.get').length, read + 1, 'nothing is still to come');
});
test('“What went wrong?” isn’t asked over another page', async t => {
  const { fake, frame } = await open(t);
  for (const leave of [() => frame.show('assistants'), () => frame.show('chat', 'ch-2'), () => frame.hide()]) {
    const held = fake.hold('chat.rate');
    await frame.click('rate', { mark: 'down' });
    await leave();
    held.release();
    await settle();
    same(frame.sheet, null);
    fake.data.chats[0].turns[0].answers[0].mark = null;
    await frame.show('chat', 'ch-1');
  }
  await frame.click('rate', { mark: 'down' });
  assert.match(frame.sheet.html, /What went wrong/);
});
