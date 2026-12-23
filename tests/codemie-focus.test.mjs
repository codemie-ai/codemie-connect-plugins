// Where the keyboard is after a button went with its own click, and when rows come, go and move under
// it: on every page of the CodeMie plugin alike.
import test from 'node:test';
import assert from 'node:assert/strict';
import { go, S } from '../plugins/codemie/ui/kit.js';
import { refreshChats } from '../plugins/codemie/ui/rail.js';
import { fakeCodemie } from './helpers/fake-codemie.mjs';
import { openFrame, settle } from './helpers/fake-frame.mjs';
import { analytics, wait, words } from './helpers/analytics-page.mjs';
import { open as openChat } from './helpers/chat-page.mjs';
import { again, at, away, cards, chats, point, press, start } from './helpers/keyboard.mjs';
import { same } from './helpers/same.mjs';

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

test('a wide table can be scrolled with the keyboard, and says what it is', async t => {
  for (const [route, label] of [['ai/people', 'People who used coding agents'], ['ai/sessions', 'Sessions']]) {
    const { frame } = await analytics(t, { route });
    const wrap = frame.doc.querySelector('.an-table');
    assert.deepEqual(['tabindex', 'role', 'aria-label'].map(k => wrap.getAttribute(k)), ['0', 'group', label]);
    wrap.focus();
    await again();
    same(frame.doc.activeElement, wrap, 'and keeps the keyboard');
    assert.equal((await frame.key('ArrowRight')).defaultPrevented, false, 'the arrows are the browser’s');
  }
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

// ---------------------------------------------------------------- rows that move
/** The rows of the open menu, and the one that has the focus. */
const rowsIn = frame => frame.doc.querySelectorAll('.pop .menu-item').map(x => x.textContent.trim());
const DANAS = ['Dana Ames', 'Dana Boyle', 'Dana Cruz'].map((name, i) => ({ id: `u-${i}`, name, email: null }));

test('a person ticked with the keyboard goes to the top of the menu, and the keyboard goes along', async t => {
  const { frame, codemie } = await analytics(t);
  codemie.data.people = DANAS;
  const chosen = () => S.analytics.filter.people.map(p => p.name);
  await frame.click('an-choose', { kind: 'people' });
  await frame.type('an-look', 'dana');
  await wait(280);
  await settle();
  await press(frame, 'an-toggle', { id: 'u-2' });
  assert.deepEqual([chosen(), rowsIn(frame), at(frame)], [['Dana Cruz'], ['Dana Cruz', 'Dana Ames', 'Dana Boyle'], 'Dana Cruz']);
  frame.doc.activeElement.click();
  await settle();
  assert.deepEqual([chosen(), rowsIn(frame), at(frame)], [[], ['Dana Ames', 'Dana Boyle', 'Dana Cruz'], 'Dana Cruz'], 'the same row takes it back');
});

test('“Everyone” and “All projects” go with their own click: the keyboard goes to the search, or to the first row', async t => {
  const { frame, codemie } = await analytics(t);
  codemie.data.people = DANAS;
  await frame.click('an-choose', { kind: 'people' });
  await frame.type('an-look', 'dana');
  await wait(280);
  await settle();
  await press(frame, 'an-toggle', { id: 'u-0' });
  await frame.type('an-look', '');
  await press(frame, 'an-all');
  assert.deepEqual([S.analytics.filter.people, at(frame)], [[], 'an-look']);

  const few = (await analytics(t, { role: 'member' })).frame;
  await few.click('an-choose', { kind: 'projects' });
  await press(few, 'an-toggle', { id: 'harbor' });
  assert.equal(at(few), 'Harbor', '“All projects” came above it');
  await press(few, 'an-all');
  assert.deepEqual([S.analytics.filter.projects, at(few)], [[], rowsIn(few)[0]]);
});

test('the list of chats takes the keyboard from no other window, and has it right once that comes back', async t => {
  const { frame, fake } = await chats(t, 3);
  frame.find('chat', { id: 'ch-2' }).focus();
  const had = frame.doc.activeElement;
  frame.doc.hasFocus = () => false;
  fake.data.chats.unshift({ ...fake.data.chats[1], id: 'ch-9', name: 'New one' });
  await refreshChats();
  await settle();
  assert.equal(had.dataset.id, 'ch-1', 'another row has its place');
  same(frame.doc.activeElement, had);
  frame.doc.hasFocus = () => true;
  frame.doc.fire('focus');
  assert.equal(frame.doc.activeElement.dataset.id, 'ch-2', 'before the first key');
});

test('the list of chats is drawn alone: a row stays under its keyboard, and an open menu is marked as open', async t => {
  const { frame, fake } = await chats(t, 3);
  await frame.type('find-chat', 'chat');
  const held = fake.hold('chat.search');
  await wait(320);
  frame.find('chat', { id: 'ch-2' }).focus();
  // What the search finds is listed after the chats that are here, so one of these goes.
  S.chat.rail.items = S.chat.rail.items.filter(c => c.id !== 'ch-1');
  held.release();
  await settle();
  assert.equal(frame.doc.activeElement.dataset.id, 'ch-2');
  await frame.click('chat-menu', { id: 'ch-2' });
  frame.doc.fire('visibilitychange');
  await settle();
  assert.equal(frame.find('chat-menu', { id: 'ch-2' }).getAttribute('aria-expanded'), 'true');
});

test('a folder comes in above the one with the keyboard', async t => {
  const { frame, fake } = await chats(t, 2);
  fake.data.folders = ['Boats', 'Tides'];
  await refreshChats();
  await settle();
  frame.find('folder', { name: 'Tides' }).focus();
  fake.data.folders = ['Boats', 'Knots', 'Tides'];
  await refreshChats();
  await settle();
  assert.equal(frame.doc.activeElement.dataset.name, 'Tides');
});

test('the menu of a chat stays with its chat when another one comes on top', async t => {
  const { frame, fake } = await chats(t, 3);
  const news = async id => { fake.data.chats.unshift({ ...fake.data.chats[1], id, name: 'New one' }); await refreshChats(); await settle(); };
  await frame.click('chat-menu', { id: 'ch-2' });
  await news('ch-8');
  assert.deepEqual(frame.doc.querySelectorAll('.rail [aria-expanded=true]').map(b => b.dataset.id), ['ch-2']);
  await frame.key('Escape');
  assert.deepEqual([frame.menu(), frame.doc.activeElement.dataset.id, frame.doc.activeElement.dataset.act], ['', 'ch-2', 'chat-menu']);
  assert.equal(frame.doc.querySelectorAll('.rail [aria-expanded=true]').length, 0);

  // The button that is in its place now opens its own.
  await frame.click('chat-menu', { id: 'ch-2' });
  await news('ch-9');
  await frame.click('chat-menu', { id: 'ch-1' });
  assert.notEqual(frame.menu(), '');
  fake.data.chats = fake.data.chats.filter(c => c.id !== 'ch-1');
  await refreshChats();
  await settle();
  assert.equal(frame.menu(), '', 'its chat has gone');
});

// ---------------------------------------------------------------- the sign-in ends
test('a button whose answer is that the sign-in has ended: the keyboard goes to the notice', async t => {
  const isNotice = frame => { const el = frame.doc.activeElement; assert.ok(el.matches('.gate'), at(frame)); assert.match(words(el.innerHTML), /Your CodeMie sign-in has ended.*Sign in/); };
  const { frame, codemie } = await cards(t, 30);
  codemie.fail('assistants.list', 'expired');
  await press(frame, 'more');
  isNotice(frame);

  // One that handed the keyboard to nobody, and a field.
  const fav = await cards(t, 3);
  fav.codemie.fail('assistants.favorite', 'expired');
  await press(fav.frame, 'fav', { id: 'as-1' });
  isNotice(fav.frame);
  const find = await cards(t, 3);
  find.codemie.fail('assistants.list', 'expired');
  await find.frame.type('find', 'helper');
  await wait(320);
  await settle();
  isNotice(find.frame);

  const table = await analytics(t, { route: 'ai/people', more: { 'ai.people': ({ page }) => { if (page) throw Object.assign(new Error('ended'), { code: 'expired' }); return { data: { rows: Array.from({ length: 100 }, (_, i) => ({ user_id: `p-${i}`, user_email: `p-${i}@example.com`, session_count: 1 })), has_more: true }, meta: {}, page: null }; } } });
  for (let i = 0; i < 4; i += 1) await press(table.frame, 'an-more', { w: 'people' });
  isNotice(table.frame);

  // The search in a menu goes with its menu.
  const menu = await analytics(t);
  menu.codemie.fail('projects.search', 'expired');
  await menu.frame.click('an-choose', { kind: 'projects' });
  await menu.frame.type('an-look', 'orch');
  await wait(280);
  await settle();
  assert.equal(menu.frame.menu(), '');
  isNotice(menu.frame);
});

test('the notice of an ended sign-in takes the keyboard from nobody who had moved on', async t => {
  const { frame, codemie } = await cards(t, 30);
  codemie.fail('assistants.list', 'expired');
  const held = codemie.hold('assistants.list');
  await press(frame, 'more');
  away(frame);
  held.release();
  await settle();
  assert.match(words(frame.html()), /sign-in has ended/);
  assert.equal(at(frame), 'nothing');
});

test('one skill, opened when the sign-in has ended: its notice has the keyboard, as a title would', async t => {
  const { frame, codemie } = await start(t);
  await frame.show('skills');
  codemie.fail('skills.get', 'expired');
  await press(frame, 'open', { id: 'sk-digest' });
  assert.ok(frame.doc.activeElement.matches('.gate'), at(frame));
});

test('an assistant opened from its chat, after the sign-in has ended: the notice is the page’s title', async t => {
  const { frame, fake } = await chats(t, 2);
  fake.data.account.state = 'expired';
  await refreshChats();
  await settle();
  await press(frame, 'go', { to: 'assistants/as-ledger' });
  assert.match(words(frame.html()), /sign-in has ended/);
  assert.ok(frame.doc.activeElement.matches('.gate'), at(frame));
});

test('the account itself says that the sign-in has ended: the notice has the keyboard', async t => {
  const { frame, codemie } = await start(t);
  await frame.show('assistants');
  frame.doc.querySelector('[data-input=find]').focus();
  codemie.data.account.state = 'expired';
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() + 120_000 });
  const held = codemie.hold('account.get');
  const list = codemie.hold('assistants.list');
  go('assistants');
  await settle();
  // Who asked for the page goes on to a card meanwhile.
  frame.find('open', { id: 'as-tides' }).focus();
  held.release();
  await settle();
  assert.match(words(frame.html()), /sign-in has ended/);
  assert.ok(frame.doc.activeElement.matches('.gate'), at(frame));
  list.release();
  await settle();
});

test('the chats stay readable when the sign-in has ended: “Show more” gives the keyboard to their search', async t => {
  const { frame, fake } = await chats(t, 120);
  fake.fail('chat.list', 'expired');
  await press(frame, 'chats-more');
  assert.match(words(frame.html()), /sign-in has ended/);
  assert.equal(at(frame), 'find-chat');
});

// ---------------------------------------------------------------- the plugin goes
test('a search that waits isn’t asked for a page that was left', async t => {
  const { frame, codemie } = await start(t);
  await frame.show('assistants');
  await frame.type('find', 'tide');
  await frame.show('skills');
  const asked = codemie.asked('assistants.list').length;
  await wait(330);
  assert.equal(codemie.asked('assistants.list').length, asked);
});

test('a search that waits for the typing to rest isn’t asked once the plugin is gone, and its menu goes too', async t => {
  const CASES = {
    'projects of Assistants': async () => { const x = await start(t, { role: 'admin' }); await x.frame.show('assistants'); await x.frame.click('pick-project', { page: 'assistants' }); await x.frame.type('find-project', 'orch'); return x; },
    'projects of Analytics': async () => { const x = await analytics(t); await x.frame.click('an-choose', { kind: 'projects' }); await x.frame.type('an-look', 'orch'); return x; },
    'people of Analytics': async () => { const x = await analytics(t); await x.frame.click('an-choose', { kind: 'people' }); await x.frame.type('an-look', 'dana'); return x; },
    'the skills of a chat': async () => { const { fake, frame } = await openChat(t); await frame.write('/'); await frame.type('find-pick', 'dig'); return { codemie: fake, frame }; },
    'the search of Assistants': async () => { const x = await start(t); await x.frame.show('assistants'); await x.frame.type('find', 'tide'); return x; },
  };
  for (const [name, open] of Object.entries(CASES)) {
    const { frame, codemie } = await open();
    const asked = codemie.calls.length;
    frame.unload();
    await wait(330);
    await settle();
    assert.deepEqual(codemie.calls.slice(asked).map(c => c.op ?? c), [], name);
    assert.equal(frame.menu(), '', name);
  }
});

test('a sheet with a field opens with the keyboard in it, and its words are selected', async t => {
  const { frame } = await openChat(t);
  const field = () => frame.doc.querySelector('.plug-sheet .field');
  await frame.click('chat-menu', { id: 'ch-1' });
  await frame.click('rename-chat');
  same(frame.doc.activeElement, field());
  assert.equal(frame.doc.selected, field().value);
  await frame.key('Escape');
  await frame.click('new-folder');
  same(frame.doc.activeElement, field());
  await frame.key('Escape');
  await frame.click('rate', { mark: 'down' });
  same(frame.doc.activeElement, field());
  await frame.key('Escape');
  await frame.click('share-chat');
  assert.equal(frame.doc.activeElement.dataset.act, 'close-sheet', 'a link that can’t be written in isn’t meant');
});
