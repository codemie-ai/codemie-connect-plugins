// Return in the menus of the CodeMie plugin: what it picks in a search, before the answer is in and
// after, and what a Return that is held down does.
import test from 'node:test';
import assert from 'node:assert/strict';
import { S } from '../plugins/codemie/ui/kit.js';
import { picksOf } from '../plugins/codemie/ui/unsent.js';
import { settle } from './helpers/fake-frame.mjs';
import { analytics, wait, words } from './helpers/analytics-page.mjs';
import { open as openChat, send } from './helpers/chat-page.mjs';
import { at, cards, press, start } from './helpers/keyboard.mjs';
import { same } from './helpers/same.mjs';

// ---------------------------------------------------------------- Return in a menu's search
/** Each menu with a search: how it opens, what it finds for whom, and what is chosen. */
const MENUS = {
  async 'projects of Assistants'(t) {
    const { frame, codemie } = await start(t, { role: 'admin' });
    await frame.show('assistants');
    await frame.click('pick-project', { page: 'assistants' });
    return { frame, codemie, input: 'find-project', op: 'projects.search', chosen: () => S.assistants.project || 'none', right: 'orchard', some: 'or', failing: 'harb', closes: true };
  },
  async 'projects of Analytics'(t) {
    const { frame, codemie } = await analytics(t);
    await frame.click('an-choose', { kind: 'projects' });
    return { frame, codemie, input: 'an-look', op: 'projects.search', chosen: () => S.analytics.filter.projects.map(p => p.id).join() || 'none', right: 'orchard', some: 'or', failing: 'harb' };
  },
  async 'the assistant that answers'(t) {
    const { frame, fake } = await openChat(t);
    await frame.write('@');
    return { frame, codemie: fake, input: 'find-pick', op: 'assistants.list', chosen: () => /(\S+ \S+) answers this message/.exec(words(frame.html()))?.[1] ?? 'none', right: 'Tide planner', q: 'tide', closes: true };
  },
};
for (const [name, open] of Object.entries(MENUS)) {
  test(`Return before the answer waits for it: ${name}`, async t => {
    const { frame, codemie, input, op, chosen, right, q = 'orch', failing = 'tidez', closes } = await open(t);
    const typed = async text => { await frame.type(input, text); await frame.key('Enter'); };
    const answer = async held => { held.release(); await settle(); };

    // Forgotten: typed on, a click, another key, a failure.
    let held = codemie.hold(op);
    await typed(q.slice(0, -1));
    assert.equal(chosen(), 'none', 'nothing is known yet');
    await frame.type(input, q);
    await answer(held);
    await wait(280);
    await settle();
    assert.match(words(frame.menu()).toLowerCase(), new RegExp(right.toLowerCase()));
    assert.equal(chosen(), 'none', 'typed on');
    for (const [how, less, act] of [['a click', q.slice(0, -1), () => frame.doc.fire('click', frame.doc.querySelector('.pop'))], ['an arrow', q.slice(0, -2), () => frame.key('ArrowUp')]]) {
      held = codemie.hold(op);
      await typed(less);
      await act();
      await answer(held);
      assert.equal(chosen(), 'none', how);
    }
    codemie.fail(op, 'offline');
    await typed(failing);
    await settle();
    await frame.key('Enter');
    codemie.heal(op);
    assert.equal(chosen(), 'none', 'a search that failed');
    assert.notEqual(frame.menu(), '');

    held = codemie.hold(op);
    await typed(q);
    const asked = codemie.asked(op).length;
    await frame.key('Enter');
    assert.equal(codemie.asked(op).length, asked, 'one question is enough');
    await answer(held);
    assert.equal(chosen(), right);
    assert.equal(frame.menu() === '', !!closes);
  });
  test(`Escape forgets a Return that waits: ${name}`, async t => {
    const { frame, codemie, input, op, chosen, q = 'orch' } = await open(t);
    const held = codemie.hold(op);
    await frame.type(input, q);
    await frame.key('Enter');
    await frame.key('Escape');
    held.release();
    await settle();
    assert.deepEqual([frame.menu(), chosen()], ['', 'none']);
  });
}

test('Return never picks a person of the search before', async t => {
  const { frame, codemie } = await analytics(t);
  codemie.data.people = [{ id: 'u-1', name: 'Dan Ortega', email: null }, { id: 'u-2', name: 'Dana Ruiz', email: null }];
  const chosen = () => S.analytics.filter.people.map(p => p.name);
  await frame.click('an-choose', { kind: 'people' });
  await frame.type('an-look', 'dan');
  await wait(280);
  await settle();
  assert.match(words(frame.menu()), /Dan Ortega.*Dana Ruiz/);
  const held = codemie.hold('analytics.people');
  await frame.type('an-look', 'dana');
  codemie.data.people = [{ id: 'u-9', name: 'Dana Ames', email: null }];
  await frame.key('Enter');
  assert.deepEqual(chosen(), []);
  held.release();
  await settle();
  assert.deepEqual(chosen(), ['Dana Ames']);
});

test('Return adds the first row that isn’t chosen yet, and takes no choice back', async t => {
  const { frame, codemie } = await analytics(t);
  codemie.data.people = [{ id: 'u-1', name: 'Dana Ortega', email: null }, { id: 'u-2', name: 'Dana Ruiz', email: null }];
  const chosen = () => S.analytics.filter.people.map(p => p.name);
  await frame.click('an-choose', { kind: 'people' });
  await frame.type('an-look', 'dana');
  const steps = [];
  for (let i = 0; i < 3; i += 1) { await frame.key('Enter'); steps.push(chosen().join()); }
  assert.deepEqual(steps, ['Dana Ortega', 'Dana Ortega,Dana Ruiz', 'Dana Ortega,Dana Ruiz']);

  // Where only one can be chosen, the same one again is an answer.
  const chat = (await openChat(t)).frame;
  for (const time of ['chosen', 'chosen again']) {
    await chat.click('open-picker', { kind: 'model' });
    await chat.type('find-pick', 'deep');
    await chat.key('Enter');
    assert.deepEqual([chat.menu(), picksOf().model], ['', 'deep'], time);
  }
});

test('Return with nothing typed picks only in the menus that @ and / opened', async t => {
  const { frame } = await openChat(t);
  await frame.click('open-picker', { kind: 'skill' });
  await frame.key('Enter');
  assert.deepEqual(frame.doc.querySelectorAll('.pop [aria-checked=true]').length, 0);
  assert.notEqual(frame.menu(), '');
  await frame.key('Escape');
  await frame.write('/');
  await frame.key('Enter');
  assert.equal(frame.menu(), '');
  assert.match(words(frame.html()), /Skills 1/);
  await frame.write('Ask @');
  await frame.key('Enter');
  assert.deepEqual([frame.menu(), at(frame), frame.doc.activeElement.value], ['', 'draft', 'Ask ']);
});

test('Return after “Try again” in a picker waits for the new answer', async t => {
  const { fake, frame } = await openChat(t);
  fake.fail('skills.list', 'offline');
  await frame.write('/');
  assert.match(words(frame.menu()), /Can’t reach/);
  await frame.key('Enter');
  fake.heal('skills.list');
  const held = fake.hold('skills.list');
  await press(frame, 'pick-again');
  assert.equal(at(frame), 'find-pick');
  await frame.key('Enter');
  assert.notEqual(frame.menu(), '');
  held.release();
  await settle();
  assert.equal(frame.menu(), '');
  assert.match(words(frame.html()), /Skills 1/);
});

test('Return in the menu of models waits for the list itself', async t => {
  const { fake, frame } = await openChat(t);
  const held = fake.hold('models.list');
  await frame.click('open-picker', { kind: 'model' });
  await frame.type('find-pick', 'deep');
  await frame.key('Enter');
  assert.notEqual(frame.menu(), '');
  held.release();
  await settle();
  assert.deepEqual([frame.menu(), picksOf().model], ['', 'deep']);
});

test('Return held down does one thing: the button under the closed menu isn’t pressed', async t => {
  const { frame, codemie } = await start(t, { role: 'admin' });
  await frame.show('assistants');
  await frame.click('pick-project', { page: 'assistants' });
  await frame.type('find-project', 'orch');
  await wait(280);
  await settle();
  const first = await frame.key('Enter');
  assert.deepEqual([frame.menu(), S.assistants.project, first.defaultPrevented], ['', 'orchard', true]);
  same(frame.doc.activeElement, frame.find('pick-project'));
  assert.equal((await frame.key('Enter', { repeat: true })).defaultPrevented, true, 'still held');
  assert.equal((await frame.key('Enter')).defaultPrevented, false, 'pressed anew');
  assert.equal((await frame.key('Enter', { repeat: true })).defaultPrevented, false, 'no menu began this one');

  // A row that has the focus is pressed by the browser; the menu closes under the same key.
  await frame.click('pick-project', { page: 'assistants' });
  await frame.key('ArrowDown');
  assert.equal((await frame.key('Enter')).defaultPrevented, false);
  await frame.click('project', { name: 'harbor' });
  assert.equal((await frame.key('Enter', { repeat: true })).defaultPrevented, true);
  // And a menu that a held Return opened isn’t used by it.
  await frame.key('Enter');
  await frame.click('pick-project', { page: 'assistants' });
  assert.equal((await frame.key('Enter', { repeat: true })).defaultPrevented, true);
  assert.notEqual(frame.menu(), '');
  assert.ok(codemie.asked('assistants.list').length > 1);
});

test('Return held down in a menu does one thing: no second row, no choice taken back, no message sent', async t => {
  const { fake, frame } = await openChat(t);
  const again = async () => assert.equal((await frame.key('Enter', { repeat: true })).defaultPrevented, true);
  await frame.click('open-picker', { kind: 'skill' });
  await frame.type('find-pick', 'i');
  await wait(280);
  await settle();
  assert.equal(frame.doc.querySelectorAll('.pop .menu-item').length, 2);
  await frame.key('Enter');
  await again();
  assert.deepEqual(picksOf().skills.map(x => x.id), ['sk-digest']);
  await frame.key('ArrowDown');
  await frame.key('Enter');
  frame.doc.activeElement.click();
  await settle();
  assert.deepEqual(picksOf().skills, []);
  await again();
  await frame.key('Escape');

  // The keyboard goes from the field of the menu to the message box.
  await frame.write('How high? @');
  await frame.type('find-pick', 'tide');
  await wait(280);
  await settle();
  await frame.key('Enter');
  assert.deepEqual([frame.menu(), at(frame)], ['', 'draft']);
  await again();
  assert.equal(fake.asked('chat.send').length, 0);
});

test('a Return that waits is forgotten once the mouse or the keyboard goes to a row', async t => {
  for (const [name, open] of Object.entries(MENUS)) {
    for (const [how, go] of [['the keyboard', row => row.focus()], ['the mouse', (row, frame) => frame.doc.fire('mousedown', row)], ['the mouse, on the menu’s edge', (row, frame) => frame.doc.fire('mousedown', frame.doc.querySelector('.pop'))]]) {
      const { frame, codemie, input, op, chosen, some = 'tide' } = await open(t);
      const held = codemie.hold(op);
      await frame.type(input, some);
      await frame.key('Enter');
      go(frame.doc.querySelector('.pop .menu-item'), frame);
      held.release();
      await settle();
      assert.equal(chosen(), 'none', `${name}: ${how}`);
      assert.notEqual(frame.menu(), '', `${name}: ${how}`);
    }
  }
});

test('Return that closes a picker while a row has the focus, in a window that isn’t in front', async t => {
  const { fake, frame } = await openChat(t);
  await frame.write('@');
  const held = fake.hold('assistants.list');
  await frame.type('find-pick', 'tide');
  await frame.key('Enter');
  // A browser tells of no focus then.
  frame.doc.hasFocus = () => false;
  frame.doc.focused = frame.doc.querySelector('.pop .menu-item');
  held.release();
  await settle();
  assert.equal(frame.menu(), '');
  assert.match(words(frame.html()), /Tide planner answers this message/);
});

test('Return held down on a “Show more” doesn’t press what the keyboard goes on to', async t => {
  const { frame } = await cards(t, 60);
  const down = (more = {}) => frame.key('Enter', more);
  const more = async () => { const event = await down(); if (!event.defaultPrevented) { frame.doc.activeElement.click(); await settle(); } };
  frame.find('more').focus();
  await more();
  assert.equal(at(frame), 'Show more');
  assert.equal((await down({ repeat: true })).defaultPrevented, false, 'the same button');
  await more();
  assert.equal(at(frame), 'Helper 48');
  assert.equal((await down({ repeat: true })).defaultPrevented, true);
  assert.equal((await down({ repeat: true })).defaultPrevented, true, 'as long as it is down');
  assert.equal((await down()).defaultPrevented, false, 'pressed anew');
});

test('Return held down on a name in a table doesn’t open the filter that it set', async t => {
  const { frame } = await analytics(t);
  const name = frame.doc.querySelector('[data-act=an-only]');
  name.focus();
  await frame.key('Enter');
  name.click();
  await settle();
  assert.equal(frame.doc.activeElement.dataset.act, 'an-choose');
  assert.equal((await frame.key('Enter', { repeat: true })).defaultPrevented, true);
});

test('a Return that was down already when the keyboard came into the page presses nothing', async t => {
  const { frame } = await cards(t, 3);
  frame.doc.querySelector('.card-title').focus();
  assert.equal((await frame.key('Enter', { repeat: true })).defaultPrevented, true);
  assert.equal((await frame.key('Enter')).defaultPrevented, false, 'pressed anew');
});

test('Return held down on a button that becomes another one', async t => {
  const { fake, frame } = await openChat(t);
  await send(fake, frame);
  const go = frame.find('stop');
  go.focus();
  await frame.key('Enter');
  go.click();
  await settle();
  assert.equal(go.dataset.act, 'send', 'drawn in the same element');
  assert.equal((await frame.key('Enter', { repeat: true })).defaultPrevented, true);
});
