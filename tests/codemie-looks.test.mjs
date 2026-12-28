// What every page owes its reader, whatever is on it: words that can be read in both themes, headings and
// tabs that a screen reader can follow, and names in any script.
import assert from 'node:assert/strict';
import test from 'node:test';
import { md } from '../plugins/codemie/ui/markdown.js';
import { compact, kb, usd } from '../plugins/codemie/ui/parts.js';
import { analytics, plain } from './helpers/analytics-page.mjs';
import { open } from './helpers/chat-page.mjs';
import { fakeCodemie } from './helpers/fake-codemie.mjs';
import { openFrame, settle } from './helpers/fake-frame.mjs';

const PAGES = [['chat', 'ch-1'], ['chat', 'new'], ['assistants', ''], ['assistants', 'as-ledger'], ['skills', ''], ['skills', 'sk-digest'], ['analytics', ''], ['analytics', 'ai/overview'], ['analytics', 'ai/people']];
const start = async t => { const codemie = fakeCodemie(t, { role: 'admin' }); return { codemie, frame: await openFrame(t, { codemie }) }; };

test('the palest text colour is for icons: words in it would be too pale in the light theme', async t => {
  const { frame } = await open(t);
  const css = frame.styles.join('\n').replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, , body]) => /(^|;)\s*color:var\(--text-3\)/.test(body)).map(([, selector]) => selector.trim());
  assert.ok(rules.length > 3);
  assert.deepEqual(rules.filter(s => !/(\.ic|\.chev|\.go\[aria-disabled=true\])$/.test(s)), []);
  assert.doesNotMatch(css, /\.go\{[^}]*color:#fff/, 'the arrow of Send on the dark theme’s blue');
});
test('the card in Settings takes the height of what it shows, never the window’s, and has no padding of its own', async t => {
  const { frame } = await start(t);
  await frame.card();
  const names = new Set(frame.main.querySelectorAll('[class]').flatMap(el => el.getAttribute('class').split(/\s+/)));
  const rules = [...frame.styles.join('\n').replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selector, body]) => [selector.trim(), body]);
  const high = rules.filter(([, body]) => /\d[dsl]?vh\b/.test(body)).map(([selector]) => selector);
  assert.ok(high.length > 2);
  assert.deepEqual(high.filter(selector => [...selector.matchAll(/\.([\w-]+)/g)].every(([, name]) => names.has(name))), []);
  assert.deepEqual(rules.filter(([selector]) => /data-view=(section|card)/.test(selector)), [], 'Connect’s frame does that');
  assert.doesNotMatch(rules.find(([selector]) => selector === '.cmx.set')[1], /padding|height/);
});
test('headings go down one step at a time, on every page', async t => {
  const { frame } = await start(t);
  for (const [id, route] of PAGES) {
    await frame.show(id, route);
    await settle();
    const levels = frame.doc.querySelectorAll('.cmx h1, .cmx h2, .cmx h3, .cmx h4').filter(h => !h.closest('.md') && !h.closest('.rail')).map(h => Number(h.tagName[1]));
    assert.equal(levels[0], 1, `${id}/${route}`);
    assert.ok(levels.every((n, i) => i === 0 || n <= levels[i - 1] + 1), `${id}/${route}: ${levels.join(' ')}`);
  }
});
test('a chosen tab names what it shows, and that names its tab', async t => {
  const { frame } = await start(t);
  for (const [id, route, rows] of [['assistants', '', 1], ['skills', '', 1], ['analytics', '', 1], ['analytics', 'ai/overview', 2], ['analytics', 'ai/people', 2]]) {
    await frame.show(id, route);
    await settle();
    const chosen = frame.doc.querySelectorAll('[role=tab][aria-selected=true]');
    assert.equal(chosen.length, rows);
    for (const tab of chosen) {
      const panel = frame.doc.querySelector(`[id="${tab.getAttribute('aria-controls')}"]`);
      assert.equal(panel?.getAttribute('role'), 'tabpanel', `${id}/${route}`);
      assert.equal(panel.getAttribute('aria-labelledby'), tab.getAttribute('id'));
    }
    for (const tab of frame.doc.querySelectorAll('[role=tab][aria-selected=false]')) assert.equal(tab.getAttribute('aria-controls'), null, 'what it would show isn’t there');
  }
  await frame.show('skills');
  await frame.click('tab', { page: 'skills', id: 'installed' });
  assert.ok(frame.doc.querySelector('[role=tabpanel] .rows'));
});
test('a field takes the direction of what is written in it', async t => {
  const { frame } = await open(t);
  const all = () => frame.doc.querySelectorAll('textarea, input').filter(el => !['checkbox', 'radio', 'date'].includes(el.getAttribute('type')) && el.getAttribute('readonly') === null);
  const check = where => { assert.ok(all().length); for (const el of all()) assert.equal(el.getAttribute('dir'), 'auto', where); };
  check('chat');
  await frame.click('new-folder');
  check('sheet');
  await frame.key('Escape');
  await frame.click('rate', { mark: 'down' });
  check('comment');
  await frame.key('Escape');
  await frame.show('assistants');
  check('assistants');
});
test('figures: just under the next unit, and thousands of dollars', () => {
  assert.deepEqual([999, 1000, 9_960, 999_499, 999_500, 999_949_999, 999_950_000, 999_950_000_000, 4.2e12].map(compact), ['999', '1K', '10K', '999K', '1M', '999.9M', '1B', '1T', '4.2T']);
  assert.deepEqual([999, 1024, 1_047_000, 1_048_575, 1_048_576].map(kb), ['999 B', '1 KB', '1022 KB', '1.0 MB', '1.0 MB']);
  assert.deepEqual([0, 0.004, 12.4, 1234.5, 1_234_567.891].map(usd), ['$0.00', 'under $0.01', '$12.40', '$1 234.50', '$1 234 567.89']);
});
test('a head of a table stands over its column, whatever the browser does with a `th`', async t => {
  let lines = [];
  let seen = 0;
  for (const route of ['insights', 'cli', 'ai/overview', 'ai/people', 'ai/repositories', 'ai/sessions', 'ai/person/u-1', 'ai/session/tr-1']) {
    const { frame } = await analytics(t, { route });
    lines = frame.styles.join('\n').split('\n');
    const heads = frame.doc.querySelectorAll('th');
    seen += heads.length;
    assert.deepEqual(heads.filter(th => !th.closest('table').matches('.tbl')).map(th => plain(th.innerHTML)), [], route);
  }
  assert.ok(seen > 10, `${seen} heads`);
  assert.match(md('| tide | m |\n|---|--:|\n| low | 1 |'), /<table class="tbl"><thead><tr><th>tide<\/th><th class="r">m<\/th>/);
  // WebKit puts a `th` in the middle unless it is told otherwise.
  const sideOf = selector => /[{;]text-align:([a-z]+)/.exec(lines.find(l => l.startsWith(`${selector}{`)))?.[1];
  assert.deepEqual(['.cmx .tbl :is(th,td)', '.cmx .tbl .r'].map(sideOf), ['start', 'right']);
});
test('a list and a table in an answer stand on the side their words begin', () => {
  assert.equal(md('- **גאות**\n- 1. שפל\n- low tide'), '<ul><li dir="rtl"><b>גאות</b></li><li dir="rtl"><ol><li dir="rtl">שפל</li></ol></li><li>low tide</li></ul>', 'the mark goes with its line');
  assert.match(md('| 1 | שעה | tide |\n|---|---|---|\n| 2 | 14:20 | low |'), /<table class="tbl" dir="rtl">/, 'the first column is where reading begins');
  assert.match(md('| time | גובה |\n|---|---|\n| שעה | 3 |'), /<table class="tbl"><thead>/);
});
test('code, a file and a picture’s address read from the left, also among words that run from the right', async t => {
  const { frame } = await open(t);
  const css = frame.styles.join('\n');
  assert.match(css, /\.cmx \.md :is\(\.code,code,\.file,\.remote\)\{direction:ltr;unicode-bidi:isolate\}/);
});
