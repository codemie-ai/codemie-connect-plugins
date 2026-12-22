// The CodeMie plugin's keyboard, focus, menus, scrolling and failures without words, on the test
// page of tests/helpers/fake-dom.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { btn, call, item, on, openMenu, page, paintMenu, sheet } from '../plugins/codemie/ui/kit.js';
import { assistant, fakeCodemie } from './helpers/fake-codemie.mjs';
import { openFrame, settle } from './helpers/fake-frame.mjs';

const start = async t => { const codemie = fakeCodemie(t); return { codemie, frame: await openFrame(t, { codemie }) }; };

test('where a page was scrolled to is found again, also after another page of Connect', async t => {
  const { frame } = await start(t);
  const top = () => frame.doc.scrollingElement.scrollTop;
  await frame.show('assistants');
  frame.scroll(400);
  await frame.hide();
  await frame.show('assistants');
  assert.equal(top(), 400);
  await frame.show('assistants', 'as-ledger');
  assert.equal(top(), 0);
  await frame.show('assistants');
  assert.equal(top(), 400);
});

test('the keyboard goes on from the new page’s title, also when that comes later', async t => {
  const { codemie, frame } = await start(t);
  await frame.show('assistants', 'as-ledger');
  const held = codemie.hold('skills.get');
  await frame.click('open', { page: 'skills', id: 'sk-digest' });
  await settle();
  assert.match(frame.html(), /Loading…/);
  held.release();
  await settle();
  assert.equal(frame.doc.activeElement.tagName, 'H1');
  assert.equal(frame.doc.activeElement.textContent, 'meeting-digest');
});

test('who went on by themselves while the page loads keeps their place', async t => {
  const { codemie, frame } = await start(t);
  await frame.show('assistants', 'as-ledger');
  const held = codemie.hold('skills.get');
  await frame.click('open', { page: 'skills', id: 'sk-digest' });
  await settle();
  const elsewhere = frame.doc.createElement('button');
  frame.doc.body.append(elsewhere);
  elsewhere.focus();
  held.release();
  await settle();
  assert.match(frame.html(), /meeting-digest/);
  assert.ok(frame.doc.activeElement === elsewhere);
});

test('Escape in a menu closes that, not the sheet under it', async t => {
  const { frame } = await start(t);
  page('test', { label: 'Test', view: () => btn('Sheet', 'test-sheet') });
  on('test-sheet', () => { sheet('A sheet', btn('More', 'test-menu')); });
  on('test-menu', el => { openMenu(el, item('One', 'test-one')); });
  await frame.show('test');
  await frame.click('test-sheet');
  await frame.click('test-menu');
  assert.match(frame.menu(), /One/);
  await frame.key('Escape');
  assert.equal(frame.menu(), '');
  assert.ok(frame.sheet, 'the sheet is still open');
  assert.ok(frame.doc.activeElement === frame.find('test-menu'));
  await frame.key('Escape');
  assert.equal(frame.sheet, null);
});

test('a menu that closed is not drawn in the next one', async t => {
  const { frame } = await start(t);
  const opened = [];
  page('test', { label: 'Test', view: () => btn('One', 'test-one') + btn('Two', 'test-two') });
  for (const name of ['test-one', 'test-two']) on(name, el => { opened.push(openMenu(el, item(`Row of ${name}`, 'x'))); });
  await frame.show('test');
  await frame.click('test-one');
  await frame.click('test-two');
  paintMenu(opened[0], item('Late', 'x'));
  assert.match(frame.menu(), /Row of test-two/);
  paintMenu(opened[1], item('In time', 'x'));
  assert.match(frame.menu(), /In time/);
});

test('the arrow keys go through a menu’s rows and a page’s tabs', async t => {
  const { codemie, frame } = await start(t);
  await frame.show('assistants', 'as-ledger');
  await frame.click('assistant-menu');
  const first = frame.doc.activeElement;
  await frame.key('ArrowDown');
  assert.ok(frame.doc.activeElement !== first);
  await frame.key('ArrowUp');
  assert.ok(frame.doc.activeElement === first);
  await frame.key('Escape');
  await frame.show('assistants');
  frame.find('tab', { id: 'project' }).focus();
  await frame.key('ArrowRight');
  assert.equal(codemie.asked('assistants.list').at(-1).scope, 'marketplace');
  assert.ok(frame.doc.activeElement === frame.find('tab', { id: 'marketplace' }));
});

test('a button that waits keeps the focus and answers nothing', async t => {
  const { codemie, frame } = await start(t);
  await frame.show('skills', 'sk-knots');
  const held = codemie.hold('skills.install');
  await frame.click('install');
  const button = frame.find('install');
  assert.ok(frame.doc.activeElement === button);
  assert.equal(button.getAttribute('aria-disabled'), 'true');
  await frame.click('install');
  assert.equal(codemie.asked('skills.install').length, 1);
  held.release();
  await settle();
  assert.equal(frame.find('install').hasAttribute('aria-disabled'), false);
  assert.ok(frame.doc.activeElement === button);
});

test('Show more, pressed again while it loads, asks once', async t => {
  const { codemie, frame } = await start(t);
  codemie.data.assistants = Array.from({ length: 60 }, (_, i) => assistant(`as-${i}`, { name: `Tide ${i}` }));
  await frame.show('assistants');
  const held = codemie.hold('assistants.list');
  await frame.click('more', { page: 'assistants' });
  assert.equal(frame.find('more').getAttribute('aria-disabled'), 'true');
  await frame.click('more', { page: 'assistants' });
  assert.deepEqual(codemie.asked('assistants.list').map(a => a.page), [0, 1]);
  held.release();
  await settle();
  assert.match(frame.html(), /Tide 30/);
});

test('a failure without words of its own is told neutrally and passed on, without the service’s text', async t => {
  const passed = t.mock.method(console, 'error', () => {});
  const { codemie, frame } = await start(t);
  const slip = new TypeError('a slip of ours');
  page('test', { label: 'Test', view: () => btn('Slip', 'test-slip') + btn('Ask', 'test-ask') + btn('Host', 'test-host') });
  on('test-slip', () => { throw slip; });
  on('test-ask', () => call('assistants.categories'));
  on('test-host', () => { throw Object.assign(new Error('timeout: secret words'), { code: 'timeout' }); });
  await frame.show('test');
  await frame.click('test-slip');
  assert.match(frame.notices.at(-1), /didn’t work.*again/s);
  assert.doesNotMatch(frame.notices.at(-1), /answer|slip/);
  assert.ok(passed.mock.calls[0].arguments.includes(slip), 'the plugin’s own slip, whole');
  codemie.fail('assistants.categories', 'brand_new', 'secret words');
  await frame.click('test-ask');
  assert.match(frame.notices.at(-1), /didn’t work/);
  assert.equal(passed.mock.callCount(), 2, 'once, though the click hears it too');
  assert.match(passed.mock.calls[1].arguments.join(' '), /assistants\.categories.*brand_new/);
  await frame.click('test-host');
  assert.match(frame.notices.at(-1), /too long/, 'the host half’s own code for it');
  codemie.fail('assistants.categories', 'offline', 'secret words');
  await frame.click('test-ask');
  assert.equal(passed.mock.callCount(), 2, 'one with words needs no report');
  assert.doesNotMatch(JSON.stringify(passed.mock.calls.map(c => c.arguments.map(String))), /secret/);
});
