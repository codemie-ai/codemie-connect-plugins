// The CodeMie plugin's pages side by side: no page's styles reach another's, the same thing has the
// same words on each, and the keyboard finds its way alike.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { css } from '../plugins/codemie/ui/style.js';
import { chatCss } from '../plugins/codemie/ui/chat-style.js';
import { analyticsCss } from '../plugins/codemie/ui/analytics-style.js';
import { facts, go, redraw, S } from '../plugins/codemie/ui/kit.js';
import { budget, fakeCodemie, skill } from './helpers/fake-codemie.mjs';
import { openFrame, settle } from './helpers/fake-frame.mjs';
import { analytics, last, wait, words } from './helpers/analytics-page.mjs';
import { open as openChat } from './helpers/chat-page.mjs';

const start = async (t, opts) => { const codemie = fakeCodemie(t, opts); return { codemie, frame: await openFrame(t, { codemie }) }; };

// ---------------------------------------------------------------- styles
/** `list` parted at the commas that stand in no bracket. */
function parted(list) {
  const out = [''];
  let depth = 0;
  for (const c of list) {
    if (c === '(') depth += 1; else if (c === ')') depth -= 1;
    if (c === ',' && !depth) out.push(''); else out[out.length - 1] += c;
  }
  return out.map(s => s.trim()).filter(Boolean);
}
/** The rules of a sheet as `[selector, declarations]`, those inside `@media` too. */
const rulesOf = sheet => [...sheet.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@keyframes[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, '').replace(/@media[^{]*\{/g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)]
  .flatMap(([, selectors, declarations]) => parted(selectors).map(s => [s, declarations]));
/** The classes an element and those around it must have for a selector: one list for each way. */
function needs(selector) {
  const is = /:is\(([^()]*(?:\([^()]*\)[^()]*)*)\)/.exec(selector);
  if (is) return parted(is[1]).flatMap(one => needs(selector.replace(is[0], () => one)));
  return [[...selector.replace(/:(?:not|has|where)\((?:[^()]|\([^()]*\))*\)/g, '').matchAll(/\.([\w-]+)/g)].map(m => m[1])];
}
const classesIn = root => new Set(root ? [root, ...root.querySelectorAll('[class]')].flatMap(el => el.className.split(/\s+/)).filter(Boolean).concat('cmx') : []);
const reaches = (sheet, seen) => rulesOf(sheet).map(([s]) => s).filter(s => needs(s).some(list => list.some(c => c !== 'cmx') && list.every(c => seen.has(c))));

test('no style of the chat reaches Analytics, and none of Analytics leaves it', async t => {
  const past = { budgets: { data: { columns: [], rows: [budget('mira.holt', 170, 150), budget('mira.holt (cli)', 45, 50)] }, meta: {}, page: null } };
  for (const [route, features] of [['insights'], ['cli'], ['cli', { attribution: false }], ['ai/overview'], ['ai/people'], ['ai/repositories'], ['ai/sessions'], ['ai/person/u-1'], ['ai/session/tr-1']]) {
    const { frame } = await analytics(t, { route, features, more: past });
    assert.deepEqual(reaches(chatCss, classesIn(frame.main)), [], route);
    for (const kind of ['projects', 'people']) {
      if (route !== 'insights') continue;
      await frame.click('an-choose', { kind });
      assert.deepEqual(reaches(chatCss, classesIn(frame.doc.querySelector('.pop'))), [], `the menu of ${kind}`);
      await frame.key('Escape');
    }
  }
  const { frame } = await openChat(t);
  for (const page of ['chat', 'assistants', 'skills']) {
    await frame.show(page, page === 'chat' ? 'ch-1' : '');
    assert.deepEqual([...classesIn(frame.main)].filter(c => c.startsWith('an-')), [], page);
  }
  for (const [selector, declarations] of rulesOf(analyticsCss)) {
    const own = needs(selector).every(list => list.some(c => c.startsWith('an-')));
    // What isn't bound to a class of Analytics may only set names of its own.
    if (!own) assert.deepEqual([...declarations.matchAll(/(?:^|;)\s*([\w-]+):/g)].map(m => m[1]).filter(name => !name.startsWith('--an-')), [], selector);
  }
});

test('every custom property the plugin sets is used', () => {
  const all = css + chatCss + analyticsCss;
  const names = [...new Set([...all.matchAll(/(?:[{;]|\n)\s*(--[\w-]+):/g)].map(m => m[1]))];
  assert.ok(names.includes('--grid') && names.includes('--c'));
  assert.deepEqual(names.filter(name => !all.includes(`var(${name}`)), []);
});

// ---------------------------------------------------------------- words
/** What a menu says beside its rows, and how. */
const notes = frame => frame.doc.querySelectorAll('.pop p').map(p => [p.className, p.getAttribute('role'), words(p.innerHTML).trim()]);

test('the two project menus say the same, in the same place', async t => {
  const steps = async (codemie, frame, input) => {
    const said = { opened: notes(frame) };
    const type = async q => { await frame.type(input, q); await wait(280); await settle(); return notes(frame); };
    said.letter = await type('z');
    assert.equal(codemie.asked('projects.search').length, 0, 'one letter is no search yet');
    const held = codemie.hold('projects.search');
    said.looking = await type('orch');
    held.release();
    await settle();
    said.found = notes(frame);
    said.none = await type('zzz');
    codemie.fail('projects.search', 'offline');
    said.failed = await type('lan');
    codemie.heal('projects.search');
    codemie.data.projects = Array.from({ length: 30 }, (_, i) => ({ name: `quay-${i}`, title: `Quay ${i}` }));
    said.many = await type('quay');
    return said;
  };
  const first = await start(t, { role: 'admin' });
  await first.frame.show('assistants');
  await first.frame.click('pick-project', { page: 'assistants' });
  const one = await steps(first.codemie, first.frame, 'find-project');
  const second = await analytics(t);
  await second.frame.click('an-choose', { kind: 'projects' });
  const several = await steps(second.codemie, second.frame, 'an-look');
  assert.deepEqual(one, several);
  assert.deepEqual(one, {
    opened: [['pop-foot', null, 'Type two letters or more to find other projects.']], letter: [['pop-none', 'status', 'Type two letters or more to find other projects.']],
    looking: [['pop-none', 'status', 'Looking for more projects…']], found: [], none: [['pop-none', 'status', 'No project matches.']],
    failed: [['pop-none', null, 'Other projects couldn’t be read. Try again']], many: [['pop-foot', null, 'The first 20. Type more of the name to find others.']],
  });
});

test('a search that finds nothing says “No … matches” on each page', async t => {
  const { frame } = await analytics(t);
  const find = async (w, more = 0) => { await frame.type('an-find', 'zzz', { w }); await wait(more); await settle(); return words(frame.doc.querySelector(`[data-w=${w}]`).innerHTML); };
  assert.match(await find('where'), /No project matches\./);
  await frame.click('an-pick-by', { id: 'people' });
  assert.match(await find('where'), /No person matches\./);
  await frame.show('analytics', 'ai/people');
  assert.match(await find('people'), /No person matches\./);
});

test('one way to clear the filters and one way back, by words and by looks', async t => {
  const { frame, codemie } = await start(t);
  codemie.data.skills.push(skill('sk-x'));
  await frame.show('assistants');
  await frame.type('find', 'zzz', { page: 'assistants' });
  await wait(320);
  await settle();
  const clear = frame.find('clear').textContent;
  await frame.show('skills', 'sk-digest');
  const back = frame.find('go', { to: 'skills' });
  assert.deepEqual([back.textContent, back.className], ['Skills', 'btn ghost sm']);

  const page = (await analytics(t, { route: 'ai/people' })).frame;
  await page.change('an-period', 'last_7_days');
  assert.deepEqual([clear, page.find('an-clear').textContent], ['Clear filters', 'Clear filters']);
  await page.click('an-person', { key: 'u-mira.holt' });
  await settle();
  const ways = () => { const el = page.doc.querySelectorAll('[data-act=go]').find(b => b.dataset.to.startsWith('analytics/')); return [el.textContent, el.className]; };
  assert.deepEqual(ways(), ['People', back.className]);
  await page.click('an-session', { id: 'tr-1' });
  await settle();
  assert.deepEqual(ways(), ['mira.holt@example.com', back.className], 'to a page by its name');
  await page.show('analytics', 'ai/overview');
  await page.show('analytics', 'ai/session/tr-1');
  assert.equal(ways()[0], 'Overview');
});

test('a failure’s title and what follows it are two sentences, and old content is called the same', async t => {
  const { codemie, frame } = await start(t);
  await frame.show('skills', 'sk-digest');
  codemie.fail('skills.get', 'offline');
  await frame.show('assistants');
  assert.match(words(await frame.show('skills', 'sk-digest')), /Can’t reach codemie\.example\.com\. This is what was read before\. Try again/);
  codemie.data.assistants = Array.from({ length: 40 }, (_, i) => ({ ...codemie.data.assistants[1], id: `as-${i}`, name: `Helper ${i}` }));
  await frame.show('assistants');
  await frame.click('tab', { page: 'assistants', id: 'favorites' });
  await frame.click('tab', { page: 'assistants', id: 'project' });
  codemie.fail('assistants.list', 'offline');
  assert.match(words(await frame.click('more', { page: 'assistants' })), /Can’t reach codemie\.example\.com\. Check your network/);

  const page = await analytics(t);
  page.codemie.fail('analytics.get', 'offline');
  assert.match(words(await page.frame.click('an-refresh')), /Can’t reach codemie\.example\.com\. This is what was read before\. Try again/);
});

test('an ended sign-in and a project have one name each', async t => {
  const { frame } = await start(t, { state: 'expired' });
  assert.match(words(await frame.section()), /Your CodeMie sign-in has ended/);
  await frame.show('skills');
  assert.match(words(await frame.click('on-this-mac')), /Your CodeMie sign-in has ended\. Sign in again to see/);
  const again = await start(t);
  await again.frame.show('assistants');
  assert.equal(again.frame.doc.querySelector('.card .tag').textContent, 'Harbor', 'as in the menu above the cards');
});

test('80% is written so everywhere, as Connect does', () => {
  for (const file of ['README.md', 'plugin.json', 'main.js']) assert.doesNotMatch(readFileSync(new URL(`../plugins/codemie/${file}`, import.meta.url), 'utf8'), /[\d}] %/, file);
});

test('a fact that isn’t known has no row, a zero has one', () => {
  assert.equal(words(facts([['Branch', null], ['Model', ''], ['Agent', undefined], ['Turns', 0]])).trim(), 'Turns 0');
});

// ---------------------------------------------------------------- the keyboard
test('Return in a menu’s search picks its first row, once something is typed', async t => {
  const { frame, codemie } = await start(t, { role: 'admin' });
  await frame.show('assistants');
  await frame.click('pick-project', { page: 'assistants' });
  await frame.key('Enter');
  assert.notEqual(frame.menu(), '', 'nothing was typed');
  await frame.type('find-project', 'orch');
  await frame.key('Enter');
  assert.notEqual(frame.menu(), '', 'nothing is found yet');
  await wait(280);
  await settle();
  await frame.key('Enter', { isComposing: true });
  assert.notEqual(frame.menu(), '', 'that Return ends a word');
  await frame.key('Enter', { repeat: true });
  assert.notEqual(frame.menu(), '', 'nor does one that is held down');
  await frame.key('Enter');
  assert.deepEqual([frame.menu(), S.assistants.project, codemie.asked('assistants.list').at(-1).project], ['', 'orchard', 'orchard']);

  const page = await analytics(t);
  await page.frame.click('an-choose', { kind: 'projects' });
  await page.frame.type('an-look', 'orch');
  await wait(280);
  await settle();
  await page.frame.key('Enter');
  assert.deepEqual(last(page.codemie, 'summary').filters.projects, ['orchard']);
  await page.frame.type('an-look', '');
  await page.frame.key('Enter');
  assert.deepEqual(last(page.codemie, 'summary').filters.projects, ['orchard'], 'the first row would take the choice back');
});

test('a button that goes with its click hands the keyboard on', async t => {
  const { frame, codemie } = await start(t);
  codemie.fail('assistants.list', 'server');
  await frame.show('assistants');
  codemie.heal('assistants.list');
  await frame.click('again');
  assert.equal(frame.doc.activeElement.tagName, 'H1', '“Try again”: the page’s title');
  frame.doc.querySelector('[data-input=find]').focus();
  go('assistants');
  await settle();
  assert.equal(frame.doc.activeElement.dataset.input, 'find', 'the same page asked for again: what is still there keeps it');
  await frame.type('find', 'zzz', { page: 'assistants' });
  await wait(320);
  await settle();
  await frame.click('clear');
  assert.deepEqual([frame.doc.activeElement.dataset.input, frame.doc.activeElement.value], ['find', ''], '“Clear filters”: the search');
  codemie.data.assistants = [];
  await frame.click('tab', { page: 'assistants', id: 'favorites' });
  await frame.click('tab', { page: 'assistants', id: 'project' });
  frame.doc.querySelector('.blank [data-act=tab]').focus();
  await frame.doc.activeElement.click();
  await settle();
  assert.deepEqual([frame.doc.activeElement.getAttribute('role'), frame.doc.activeElement.dataset.id], ['tab', 'marketplace'], '“Marketplace”: its tab');
});

test('the last “Show more” goes: the keyboard goes on with what came', async t => {
  const { frame, codemie } = await start(t);
  codemie.data.assistants = Array.from({ length: 30 }, (_, i) => ({ ...codemie.data.assistants[1], id: `as-${i}`, name: `Helper ${i}` }));
  await frame.show('assistants');
  await frame.click('more', { page: 'assistants' });
  assert.equal(frame.doc.activeElement.textContent, 'Helper 24', 'the first of the new cards');
  frame.doc.focused = null;
  redraw();
  await settle();
  assert.equal(frame.doc.activeElement.tagName, 'BODY', 'once');
  await frame.click('tab', { page: 'assistants', id: 'favorites' });
  await frame.click('tab', { page: 'assistants', id: 'project' });
  const held = codemie.hold('assistants.list');
  await frame.click('more', { page: 'assistants' });
  frame.doc.querySelector('[data-input=find]').focus();
  held.release();
  await settle();
  assert.equal(frame.doc.activeElement.dataset.input, 'find', 'who went on by themselves stays there');
  const [chat] = codemie.data.chats;
  codemie.data.chats = Array.from({ length: 60 }, (_, i) => ({ ...chat, id: `ch-${i}`, name: `Chat ${i}`, folder: null, pinned: false }));
  await frame.show('chat', 'ch-1');
  const listed = new Set(frame.doc.querySelectorAll('.rail [data-act=chat]').map(b => b.dataset.id));
  for (let i = 0; i < 9 && frame.doc.querySelector('.rail [data-act=chats-more]'); i += 1) {
    frame.doc.querySelectorAll('.rail [data-act=chat]').forEach(b => listed.add(b.dataset.id));
    await frame.click('chats-more');
  }
  assert.ok(listed.size < 60, 'there was more to show');
  assert.equal(frame.doc.activeElement.dataset.id, `ch-${listed.size}`, 'the first of the new chats');
});
