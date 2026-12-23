// Where the keyboard is after a button went with its own click, and what Return in a menu's search
// picks: on every page of the CodeMie plugin alike.
import test from 'node:test';
import assert from 'node:assert/strict';
import { go, redraw, S } from '../plugins/codemie/ui/kit.js';
import { picksOf } from '../plugins/codemie/ui/unsent.js';
import { fakeCodemie } from './helpers/fake-codemie.mjs';
import { openFrame, settle } from './helpers/fake-frame.mjs';
import { analytics, wait, words } from './helpers/analytics-page.mjs';
import { open as openChat } from './helpers/chat-page.mjs';

const start = async (t, opts) => { const codemie = fakeCodemie(t, opts); return { codemie, frame: await openFrame(t, { codemie }) }; };
/** What has the focus: its words, or its field's name. */
const at = frame => { const el = frame.doc.activeElement; return el === frame.doc.body ? 'nothing' : el.dataset.input ?? el.textContent.trim(); };
/** A button pressed with the keyboard. */
const press = async (frame, act, data = {}) => { const el = frame.find(act, data); el.focus(); el.click(); await settle(); };
/** A click on empty space. */
const away = frame => { frame.doc.focused = null; frame.doc.fire('mousedown', frame.main); frame.doc.fire('click', frame.main); };
/** A mouse click as Safari does it: the button doesn't get the focus. */
const point = async (frame, act, data = {}) => { const el = frame.find(act, data); frame.doc.focused = null; frame.doc.fire('mousedown', el); frame.doc.fire('click', el); await settle(); };
const again = async () => { redraw(); await settle(); };
/** The page of assistants with `n` of them; CodeMie gives 24 at a time. */
async function cards(t, n) {
  const { codemie, frame } = await start(t);
  codemie.data.assistants = Array.from({ length: n }, (_, i) => ({ ...codemie.data.assistants[1], id: `as-${i}`, name: `Helper ${i}` }));
  await frame.show('assistants');
  return { codemie, frame };
}
/** The chat page with `n` chats, 50 at a time; `day(i)`: when each was used. */
const chats = (t, n, day = () => null) => openChat(t, 'ch-1', { before: f => { const [one] = f.data.chats; f.data.chats = Array.from({ length: n }, (_, i) => ({ ...one, id: `ch-${i}`, name: `Chat ${i}`, folder: null, pinned: false, ...(day(i) ? { updated: day(i) } : {}) })); } });

// ---------------------------------------------------------------- who moved on
test('“Show more” takes the keyboard from nobody who moved on', async t => {
  const { frame, codemie } = await cards(t, 60);
  const late = async meanwhile => {
    const held = codemie.hold('assistants.list');
    await press(frame, 'more');
    await meanwhile();
    held.release();
    await settle();
    await again();
    return at(frame);
  };
  assert.equal(await late(() => { frame.doc.focused = null; }), 'nothing', 'the button is still there');
  assert.equal(frame.doc.querySelectorAll('.card').length, 48);
  assert.equal(await late(() => away(frame)), 'nothing', 'the button went, after the click on empty space');
  assert.equal(frame.doc.querySelectorAll('.card').length, 60);

  const second = await cards(t, 60);
  await press(second.frame, 'more');
  assert.equal(at(second.frame), 'Show more', 'the keyboard once');
  await point(second.frame, 'more');
  await again();
  assert.equal(second.frame.doc.querySelectorAll('.card').length, 60);
  assert.equal(at(second.frame), 'nothing', 'then the mouse, in Safari');

  const third = await cards(t, 30);
  third.codemie.fail('assistants.list', 'offline');
  await press(third.frame, 'more');
  third.codemie.heal('assistants.list');
  await point(third.frame, 'more');
  assert.equal(third.frame.doc.querySelectorAll('.card').length, 30);
  assert.equal(at(third.frame), 'nothing', 'the mouse in Safari, on a button that is drawn anew at once');

  const fourth = await cards(t, 30);
  const held = fourth.codemie.hold('assistants.list');
  await press(fourth.frame, 'more');
  fourth.frame.doc.querySelector('[data-input=find]').focus();
  fourth.frame.doc.focused = null;
  held.release();
  await settle();
  assert.equal(at(fourth.frame), 'nothing', 'went on to the search, and left it');
});

test('the title takes the keyboard from nobody who moved on', async t => {
  const { frame, codemie } = await start(t);
  await frame.show('assistants');
  for (const leave of [() => away(frame), () => { frame.doc.focused = null; }]) {
    frame.doc.querySelector('[data-input=find]').focus();
    go('assistants');
    await settle();
    assert.equal(at(frame), 'find', 'what is still there keeps it');
    leave();
    await again();
    assert.equal(at(frame), 'nothing');
  }
  frame.doc.querySelector('[data-input=find]').focus();
  go('assistants');
  await settle();
  await frame.section();
  assert.equal(at(frame), 'nothing', 'another page came by itself');
  const held = codemie.hold('skills.get');
  await frame.show('skills', 'sk-digest');
  away(frame);
  held.release();
  await settle();
  assert.match(words(frame.html()), /meeting-digest/);
  assert.equal(at(frame), 'nothing', 'a page that came late');
});

test('a button that goes while another window has the focus steals it from none', async t => {
  const { frame, codemie } = await cards(t, 30);
  const held = codemie.hold('assistants.list');
  await press(frame, 'more');
  frame.doc.hasFocus = () => false;
  held.release();
  await settle();
  assert.equal(at(frame), 'nothing');
  frame.doc.hasFocus = () => true;
  await again();
  assert.equal(at(frame), 'Helper 24', 'and goes on once the page has it again');
});

// ---------------------------------------------------------------- a button that goes
test('“Show more” of the cards that fails, and fails again, and works', async t => {
  const { frame, codemie } = await cards(t, 30);
  codemie.fail('assistants.list', 'offline');
  for (const time of ['once', 'twice']) {
    const held = codemie.hold('assistants.list');
    await press(frame, 'more');
    assert.equal(at(frame), 'Loading…', time);
    held.release();
    await settle();
    assert.equal(at(frame), 'Show more', time);
    assert.ok(frame.doc.activeElement.isConnected);
  }
  codemie.heal('assistants.list');
  await press(frame, 'more');
  assert.equal(at(frame), 'Helper 24');

  const fewer = await cards(t, 30);
  fewer.codemie.data.assistants.length = 24;
  await press(fewer.frame, 'more');
  assert.equal(at(fewer.frame), 'find', 'the last page is empty by now');
});

test('the list of chats: “Show more” and “Try again” hand the keyboard on', async t => {
  const { frame, fake } = await chats(t, 120);
  fake.fail('chat.list', 'offline');
  await press(frame, 'chats-more');
  assert.equal(at(frame), 'find-chat', '“Show more” that failed');
  fake.heal('chat.list');
  const held = fake.hold('chat.list');
  await press(frame, 'chats-more');
  assert.equal(at(frame), 'Loading…', 'the note above it went, and the button was drawn anew');
  held.release();
  await settle();
  assert.equal(at(frame), 'Show more');
  await press(frame, 'chats-more');
  assert.equal(frame.doc.activeElement.dataset.id, 'ch-100', 'the first of the last page');

  fake.fail('chat.list', 'offline');
  await press(frame, 'chat', { id: 'ch-1' });
  S.chat.rail.at = 0;
  await frame.show('assistants');
  await frame.show('chat', 'ch-1');
  fake.heal('chat.list');
  await press(frame, 'chats-again');
  assert.equal(at(frame), 'find-chat', '“Try again” of the list');

  fake.fail('chat.search', 'offline');
  await frame.type('find-chat', 'tide');
  await wait(320);
  await settle();
  fake.heal('chat.search');
  await press(frame, 'find-chat-again');
  assert.equal(at(frame), 'find-chat', '“Try again” of its search');
});

test('“Show more” of the chats keeps the keyboard when a new day moves it', async t => {
  const now = Date.now();
  const { frame } = await chats(t, 120, i => new Date(now - (i < 50 ? 0 : 400 * 864e5)).toISOString());
  await press(frame, 'chats-more');
  assert.match(words(frame.main.querySelector('.rail').innerHTML), /Today.*Older/);
  assert.equal(at(frame), 'Show more');
});

test('Settings: “Try again” hands the keyboard to the section', async t => {
  const { frame, codemie } = await start(t);
  codemie.fail('assistants.list', 'offline');
  await frame.section();
  assert.match(words(frame.html()), /Your favorites couldn’t be read/);
  codemie.heal('assistants.list');
  await press(frame, 'again');
  assert.ok(frame.doc.activeElement.matches('.cmx.set'));
});

test('Settings: so does the one of the account, and “Sign out” doesn’t become “Sign in” under the keyboard', async t => {
  const codemie = fakeCodemie(t);
  codemie.fail('account.get', 'offline');
  const frame = await openFrame(t, { codemie });
  await frame.section();
  assert.match(words(frame.html()), /Can’t reach/);
  codemie.heal('account.get');
  await press(frame, 'again');
  assert.match(words(frame.html()), /Sign out/);
  assert.ok(frame.doc.activeElement.matches('.cmx.set'));
  assert.equal(frame.doc.activeElement.getAttribute('aria-label'), 'Account and chat');
  await press(frame, 'sign-out');
  assert.match(words(frame.html()), /Not signed in/);
  assert.ok(frame.doc.activeElement.matches('.cmx.set'), 'the next Return would sign in again');
});

test('a skill’s file: “Try again” hands the keyboard to the file’s row', async t => {
  const { frame, codemie } = await start(t);
  await frame.show('skills', 'sk-digest');
  codemie.fail('skills.file', 'offline');
  const path = frame.doc.querySelectorAll('.file-row').at(-1).dataset.path;
  await press(frame, 'file-text', { path });
  codemie.heal('skills.file');
  frame.doc.querySelector('.file-note [data-act=file-text]').focus();
  frame.doc.activeElement.click();
  await settle();
  assert.ok(frame.doc.activeElement.matches('.file-row'));
  assert.equal(frame.doc.activeElement.dataset.path, path);
});

test('a file that is uploaded again: “Remove” doesn’t take its button’s place under the keyboard', async t => {
  const { fake, frame } = await openChat(t);
  fake.dropped.set('h-1', 'plan.pdf');
  fake.fail('files.upload', 'offline');
  await frame.dropFiles([{ file: 'h-1', name: 'plan.pdf', size: 40 }]);
  fake.heal('files.upload');
  await press(frame, 'file-again');
  assert.equal(at(frame), 'draft', 'the next Return would drop the file');
});

test('the tables of Analytics: “Show more” that becomes “Try again” keeps the keyboard', async t => {
  const rows = Array.from({ length: 100 }, (_, i) => ({ user_id: `p-${i}`, user_email: `p-${i}@example.com`, session_count: 1 }));
  const { frame } = await analytics(t, { route: 'ai/people', more: { 'ai.people': ({ page }) => { if (page) throw Object.assign(new Error('gone'), { code: 'offline' }); return { data: { rows, has_more: true }, meta: {}, page: null }; } } });
  for (let i = 0; i < 3; i += 1) await press(frame, 'an-more', { w: 'people' });
  assert.equal(at(frame), 'Show more', 'more rows of the page');
  await press(frame, 'an-more', { w: 'people' });
  assert.equal(at(frame), 'Try again');
});

// ---------------------------------------------------------------- Return in a menu's search
/** Each menu with a search: how it opens, what it finds for whom, and what is chosen. */
const MENUS = {
  async 'projects of Assistants'(t) {
    const { frame, codemie } = await start(t, { role: 'admin' });
    await frame.show('assistants');
    await frame.click('pick-project', { page: 'assistants' });
    return { frame, codemie, input: 'find-project', op: 'projects.search', chosen: () => S.assistants.project || 'none', right: 'orchard', failing: 'harb', closes: true };
  },
  async 'projects of Analytics'(t) {
    const { frame, codemie } = await analytics(t);
    await frame.click('an-choose', { kind: 'projects' });
    return { frame, codemie, input: 'an-look', op: 'projects.search', chosen: () => S.analytics.filter.projects.map(p => p.id).join() || 'none', right: 'orchard', failing: 'harb' };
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
  assert.equal(frame.doc.activeElement, frame.find('pick-project'));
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

test('the people of a project one doesn’t manage: said, not told as nobody', async t => {
  const { frame, codemie } = await analytics(t, { role: 'project_admin' });
  const people = async (...ids) => {
    await frame.click('an-choose', { kind: 'projects' });
    for (const id of ids) await frame.click('an-toggle', { id });
    await frame.key('Escape');
    await frame.click('an-choose', { kind: 'people' });
    const empty = words(frame.menu()).trim();
    await frame.type('an-look', 'zzz');
    await wait(280);
    await settle();
    const none = words(frame.menu()).trim();
    await frame.key('Escape');
    return [empty, none];
  };
  codemie.data.people = [];
  assert.deepEqual(S.account.projects.map(p => [p.name, p.admin]), [['harbor', true], ['lantern', false]]);
  assert.deepEqual(await people('harbor'), ['Nobody was active in the projects you chose in the last 30 days.', 'No person matches in the projects you chose in the last 30 days.']);
  const only = 'You see people only in the projects you manage.';
  assert.deepEqual(await people('lantern'), [only, `No person matches. ${only}`], 'one of both isn’t theirs');
  codemie.data.people = [{ id: 'u-1', name: 'Dana Ruiz', email: null }];
  await frame.click('an-choose', { kind: 'people' });
  assert.match(words(frame.menu()), /Active in the projects you chose in the last 30 days\. You see people only in the projects you manage\./);
});
