// Where an open menu of the CodeMie plugin stays, and where the keyboard is after a row moved, was
// taken away or went out of sight.
import test from 'node:test';
import assert from 'node:assert/strict';
import { btn, on, openMenu, page, S } from '../plugins/codemie/ui/kit.js';
import { refreshChats } from '../plugins/codemie/ui/chats.js';
import { picksOf } from '../plugins/codemie/ui/unsent.js';
import { analytics, wait } from './helpers/analytics-page.mjs';
import { open as openChat } from './helpers/chat-page.mjs';
import { installed } from './helpers/fake-codemie.mjs';
import { settle } from './helpers/fake-frame.mjs';
import { again, at, cards, chats, enter, start } from './helpers/keyboard.mjs';
import { same } from './helpers/same.mjs';

/** A button of the panel “Chat settings”; the message box has some of the same. */
const inPanel = (frame, kind) => frame.doc.querySelector(`.config [data-act=open-picker][data-kind=${kind}]`);
const isOpenAt = frame => frame.doc.querySelectorAll('[aria-expanded=true][aria-haspopup=dialog]');
async function withPanel(t) {
  const { frame, fake } = await openChat(t);
  fake.data.sources = ['Tide tables', 'Boat log', 'Harbor plans'].map((name, i) => ({ id: `src-${i}`, name, kind: 'file' }));
  await frame.click('toggle-panel');
  return { frame, fake };
}

for (const [kind, act, ids, list] of [['source', 'pick-source', ['src-0', 'src-1'], 'sources'], ['skill', 'pick-skill', ['sk-digest', 'sk-knots'], 'skills']]) {
  test(`Chat settings: the menu of “Add a ${kind}” stays at its button while one after another is ticked`, async t => {
    const { frame } = await withPanel(t);
    const button = inPanel(frame, kind);
    button.focus();
    button.click();
    await settle();
    for (const id of ids) {
      await frame.click(act, { id });
      assert.deepEqual(isOpenAt(frame).map(b => [b.closest('.config') !== null, b.dataset.kind]), [[true, kind]], id);
    }
    assert.deepEqual(picksOf()[list].map(x => x.id), ids);
    await frame.key('Escape');
    same(frame.doc.activeElement, inPanel(frame, kind), 'and Escape puts the keyboard there');
  });

  test(`Chat settings: the menu of “Add a ${kind}” stays where it opened while the list above its button grows`, async t => {
    const { frame } = await withPanel(t);
    const at = top => { inPanel(frame, kind).getBoundingClientRect = () => ({ top, bottom: top + 30, left: 40, right: 160, width: 120, height: 30 }); };
    at(100);
    inPanel(frame, kind).click();
    await settle();
    const { style } = frame.doc.querySelector('.pop');
    assert.equal(style.top, '94px');
    for (const id of ids) {
      at(200);
      await frame.click(act, { id });
      assert.equal(style.top, '94px', id);
    }
    same(frame.doc.querySelector('.pop').style, style, 'the same menu');
    // Opened anew it is at its button again.
    await frame.key('Escape');
    inPanel(frame, kind).click();
    await settle();
    assert.equal(frame.doc.querySelector('.pop').style.top, '194px');
  });

  test(`Chat settings: “Remove” of a ${kind} leaves the keyboard where a second Return removes nothing`, async t => {
    const { frame } = await withPanel(t);
    inPanel(frame, kind).click();
    await settle();
    for (const id of ids) await frame.click(act, { id });
    await frame.key('Escape');
    for (const left of [1, 0]) {
      frame.doc.querySelector('.config .chosen button').focus();
      await enter(frame);
      assert.equal(picksOf()[list].length, left);
      same(frame.doc.activeElement, inPanel(frame, kind), `${left} left`);
      assert.equal((await frame.key('Enter', { repeat: true })).defaultPrevented, true, 'nor does a Return that is held down open the menu');
    }
  });
}

/** The wheel turns over `el`, and `scrolled` (the page, unless told otherwise) moves under it. */
const wheel = (frame, el = frame.doc.body, scrolled = frame.doc.body) => { frame.doc.fire('wheel', el); frame.doc.fire('scroll', scrolled); };

for (const kind of ['people', 'projects']) {
  test(`Analytics: the open menu of ${kind} closes when the page is scrolled away under it, and only then`, async t => {
    const { frame } = await analytics(t);
    const button = () => frame.find('an-choose', { kind });
    await frame.click('an-choose', { kind });
    const list = frame.doc.querySelector('.pop-list') ?? frame.doc.querySelector('.pop');
    frame.scroll(120);
    assert.ok(frame.menu(), 'a redraw or the keyboard moved the page');
    wheel(frame, list, list);
    assert.ok(frame.menu(), 'its own list is scrolled');
    frame.scroll(160);
    assert.ok(frame.menu(), 'the wheel was for the list');
    frame.doc.fire('wheel', frame.doc.body);
    t.mock.timers.tick(600);
    frame.scroll(200);
    assert.ok(frame.menu(), 'the wheel has been at rest');
    wheel(frame);
    assert.ok(!frame.menu(), 'the page is scrolled');
    assert.equal(button().getAttribute('aria-expanded'), null);
    same(frame.doc.activeElement, button(), 'the keyboard was in the menu and goes to its button');
    // What the wheel did before it was opened says nothing.
    frame.doc.fire('wheel', frame.doc.body);
    await frame.click('an-choose', { kind });
    frame.scroll(240);
    assert.ok(frame.menu(), 'opened while the page came to rest');
  });
}

test('a menu of a chat closes with what its button is in, and stays when something else is scrolled', async t => {
  const { frame } = await withPanel(t);
  inPanel(frame, 'source').click();
  await settle();
  const thread = frame.doc.querySelector('.msgs');
  wheel(frame, thread, thread);
  assert.ok(frame.menu(), 'the messages');
  const panel = frame.doc.querySelector('.config');
  wheel(frame, panel, panel);
  assert.ok(!frame.menu(), 'the panel with its button');
});

test('a row that was ticked with the keyboard is scrolled into sight; with the mouse nothing jumps', async t => {
  const { frame, codemie } = await analytics(t);
  codemie.data.people = Array.from({ length: 40 }, (_, i) => ({ id: `u-${i}`, name: `Dana ${String.fromCharCode(65 + i % 26)}${i}`, email: null }));
  await frame.click('an-choose', { kind: 'people' });
  await frame.type('an-look', 'dana');
  await wait(280);
  await settle();
  frame.find('an-toggle', { id: 'u-19' }).focus();
  await enter(frame);
  assert.equal(at(frame), 'Dana T19');
  assert.deepEqual(frame.doc.brought.map(([el, how]) => [el.dataset.id, how]), [['u-19', { block: 'nearest' }]]);
  await frame.click('an-toggle', { id: 'u-25' });
  assert.deepEqual([at(frame), frame.doc.brought.length], ['Dana Z25', 1]);
});

test('a chat far down that is pinned with the keyboard is scrolled into sight', async t => {
  const { frame } = await chats(t, 30);
  frame.find('chat-menu', { id: 'ch-25' }).focus();
  await enter(frame);
  frame.find('pin-chat', { id: 'ch-25' }).focus();
  await enter(frame);
  assert.deepEqual([frame.doc.activeElement.dataset.act, frame.doc.activeElement.dataset.id], ['chat-menu', 'ch-25']);
  assert.ok(frame.doc.brought.length > 0 && frame.doc.brought.every(([el, how]) => el.dataset.id === 'ch-25' && how.block === 'nearest'));
});

test('what takes the keyboard outside of a list doesn’t scroll the page', async t => {
  const { frame } = await cards(t, 30);
  frame.find('more').focus();
  await enter(frame);
  assert.equal(at(frame), 'Helper 24');
  assert.equal(frame.doc.brought.length, 0);
});

test('buttons that differ only by their kind: a menu goes along with its own, or closes', async t => {
  const { frame } = await start(t);
  page('test', { label: 'Test', state: () => ({ kinds: ['skill', 'source', 'model'] }), view: () => `<div class="cmx">${S.test.kinds.map(kind => btn(kind, 'test-open', { data: { kind } })).join('')}</div>` });
  on('test-open', el => openMenu(el, btn('One', 'test-one')));
  await frame.show('test');
  await frame.click('test-open', { kind: 'source' });
  const isOpenFor = async kinds => { S.test.kinds = kinds; await again(); return frame.doc.querySelectorAll('[aria-expanded=true]').map(b => b.dataset.kind); };
  assert.deepEqual(await isOpenFor(['source', 'model']), ['source']);
  assert.deepEqual([await isOpenFor(['model']), frame.menu()], [[], '']);
});

test('on this Mac: a menu stays with its skill when an update is found for one of them', async t => {
  const { frame, codemie } = await start(t);
  const list = state => [installed('in-1', { name: 'Knots', state }), installed('in-2', { name: 'Tides' })];
  codemie.data.installed = list('ok');
  await frame.show('skills');
  const held = codemie.hold('skills.installed');
  await frame.click('tab', { page: 'skills', id: 'installed' });
  held.release();
  await settle();
  const checks = codemie.hold('skills.installed');
  await frame.show('assistants');
  frame.show('skills');
  await settle();
  await frame.click('installed-menu', { key: 'in-2' });
  codemie.data.installed = [installed('in-0', { name: 'Boats' }), ...list('update')];
  checks.release();
  await settle();
  assert.deepEqual(frame.doc.querySelectorAll('.rows [aria-expanded=true]').map(b => b.dataset.key), ['in-2']);
  await frame.key('Escape');
  assert.equal(frame.doc.activeElement.dataset.key, 'in-2');
});

for (const [which, id, key] of [['a', 'ch-1', 'in-1'], ['the last', 'ch-2', 'in-2']]) {
  test(`${which} chat goes while its menu is open: the keyboard goes to the search, not to another chat’s menu`, async t => {
    const { frame, fake } = await chats(t, 3);
    await frame.click('chat-menu', { id });
    fake.data.chats = fake.data.chats.filter(c => c.id !== id);
    await refreshChats();
    await settle();
    assert.deepEqual([frame.menu(), at(frame)], ['', 'find-chat']);
    assert.ok(!S.chat.rail.items.some(c => c.id === id));
  });

  test(`${which} skill goes while its menu is open, on a page without a search: the keyboard goes to the title`, async t => {
    const { frame, codemie } = await start(t);
    codemie.data.installed = [installed('in-1', { name: 'Knots' }), installed('in-2', { name: 'Tides' })];
    await frame.show('skills');
    await frame.click('tab', { page: 'skills', id: 'installed' });
    await frame.click('installed-menu', { key });
    codemie.data.installed = codemie.data.installed.filter(x => x.key !== key);
    S.skills.installed.items = codemie.data.installed;
    await again();
    assert.deepEqual([frame.menu(), at(frame)], ['', 'Skills']);
  });
}
