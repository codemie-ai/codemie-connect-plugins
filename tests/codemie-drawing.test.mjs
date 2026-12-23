// How much of the chat page is drawn, and when: a chat with many steps, a long answer that arrives, and
// the reader's place while the page around it changes.
import assert from 'node:assert/strict';
import test from 'node:test';
import { endAll, open, send, step, words } from './helpers/chat-page.mjs';
import { answer, turn } from './helpers/fake-codemie.mjs';
import { settle } from './helpers/fake-frame.mjs';
import { same } from './helpers/same.mjs';

const steps = n => [step(`s-${n}-1`, { output: `First of ${n}` }), step(`s-${n}-2`, { name: 'send_mail', output: `Second of ${n}` })];
/** A chat of `n` turns whose answers did two things each. */
const long = n => f => { f.data.chats[0].turns = Array.from({ length: n }, (_, i) => turn(i, `Question ${i}.`, [answer(`Answer ${i}.`, { steps: steps(i) })])); };
const bodies = (frame, n) => frame.doc.querySelectorAll(`#cm-a-${n} .step-body`).length;
const rowOf = (frame, n) => frame.doc.querySelector(`#cm-a-${n} .step-row`);
const press = async el => { el.focus(); el.click(); await settle(); };

test('at the level Full the newest answers show every step; an older one is a line that opens fully', async t => {
  const { fake, frame } = await open(t, 'ch-1', { settings: { steps: 'full' }, before: long(6) });
  assert.deepEqual([0, 1, 2, 3, 4, 5].map(n => bodies(frame, n)), [0, 0, 0, 2, 2, 2]);
  assert.match(words(frame.doc.querySelector('#cm-a-0 .did').innerHTML), /Read a file, sent mail/i);
  await press(rowOf(frame, 0));
  assert.equal(bodies(frame, 0), 2, 'one press shows all of it');
  await press(rowOf(frame, 0));
  assert.equal(bodies(frame, 0), 0);
  // A new answer makes one of them older. What was folded by hand doesn't open for that.
  await press(rowOf(frame, 3));
  await press(rowOf(frame, 0));
  assert.equal(bodies(frame, 3), 0);
  await send(fake, frame);
  await endAll(fake);
  assert.deepEqual([0, 3, 4, 5].map(n => bodies(frame, n)), [2, 0, 2, 2]);
  frame.html();
});

test('a row of steps opens: only its answer’s steps are drawn', async t => {
  const { frame } = await open(t, 'ch-1', { before: long(3) });
  const { draws } = frame;
  await press(rowOf(frame, 1));
  assert.match(words(frame.doc.querySelector('#cm-a-1 .did').innerHTML), /Read a file.*Sent mail/i);
  assert.equal(rowOf(frame, 1).getAttribute('aria-expanded'), 'true');
  same(frame.doc.activeElement, rowOf(frame, 1), 'the keyboard stays on the row');
  await press(frame.doc.querySelectorAll('#cm-a-1 .step-row')[1]);
  assert.equal(bodies(frame, 1), 1);
  assert.equal(frame.draws, draws, 'not the page');
  frame.html();
});

test('the panel opens: the page is drawn once, and what comes later only beside the thread', async t => {
  const { fake, frame } = await open(t, 'ch-1', { before: long(3) });
  const gates = ['models.list', 'models.list'].map(op => fake.hold(op));
  const { draws } = frame;
  await frame.click('toggle-panel');
  assert.equal(frame.draws, draws + 1);
  for (const gate of gates) gate.release();
  await settle();
  assert.equal(frame.draws, draws + 1);
  assert.match(words(frame.doc.querySelector('.config').innerHTML), /Make images/, 'the models are there');
  frame.html();
});

test('what a chat has used is read again only when something was answered since', async t => {
  const { fake, frame } = await open(t);
  const reads = () => fake.asked('chat.get').length;
  const before = reads();
  await frame.click('toggle-panel');
  await frame.click('usage');
  assert.match(words(frame.menu()), /Sent to the model 1 200 tokens/);
  assert.equal(reads(), before, 'they came with the chat');
  await frame.key('Escape');
  await frame.click('toggle-panel', { act: 'toggle-panel' });
  await send(fake, frame);
  await endAll(fake);
  assert.equal(reads(), before);
  await frame.click('usage');
  assert.equal(reads(), before + 1);
  await frame.key('Escape');
  await frame.click('toggle-panel');
  await frame.click('usage');
  assert.equal(reads(), before + 1);
  await frame.key('Escape');
  // The panel is open: it shows what the next answer used at once.
  await send(fake, frame, 'And spring?');
  await endAll(fake);
  assert.equal(reads(), before + 2);
});

test('the panel comes and goes: the message at the top of the thread stays where the reader has it', async t => {
  const { frame } = await open(t, 'ch-1', { before: long(4) });
  const el = frame.doc.querySelector('.msgs');
  // Each message is so high; narrower beside the panel, it takes twice the height.
  const height = () => (frame.doc.querySelector('.config') ? 400 : 200);
  const all = () => frame.doc.querySelectorAll('.msgs .msg');
  all().forEach((m, i) => { m.getBoundingClientRect = () => ({ top: i * height() - el.scrollTop, bottom: (i + 1) * height() - el.scrollTop }); });
  Object.defineProperty(el, 'scrollHeight', { get: () => all().length * height() });
  el.clientHeight = 300;
  const scroll = top => { el.scrollTop = top; frame.doc.fire('scroll', el); };
  scroll(1300);
  scroll(650);
  await frame.click('toggle-panel');
  assert.equal(el.scrollTop, 1250, 'the fourth message, 50 of it out of sight');
  await frame.click('toggle-panel', { act: 'toggle-panel' });
  assert.equal(el.scrollTop, 650);
  scroll(1300);
  await frame.click('toggle-panel');
  assert.equal(el.scrollTop, 3200, 'at its end the thread keeps to that');
});

/** Frames and a clock by hand, and a page whose drawing takes `cost` ms. */
function clock(t) {
  const time = { now: 1000, cost: 0, frames: [], timers: [] };
  const { requestAnimationFrame, setTimeout: later } = globalThis;
  t.mock.method(performance, 'now', () => time.now);
  globalThis.requestAnimationFrame = fn => time.frames.push(fn);
  globalThis.setTimeout = (fn, ms, ...more) => { if (!time.on) return later(fn, ms, ...more); time.timers.push([fn, time.now + ms]); return time.timers.length; };
  t.after(() => Object.assign(globalThis, { requestAnimationFrame, setTimeout: later }));
  /** The next frame, `ms` later. */
  time.frame = async (ms = 16) => {
    time.now += ms;
    for (const due of time.timers.filter(x => x[1] <= time.now)) { time.timers.splice(time.timers.indexOf(due), 1); due[0](); }
    for (const fn of time.frames.splice(0)) fn();
    await settle();
  };
  return time;
}

test('an answer that takes long to draw is drawn less often while it arrives, and at once when it ends', async t => {
  const { fake, frame } = await open(t);
  const time = clock(t);
  const stream = await send(fake, frame);
  await time.frame();
  const text = () => words(frame.doc.querySelector('#cm-a-1 .answer').innerHTML).trim();
  const el = frame.doc.querySelector('.msgs');
  // The page is measured after each drawing: there its time goes by.
  Object.defineProperty(el, 'scrollHeight', { get: () => { time.now += time.cost; return 0; } });
  time.on = true;
  const more = async word => { fake.write(stream, word); await settle(); };
  await more('One');
  await more(' two');
  assert.equal(time.frames.length, 1, 'one drawing for all that came since the last');
  await time.frame();
  assert.equal(text(), 'One two');
  await more(' three');
  await time.frame();
  assert.equal(text(), 'One two three', 'a quick one is drawn with each frame');
  time.cost = 20;
  await more(' four');
  await time.frame();
  assert.equal(text(), 'One two three four');
  await more(' five');
  await time.frame();
  await more(' six');
  await time.frame();
  assert.equal(text(), 'One two three four', 'it has cost much: not with the next frames');
  await time.frame(100);
  await time.frame();
  assert.equal(text(), 'One two three four', 'it was measured twice, 40 ms: 200 ms of rest');
  await time.frame(70);
  await time.frame();
  assert.equal(text(), 'One two three four five six');
  await more(' seven');
  fake.end(stream);
  await settle();
  assert.equal(text(), 'One two three four five six seven', 'the end doesn’t wait');
  time.on = false;
});

test('scrolled up while an answer runs: a button leads to its end, as long as there is something below', async t => {
  const { fake, frame } = await open(t);
  const el = frame.doc.querySelector('.msgs');
  const isThere = () => !!frame.doc.querySelector('[data-act=newest]');
  const scroll = top => { el.scrollTop = top; frame.doc.fire('scroll', el); };
  Object.assign(el, { scrollHeight: 1000, clientHeight: 400 });
  scroll(600);
  scroll(300);
  assert.ok(!isThere(), 'nothing is being written');
  const stream = await send(fake, frame);
  assert.ok(!isThere(), 'at the end');
  scroll(200);
  assert.ok(isThere());
  frame.html();
  el.scrollHeight = 1600;
  fake.write(stream, 'Colder.');
  await settle();
  assert.equal(el.scrollTop, 200);
  await frame.click('newest');
  assert.equal(el.scrollTop, 1600);
  assert.ok(!isThere());
  assert.ok(frame.doc.activeElement.matches('.composer textarea'), 'the keyboard goes on in the message box');
  scroll(200);
  assert.ok(isThere());
  fake.end(stream);
  await settle();
  assert.ok(!isThere(), 'the answer is all there');
  frame.html();
});
/** An answer with six steps is being written, and the reader is up in it. A row of steps is 40 high; under
 *  the steps, each paragraph is 100 high. */
async function reading(t) {
  const { fake, frame } = await open(t);
  const stream = await send(fake, frame);
  for (let i = 0; i < 6; i += 1) fake.step(stream, step(`s-${i}`, { name: i % 2 ? 'send_mail' : 'read_file' }));
  for (const words of ['Colder.', '\n\nMuch colder.\n\n', 'And colder.']) { fake.write(stream, words); await settle(); }
  const el = frame.doc.querySelector('.msgs');
  const said = frame.doc.querySelectorAll('.msg.bot').at(-1);
  const all = selector => said.querySelectorAll(selector);
  /** From the top of the first row or paragraph in `node` to the end of its last one. */
  const place = node => {
    const [rows, texts] = [all('.step-row'), all('.answer p')];
    const parts = [...rows.map((x, i) => [x, 300 + i * 40, 40]), ...texts.map((x, i) => [x, 300 + rows.length * 40 + i * 100, 100])].filter(([x]) => node.contains(x));
    return parts.length && said.contains(node) ? [parts[0][1], parts.at(-1)[1] + parts.at(-1)[2]] : [el.scrollTop, el.scrollTop];
  };
  t.mock.method(Object.getPrototypeOf(el), 'getBoundingClientRect', function rect() {
    const [top, bottom] = place(this);
    return { top: top - el.scrollTop, bottom: bottom - el.scrollTop };
  });
  Object.assign(el, { scrollHeight: 2000, clientHeight: 300 });
  const scroll = top => { el.scrollTop = top; frame.doc.fire('scroll', el); };
  scroll(1700);
  assert.equal(all('.step-row').length, 6);
  return { el, all, scroll, end: async () => { fake.end(stream); await settle(); assert.equal(all('.step-row').length, 1); } };
}
test('an answer ends while the reader is up in it: its steps fold, and what they read stays where it is', async t => {
  const { el, all, scroll, end } = await reading(t);
  assert.deepEqual([all('.answer p').length, all('.answer .now p').length], [3, 2]);
  // 50 of the first paragraph is out of sight.
  scroll(590);
  await end();
  assert.equal(el.scrollTop, 390);
});
test('the same in what is still being written: it is drawn anew among the finished blocks', async t => {
  const { el, all, scroll, end } = await reading(t);
  scroll(790);
  await end();
  assert.equal(all('.answer .now p').length, 0);
  assert.equal(el.scrollTop, 590);
});
test('an answer ends while a step is the first thing in view: the text under the steps stays where it is', async t => {
  // At the first of six rows, and at the fifth.
  for (const top of [310, 470]) {
    const { el, scroll, end } = await reading(t);
    scroll(top);
    await end();
    assert.equal(el.scrollTop, top - 200, String(top));
    t.mock.restoreAll();
  }
});
test('an answer ends while only its steps are in view: they fold, and the thread doesn’t jump', async t => {
  const { el, scroll, end } = await reading(t);
  el.clientHeight = 60;
  scroll(470);
  await end();
  assert.equal(el.scrollTop, 470);
});
