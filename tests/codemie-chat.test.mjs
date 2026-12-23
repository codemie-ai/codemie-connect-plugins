// The chat page: how an answer arrives, what is on screen when chats are changed quickly, approvals,
// variants, the list of chats and the menus. The message box has its own file.
import assert from 'node:assert/strict';
import test from 'node:test';
import { keepsToEnd } from '../plugins/codemie/ui/live.js';
import { byDay } from '../plugins/codemie/ui/rail.js';
import { take, unheard } from '../plugins/codemie/ui/stream.js';
import { answer, fakeCodemie, turn } from './helpers/fake-codemie.mjs';
import { openFrame, settle } from './helpers/fake-frame.mjs';

const HOSTILE = '<img src=x onerror="alert(1)">';
const words = html => html.replace(/<[^>]*>/g, ' ').replace(/&#39;/g, '’').replace(/\s+/g, ' ');
const news = more => ({ version: 1, epoch: 1, from: 0, text: '', steps: [], state: 'running', error: null, turn: null, ...more });
const step = (id, more = {}) => ({ id, parent: null, kind: 'tool', name: 'read_file', input: null, output: null, state: 'done', cut: false, ...more });
/** The page with a chat open. */
async function open(t, route = 'ch-1', opts = {}) {
  const fake = fakeCodemie(t, opts);
  opts.before?.(fake);
  const frame = await openFrame(t, { codemie: fake, settings: opts.settings });
  await frame.show('chat', route);
  return { fake, frame };
}
/** Sends `text` and gives the stream of its answer. */
async function send(fake, frame, text = 'And winter?') {
  await frame.write(text);
  await frame.key('Enter');
  return (await fake.call('chat.running')).at(-1).stream;
}
const thread = frame => frame.main.querySelector('.msgs').innerHTML;
/** The list of chats as it is on screen: it is drawn alone at times, so not always in `frame.html()`. */
const listed = frame => frame.main.querySelector('.rail').innerHTML;
const boxOf = frame => frame.doc.querySelector('.composer textarea');

// ---------------------------------------------------------------- the state of a stream
test('a stream: text is put in at “from”, counted as a string counts it', () => {
  const live = unheard();
  assert.ok(take(live, news({ text: 'Tide 🌊' }), true));
  assert.equal(live.text.length, 7);
  assert.ok(take(live, news({ version: 2, from: 7, text: ' at 14:20' })));
  assert.equal(live.text, 'Tide 🌊 at 14:20');
  assert.ok(take(live, news({ version: 3, epoch: 2, from: 0, text: 'Another text' })), 'a new epoch starts over');
  assert.deepEqual([live.text, live.epoch, live.version], ['Another text', 2, 3]);
  assert.equal(take(live, news({ version: 4, epoch: 2, from: 99, text: '!' })), false, 'a gap can’t be filled');
  assert.deepEqual([live.text, live.version], ['Another text', 3], 'and changes nothing');
});
test('a stream: a changed step takes its place, a new one comes last, the whole answer replaces both', () => {
  const live = unheard();
  take(live, news({ steps: [step('a', { state: 'running' }), step('b', { state: 'running' })] }), true);
  const before = live.steps;
  take(live, news({ version: 2, text: 'x' }));
  assert.equal(live.steps, before, 'no news of steps, the same list');
  take(live, news({ version: 3, from: 1, steps: [step('a', { output: '🌊' }), step('c')] }));
  assert.deepEqual(live.steps.map(s => [s.id, s.state, s.output]), [['a', 'done', '🌊'], ['b', 'running', null], ['c', 'done', null]]);
  assert.notEqual(live.steps, before);
  take(live, news({ version: 9, epoch: 4, text: 'All of it', steps: [step('d')], state: 'done' }), true);
  assert.deepEqual([live.text, live.steps.map(s => s.id), live.state], ['All of it', ['d'], 'done']);
});
test('the thread keeps to its end only while the reader is there', () => {
  const at = (top, height = 1000, view = 400) => ({ top, height, view });
  assert.equal(keepsToEnd(at(600), at(600), true), true);
  assert.equal(keepsToEnd(at(600), at(560), true), false, 'a small step up is a step away');
  assert.equal(keepsToEnd(at(300), at(320), false), false, 'further down, not at the end');
  assert.equal(keepsToEnd(at(300), at(550), false), true, 'near the end again');
  assert.equal(keepsToEnd(at(600), at(200, 600), true), true, 'the thread got shorter: nobody scrolled');
});

test('an answer arrives: only its article is drawn, once a frame, and it is kept when it ends', async t => {
  const { fake, frame } = await open(t);
  assert.match(thread(frame), /Better than <b>summer<\/b>/);
  const stream = await send(fake, frame);
  assert.deepEqual(fake.asked('chat.send'), [{ chat: 'ch-1', assistant: 'as-ledger', text: 'And winter?', files: [] }]);
  assert.match(thread(frame), /And winter\?.*Thinking…/s);
  const first = frame.main.querySelector('#cm-a-0');
  fake.write(stream, 'Colder.\n\nMuch ');
  await settle();
  const block = frame.main.querySelector('#cm-a-1 .md p');
  const draws = frame.draws;
  for (const more of ['colder ', 'than ', 'autumn.']) fake.write(stream, more);
  await settle();
  assert.equal(frame.draws, draws, 'the page isn’t drawn again for a token');
  assert.match(frame.main.querySelector('#cm-a-1').innerHTML, /<p>Colder\.<\/p>.*Much colder than autumn\./s);
  assert.equal(frame.main.querySelector('#cm-a-1 .md p'), block, 'a finished block stays the element it is');
  fake.write(stream, '\n\nAnd wetter.\n\nSo');
  await settle();
  assert.deepEqual(frame.main.querySelectorAll('#cm-a-1 .md p').map(p => p.textContent), ['Colder.', 'Much colder than autumn.', 'And wetter.', 'So'], 'each block once, as it is finished');
  fake.end(stream);
  const html = await settle().then(() => frame.html());
  assert.match(html, /cm-a-1.*Much colder than autumn\./s);
  assert.equal(frame.main.querySelector('#cm-a-0'), first);
  assert.equal(fake.waiting(stream), 0, 'nobody asks for an answer that ended');
  assert.doesNotMatch(html, /aria-busy="true"/);
});
test('an answer arrives: a screen reader hears that it is ready, not each word', async t => {
  const { fake, frame } = await open(t);
  const said = () => frame.doc.querySelector('.said').textContent;
  const stream = await send(fake, frame);
  fake.write(stream, 'Colder.');
  await settle();
  assert.equal(said(), '');
  fake.end(stream);
  await settle();
  assert.equal(said(), 'Ledger reader answered.');
  assert.equal(frame.doc.querySelectorAll('[aria-live]').length, 0);
});
test('one loop follows a stream, however often its chat is opened, and none a closed page', async t => {
  const { fake, frame } = await open(t);
  const stream = await send(fake, frame);
  assert.equal(fake.waiting(stream), 1);
  for (const id of ['ch-2', 'ch-1', 'ch-2', 'ch-1']) await frame.show('chat', id);
  assert.equal(fake.waiting(stream), 1);
  await frame.show('assistants');
  fake.write(stream, 'Colder.');
  await settle();
  assert.equal(fake.waiting(stream), 0, 'the question on its way was answered; no other follows');
  await frame.show('chat', 'ch-1');
  assert.equal(fake.waiting(stream), 1);
  assert.match(thread(frame), /Colder\./, 'what came meanwhile is there');
  fake.end(stream);
  await settle();
});
test('no news for 25 s: it is asked again, without a hurry', async t => {
  const { fake, frame } = await open(t);
  const stream = await send(fake, frame);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  fake.write(stream, 'Colder.');
  await settle();
  const asked = () => fake.asked('chat.next').length;
  const before = asked();
  fake.tick(stream);
  await settle();
  assert.equal(asked(), before);
  t.mock.timers.tick(1_000);
  await settle();
  assert.equal(asked(), before + 1);
  assert.deepEqual(fake.asked('chat.next').at(-1), { stream, after: 2, epoch: 1, length: 7 });
  fake.end(stream);
  await settle();
});
test('the network goes away for a while: the page says so, tries again and goes on', async t => {
  const { fake, frame } = await open(t);
  const stream = await send(fake, frame);
  fake.write(stream, 'Colder');
  await settle();
  t.mock.timers.enable({ apis: ['setTimeout'] });
  fake.fail('chat.next', 'offline');
  fake.write(stream, ' than');
  await settle();
  fake.write(stream, ' autumn');
  await settle();
  assert.match(words(thread(frame)), /can’t be followed just now/);
  const asked = () => fake.asked('chat.next').length;
  const before = asked();
  t.mock.timers.tick(999);
  await settle();
  assert.equal(asked(), before);
  t.mock.timers.tick(1);
  await settle();
  assert.equal(asked(), before + 1);
  t.mock.timers.tick(1_000);
  await settle();
  assert.equal(asked(), before + 1, 'the second wait is longer');
  fake.heal('chat.next');
  t.mock.timers.tick(1_000);
  await settle();
  assert.match(words(thread(frame)), /Colder than autumn/);
  assert.doesNotMatch(words(thread(frame)), /can’t be followed/);
  fake.end(stream);
  await settle();
});
test('Connect let the stream go: the chat is read, and shows what CodeMie has', async t => {
  const { fake, frame } = await open(t);
  const stream = await send(fake, frame);
  fake.write(stream, 'Colder');
  await settle();
  fake.data.chats[0].turns[1].answers.push(answer('Colder than autumn, as stored.'));
  const before = fake.asked('chat.get').length;
  fake.drop(stream);
  await settle();
  assert.equal(fake.asked('chat.get').length, before + 1);
  assert.match(words(frame.html()), /Colder than autumn, as stored\./);
  assert.doesNotMatch(frame.html(), /aria-busy="true"/);
});
test('CodeMie answers in a chat Connect has no stream of: it joins', async t => {
  const { fake, frame } = await open(t, 'ch-1', { before: f => { f.data.chats[0].busy = true; } });
  assert.deepEqual(fake.asked('chat.join'), [{ chat: 'ch-1' }]);
  const { stream } = (await fake.call('chat.running'))[0];
  assert.equal(fake.waiting(stream), 1);
  fake.write(stream, 'A late word.');
  fake.end(stream);
  await settle();
  assert.match(words(frame.html()), /A late word\./);
});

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
  assert.equal(frame.doc.querySelector('#cm-a-64'), last);
  assert.deepEqual(fake.asked('chat.get').at(-1), { chat: 'ch-1', before: 35 });
  await frame.click('earlier');
  assert.deepEqual(questions(), Array.from({ length: 65 }, (_, i) => i));
  assert.equal(frame.doc.querySelector('[data-act=earlier]'), null);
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
  assert.match(said, /One call waited for your OK/);
  assert.doesNotMatch(said, /Sent|Created/);
  assert.equal(frame.doc.querySelector('[data-act=review]'), null);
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
  assert.match(frame.notices.at(-1), /can’t open this/);
  assert.equal(frame.sheet, null);
  fake.heal('chat.rate');
  await frame.click('rate', { mark: 'down' });
  frame.doc.querySelector('.plug-sheet textarea').value = 'It missed two figures';
  await frame.click('send-comment');
  assert.deepEqual(fake.asked('chat.rate').at(-1), { chat: 'ch-1', turn: 0, answer: 0, mark: 'down', comment: 'It missed two figures' });
  assert.equal(frame.sheet, null);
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
  assert.equal(frame.doc.querySelector('[data-act=step-rest]'), null);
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
  assert.equal(frame.sheet, null, 'closed before it came: it stays closed');
});

// ---------------------------------------------------------------- the list of chats
test('the list: pinned, folders and days; a folder opens; more on request', async t => {
  const { fake, frame } = await open(t, 'new', { before: f => {
    for (let i = 0; i < 60; i += 1) f.data.chats.push({ ...f.data.chats[1], id: `ch-old-${i}`, name: `Old chat ${i}`, updated: '2025-01-01T09:00:00Z' });
  } });
  const rail = () => words(listed(frame));
  assert.match(rail(), /Pinned.*Autumn figures.*Folders.*Planning.*Low tide on Friday.*Older.*Old chat 0/);
  await frame.click('folder', { name: 'Planning' });
  assert.match(rail(), /Planning.*Autumn figures.*Older/);
  assert.doesNotMatch(rail(), /Old chat 59/);
  await frame.click('chats-more');
  assert.match(rail(), /Old chat 59/);
  assert.equal(frame.doc.querySelector('[data-act=chats-more]'), null);
  assert.deepEqual(fake.asked('chat.list').map(a => a.page), [0, 1]);
});
test('days: today, yesterday, a week, a month, older, and no date at all', () => {
  const now = new Date(2026, 11, 23, 10);
  const at = back => new Date(2026, 11, 23 - back, 9).toISOString();
  const chats = [0, 1, 3, 20, 90].map(b => ({ id: `d${b}`, updated: at(b) }));
  assert.deepEqual(byDay([...chats, { id: 'none', updated: null }], now).map(([label, list]) => [label, list.map(c => c.id)]),
    [['Today', ['d0']], ['Yesterday', ['d1']], ['Last 7 days', ['d3']], ['Last 30 days', ['d20']], ['Older', ['d90', 'none']]]);
});
test('search: here at once, in all chats from three letters on, and only the last question counts', async t => {
  const { fake, frame } = await open(t, 'new');
  fake.data.chats.push({ ...fake.data.chats[1], id: 'ch-far', name: 'Autumn leaves' });
  t.mock.timers.enable({ apis: ['setTimeout'] });
  await frame.type('find-chat', 'au');
  const rail = () => words(listed(frame));
  assert.match(rail(), /Autumn figures/);
  assert.equal(fake.asked('chat.search').length, 0);
  await frame.type('find-chat', 'aut');
  await frame.type('find-chat', 'autumn');
  assert.match(rail(), /Looking in all chats/);
  t.mock.timers.tick(300);
  await settle();
  assert.deepEqual(fake.asked('chat.search'), [{ query: 'autumn' }]);
  assert.match(rail(), /Autumn figures.*Autumn leaves/);
  await frame.type('find-chat', 'zzz');
  t.mock.timers.tick(300);
  await settle();
  assert.match(rail(), /No chat matches/);
});
test('a chat’s menu: pin, rename, move, a new folder, delete', async t => {
  const { fake, frame } = await open(t, 'ch-2');
  const chat = () => fake.data.chats.find(c => c.id === 'ch-2');
  await frame.click('chat-menu', { id: 'ch-2' });
  await frame.click('pin-chat');
  assert.equal(chat().pinned, true);
  await frame.click('chat-menu', { id: 'ch-2' });
  await frame.click('rename-chat');
  const field = frame.doc.querySelector('.plug-sheet input');
  field.value = 'Tides';
  field.focus();
  await frame.key('Enter');
  assert.equal(chat().name, 'Tides');
  assert.match(frame.html(), /<h1 class="cut" title="Tides">/);
  await frame.click('chat-menu', { id: 'ch-2' });
  await frame.click('move-chat');
  await frame.click('move-to', { name: 'Planning' });
  assert.equal(chat().folder, 'Planning');
  await frame.click('chat-menu', { id: 'ch-2' });
  await frame.click('move-chat');
  await frame.click('new-folder', { id: 'ch-2' });
  frame.doc.querySelector('.plug-sheet input').value = 'Sea';
  await frame.click('save-folder');
  assert.deepEqual([fake.data.folders, chat().folder], [['Planning', 'Sea'], 'Sea']);
  fake.fail('chat.pin', 'offline');
  await frame.click('chat-menu', { id: 'ch-2' });
  await frame.click('pin-chat');
  assert.match(frame.notices.at(-1), /Can’t reach/);
  assert.match(words(listed(frame)), /Pinned.*Tides/, 'refused: it is as before');
  fake.answer = false;
  await frame.click('chat-menu', { id: 'ch-2' });
  await frame.click('delete-chat');
  assert.ok(chat());
  fake.answer = true;
  await frame.click('chat-menu', { id: 'ch-2' });
  await frame.click('delete-chat');
  assert.equal(chat(), undefined);
  assert.equal(frame.went.at(-1), 'chat/new');
  assert.doesNotMatch(frame.html(), /Tides/);
});

// ---------------------------------------------------------------- the bar and the panel
test('the bar: what it used, files, share, export, clear', async t => {
  const files = [{ file: 'ZmlsZS0x', name: 'figures.csv', type: 'text/csv', picture: false }];
  const { fake, frame } = await open(t, 'ch-1', { before: f => { f.data.chats[0].turns = [turn(0, 'How did autumn go?', [answer('Well.', { files })], { files })]; } });
  await frame.click('usage');
  assert.match(words(frame.menu()), /Sent to the model 1 200 tokens Answers 300 tokens Cost \$0\.02/);
  await frame.click('chat-files');
  assert.equal(frame.doc.querySelectorAll('.pop [data-act=file]').length, 1, 'one file, however often it is named');
  await frame.click('export-chat');
  await frame.click('export-chat-as', { format: 'json' });
  assert.deepEqual([fake.asked('chat.export'), frame.notices.at(-1)], [[{ chat: 'ch-1', format: 'json' }], 'Saved as Autumn figures.json.']);
  await frame.click('export-answer');
  assert.equal(frame.doc.querySelectorAll('.pop [data-format=json]').length, 0);
  await frame.click('export-answer-as', { format: 'pdf' });
  assert.deepEqual(fake.asked('chat.export').at(-1), { chat: 'ch-1', format: 'pdf', turn: 0, answer: 0 });
  await frame.click('share-chat');
  await frame.click('copy-share');
  assert.deepEqual(frame.copied, ['https://codemie.example.com/share/ch-1']);
  await frame.key('Escape');
  await frame.click('head-menu');
  await frame.click('clear-chat');
  assert.match(words(thread(frame)), /no messages in this chat/);
  await frame.click('head-menu');
  await frame.click('new-with');
  assert.equal(frame.went.at(-1), 'chat/new/as-ledger');
});
test('the panel: what a tool asks first, and how much of the steps is shown', async t => {
  const { fake, frame } = await open(t, 'ch-1', { before: f => { f.data.chats[0].turns[0].answers[0].steps = [step('s-1')]; } });
  await frame.click('toggle-panel');
  assert.equal(frame.find('policy', { id: 'smart' }).getAttribute('aria-pressed'), 'true');
  fake.answer = false;
  await frame.click('policy', { id: 'auto' });
  assert.equal(frame.find('policy', { id: 'smart' }).getAttribute('aria-pressed'), 'true', 'Connect’s dialog was closed');
  fake.answer = true;
  await frame.click('policy', { id: 'ask' });
  assert.deepEqual(fake.asked('chat.policy').at(-1), { chat: 'ch-1', assistant: 'as-ledger', policy: 'ask' });
  assert.equal(frame.find('policy', { id: 'ask' }).getAttribute('aria-pressed'), 'true');
  assert.match(words(thread(frame)), /Read 1 file|Read a file/);
  await frame.click('level', { id: 'hidden' });
  assert.equal(frame.doc.querySelector('.steps'), null);
  await frame.click('level', { id: 'full' });
  assert.ok(frame.doc.querySelector('.steps .step-list'));
  await frame.show('chat', 'ch-2');
  assert.equal(frame.find('level', { id: 'summary' }).getAttribute('aria-pressed'), 'true', 'each chat has its own');
});
test('the panel: a fixed policy, and a CodeMie that can’t hold tools back, are said', async t => {
  const { frame } = await open(t, 'ch-1', { before: f => Object.assign(f.data.assistants[0], { policyLocked: true, policy: 'ask' }) });
  await frame.click('toggle-panel');
  assert.match(words(frame.html()), /Ask before every tool\. The author has fixed this/);
  assert.equal(frame.doc.querySelector('[data-act=policy]'), null);
  const other = await open(t, 'ch-1', { features: { approvals: false } });
  await other.frame.click('toggle-panel');
  assert.match(words(other.frame.html()), /they run without asking/);
});

// ---------------------------------------------------------------- rarer ways it goes
test('looking for answers in other chats: one timer, however quickly chats are opened', async t => {
  const { fake, frame } = await open(t);
  const stream = await send(fake, frame);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const held = [fake.hold('chat.running'), fake.hold('chat.running')];
  await frame.show('chat', 'ch-2');
  await frame.show('chat', 'new');
  held[0].release();
  held[1].release();
  await settle();
  const before = fake.asked('chat.running').length;
  t.mock.timers.tick(4_000);
  await settle();
  assert.equal(fake.asked('chat.running').length, before + 1);
  frame.doc.hidden = true;
  t.mock.timers.tick(4_000);
  await settle();
  const looked = fake.asked('chat.running').length;
  t.mock.timers.tick(60_000);
  await settle();
  assert.equal(fake.asked('chat.running').length, looked, 'nobody asks while the window is hidden');
  frame.doc.hidden = false;
  frame.doc.fire('visibilitychange');
  await settle();
  assert.equal(fake.asked('chat.running').length, looked + 1);
  fake.end(stream);
  await settle();
});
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
test('a chat named later: the bar and the list say the same', async t => {
  const { fake, frame } = await open(t, 'new/as-ledger');
  const stream = await send(fake, frame, 'How was the winter in the harbor?');
  const title = () => frame.doc.querySelector('h1').textContent;
  assert.equal(title(), 'How was the winter in the harbor?');
  fake.data.chats[0].name = 'Harbor winter';
  fake.end(stream);
  await settle();
  frame.html();
  assert.equal(title(), 'Harbor winter');
  assert.match(words(listed(frame)), /Harbor winter/);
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
