// What an assistant did before it answered: steps as sentences, folded by the Activity level, and
// the calls that wait for the user. And the answer's Markdown while it still grows.
import test from 'node:test';
import assert from 'node:assert/strict';
import { askHtml, groupsOf, pickedApart, sentence, stepsHtml, waitingOf } from '../plugins/codemie/ui/steps.js';
import { growing, md } from '../plugins/codemie/ui/markdown.js';
import { tooMuch } from './helpers/work.mjs';

const EVIL = `"><img src=x onerror=alert(1)>'`;
let made = 0;
const step = (name, input, more = {}) => ({ id: `s-${++made}`, parent: null, kind: 'tool', name, input: typeof input === 'string' ? input : JSON.stringify(input ?? {}), output: 'ok', state: 'done', cut: false, ...more });
const remark = text => step(null, null, { kind: 'text', input: null, output: text });
const read = html => html.replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<[^>]*>/g, ' ').replace(/&#39;|&quot;/g, '"').replace(/\s+/g, ' ').trim();
const answer = (steps, more = {}) => ({ text: 'Done.', steps, files: [], assistant: 'as-ledger', state: 'done', seconds: 12, ...more });
const draw = (a, more = {}) => stepsHtml(a, { key: 'k', level: 'summary', open: new Set(), whole: new Map(), ...more });
/** The same with the calls that wait, which come under the answer’s text. */
const drawAll = (a, more) => draw(a, more) + askHtml(a, more);
const safe = html => assert.doesNotMatch(html, /<img|onerror=alert\(1\)>(?!&)/);

test('steps in a sentence', () => {
  const files = ['a.md', 'b.md', 'c.md'].map(path => step('read_file', { path }));
  const code = [step('search_code', { query: 'tide' }), step('search_code', { query: 'moon' })];
  assert.equal(sentence([...files, ...code]), 'Read 3 files, searched code twice');
  assert.equal(sentence([...files, ...code], { now: true }), 'Reading 3 files, searching code twice');
  assert.equal(sentence([files[0]]), 'Read a.md');
  assert.equal(sentence([...code, code[0]]), 'Searched code 3 times');
  assert.equal(sentence([step('Find issue', { jql: 'x' })]), 'Searched issues');
  assert.deepEqual(['send_mail', 'send_message', 'reply_to_message'].map(name => sentence([step(name)])), ['Sent mail', 'Sent a message', 'Sent a message']);
  const shell = step('run_shell_command', { command: 'ls' });
  assert.deepEqual([[shell], [shell, shell], [step('run_tests')], [step('execute_python'), step('execute_python')], [step('bash')]].map(list => sentence(list)),
    ['Ran a shell command', 'Ran 2 shell commands', 'Ran tests', 'Ran python twice', 'Ran a command']);
  assert.equal(sentence([step('mcp__tracker__get_issue', { key: 'TIDE-1' })]), 'Read an issue');
  assert.equal(sentence([step('get_issue', {}), step('get_issue', {})]), 'Read 2 issues');
  assert.equal(sentence([step('get_entry', {}), step('get_entry', {})]), 'Read 2 entries');
  assert.equal(sentence([step('create_issue', {}), step('Bash', { command: 'ls' })]), 'Created an issue, ran a command');
  assert.equal(sentence([step('list_branches', {})]), 'Listed branches');
  assert.equal(sentence([step('Harbor pilot', {}), step('Harbor pilot', {})]), 'Used Harbor pilot twice');
  assert.equal(sentence([step(null, 'x')]), 'Used a tool');
});

test('a long story ends after three parts', () => {
  const all = [step('read_file', { path: 'a' }), step('search_code'), step('create_issue'), step('run_tests'), step('delete_branch')];
  assert.equal(sentence(all, { most: 3 }), 'Read a, searched code, created an issue and 2 more');
});

test('a tool’s name or input of any shape makes a sentence, and no HTML', () => {
  for (const input of [null, '', '[]', '"text"', '{"path":', '{"path":{"a":1}}', '{"path":["x"]}', 'null', '42', '{"command":5}']) assert.match(sentence([step('read_file', input)]), /^Read /);
  for (const name of ['', '   ', '___', '123', 'GET', 'constructor', '__proto__', 'toString', EVIL]) {
    assert.match(sentence([step(name, '{}')]), /^\p{Lu}/u, JSON.stringify(name));
    safe(draw(answer([step(name, JSON.stringify({ path: EVIL }), { output: EVIL })]), { level: 'full' }));
  }
});

test('neighbours of one kind fold together; a remark, a helper and a refused call stand alone', () => {
  const steps = [step('read_file'), step('search_code'), remark('Now the issues.'), step('get_issue'), step('create_issue'), step('create_issue'), step('delete_file', {}, { state: 'denied' })];
  assert.deepEqual(groupsOf(steps).map(g => g.steps.length), [2, 1, 1, 2, 1]);
  const helper = step('Tide planner', { message: 'When?' });
  assert.deepEqual(groupsOf([step('read_file'), helper, step('read_file', {}, { parent: helper.id })]).map(g => [g.steps.length, g.inner?.length ?? 0]), [[1, 0], [1, 1]]);
  assert.deepEqual(groupsOf([step('send_mail', {}, { state: 'stopped' }), step('send_mail')]).map(g => g.steps.length), [1, 1]);
  assert.deepEqual(groupsOf([step('read_file', {}, { parent: 'nobody' })]).map(g => g.steps.length), [1], 'a step whose parent isn’t there is shown all the same');
});

test('the Activity level: Hidden has nothing after the answer, Summary one line that opens, Full every step', () => {
  const steps = [step('read_file', { path: 'a.md' }, { output: 'first file' }), step('search_code', { query: 'tide' }, { output: 'second' })];
  assert.equal(draw(answer(steps), { level: 'hidden' }), '');
  const summary = draw(answer(steps));
  assert.match(read(summary), /^Read a\.md, searched code · 12 s$/);
  assert.match(summary, /aria-expanded="false"/);
  assert.doesNotMatch(summary, /first file/);
  const [, key] = /data-key="([^"]+)"/.exec(summary);
  const opened = draw(answer(steps), { open: new Set([key]) });
  assert.match(opened, /aria-expanded="true"/);
  assert.match(read(opened), /Read a\.md Searched code tide$/, 'one row for each call');
  assert.doesNotMatch(opened, /first file/, 'a step opens by itself');
  const full = draw(answer(steps), { level: 'full' });
  assert.match(read(full), /Tool read_file/, 'with the name its author gave it');
  assert.match(full, /first file[\s\S]*second/);
  assert.equal(draw(answer([])), '');
});

test('one group of calls opens straight to them, with a remark beside it or without', () => {
  const calls = [step('read_file', { path: 'a.md' }), step('read_file', { path: 'b.md' })];
  const opened = steps => { const [, key] = /data-key="([^"]+)"/.exec(draw(answer(steps))); return read(draw(answer(steps), { open: new Set([key]) })); };
  assert.equal(opened(calls), 'Read 2 files · 12 s Read a.md Read b.md');
  assert.equal(opened([remark('First the notes.'), ...calls, remark('That was all.')]), 'Read 2 files · 12 s First the notes. Read a.md Read b.md That was all.');
  assert.match(opened([...calls, step('run_tests', {})]), /12 s Read 2 files Ran tests$/, 'two groups: each says what it did');
  const helper = step('Tide planner', {}, { id: 'h-1' });
  assert.match(opened([helper, step('read_file', { path: 'c.md' }, { parent: 'h-1' }), remark('Asked.')]), /Tide planner made 1 call Asked\.$/, 'a helper is one line that opens');
});

test('an assistant that hides its steps shows none at any level, but a call that waits', () => {
  const steps = [step('read_file', { path: 'a.md' })];
  assert.equal(draw(answer(steps), { level: 'full', hidden: true }), '');
  assert.match(read(draw(answer(steps, { state: 'running', text: '' }), { level: 'full', hidden: true })), /^Working…$/);
  const html = drawAll(answer([...steps, step('create_issue', {}, { state: 'waiting' })], { state: 'waiting', text: '' }), { level: 'full', hidden: true });
  assert.match(html, /data-act="review"/);
  assert.doesNotMatch(html, /a\.md/);
});

test('while it works: what it does now, and a line when nothing runs', () => {
  const steps = [step('read_file', { path: 'a.md' }), step('read_file', { path: 'b.md' }, { state: 'running', output: null })];
  assert.match(read(draw(answer(steps, { state: 'running', text: '' }))), /Reading 2 files…/);
  assert.match(read(draw(answer([steps[0]], { state: 'running', text: '' }))), /Read a\.md Thinking…/);
  assert.match(read(draw(answer([], { state: 'running', text: '' }))), /^Thinking…$/);
  assert.doesNotMatch(draw(answer([steps[0]], { state: 'running', text: 'The answer' })), /Thinking/);
  assert.match(read(draw(answer([], { state: 'running', text: '' }), { level: 'hidden' })), /^Working…$/);
});

test('calls that wait stay open at every level, with Review and Don’t allow, and nothing is claimed', () => {
  const steps = [step('read_file', { path: 'a.md' }), step('Create issue', { title: EVIL }, { state: 'waiting', output: null }), step('delete_file', {}, { state: 'waiting', output: null })];
  assert.deepEqual(waitingOf(steps).map(s => s.name), ['Create issue', 'delete_file']);
  for (const level of ['hidden', 'summary', 'full']) {
    const html = drawAll(answer(steps, { state: 'waiting', text: '' }), { level });
    assert.match(read(html), /2 tools wait for your OK/);
    assert.match(read(html), /Create issue[\s\S]*delete_file/);
    assert.equal((html.match(/data-act="review"/g) ?? []).length, 1, 'one Review for all of them');
    assert.equal((html.match(/data-act="deny"/g) ?? []).length, 1);
    assert.doesNotMatch(read(html), /\ballowed\b/i);
    safe(html);
  }
  assert.match(askHtml(answer([], { state: 'waiting' }), { busy: true }), /aria-disabled="true"/);
  assert.match(read(askHtml(answer([], { state: 'waiting' }))), /waits for your OK/, 'also when the service names no call');
  assert.equal(askHtml(answer(steps, { state: 'done' })), '', 'nothing to decide once it ended');
});

test('a call that still waited when the answer went on or ended is never said to have run', () => {
  const steps = [step('read_file', { path: 'a.md' }), step('send_mail', { to: 'mira@example.com' }, { state: 'waiting', output: null }), step('delete_page', {}, { state: 'waiting', output: null })];
  for (const state of ['running', 'stopped', 'error', 'done']) {
    for (const level of ['summary', 'full']) {
      const words = read(draw(answer(steps, { state }), { level }));
      assert.doesNotMatch(words, /Sent mail|Deleted/i, `${state}, ${level}`);
      if (state === 'running' || level === 'full') assert.match(words, /Waited for your OK: send_mail[\s\S]*Waited for your OK: delete_page/, `${state}, ${level}`);
    }
  }
  assert.match(read(draw(answer(steps, { state: 'stopped' }))), /Read a\.md · 2 calls waited for your OK/);
  assert.match(read(draw(answer([steps[1]], { state: 'stopped' }))), /^One call waited for your OK/);
});

test('what the service says of a step is what is shown', () => {
  const html = read(draw(answer([step('create_issue', {}, { state: 'denied' }), step('read_file', { path: 'a' }, { state: 'error' }), step('read_file', { path: 'b' }, { state: 'stopped' })]), { level: 'full' }));
  assert.match(html, /Not allowed: create_issue/);
  assert.match(html, /failed/);
  assert.match(html, /stopped/);
});

test('a long output is cut on screen, and one the service cut has a way to the rest', () => {
  const lines = Array.from({ length: 60 }, (_, i) => `line ${i}`).join('\n');
  const s = step('read_file', { path: 'a.md' }, { output: lines, cut: true });
  const html = draw(answer([s]), { level: 'full', stored: true });
  assert.doesNotMatch(html, /line 40/);
  assert.match(read(html), /Show all 60 lines/);
  assert.match(html, new RegExp(`data-act="step-rest"[^>]*data-step="${s.id}"`));
  assert.doesNotMatch(draw(answer([s]), { level: 'full' }), /step-rest/, 'not before the answer is stored');
  const whole = new Map([[`k/${s.id}`, { input: '{"path":"a.md"}', output: `${lines}\nthe very end` }]]);
  const rest = draw(answer([s]), { level: 'full', stored: true, whole, open: new Set([`k/${s.id}:all`]) });
  assert.match(rest, /the very end/);
  assert.doesNotMatch(rest, /step-rest/);
});

test('a remark between two calls is Markdown, escaped', () => {
  const html = draw(answer([step('read_file'), remark(`**Now** ${EVIL}`)]), { level: 'full' });
  assert.match(html, /<b>Now<\/b>/);
  safe(html);
});

test('arguments are drawn as a list when they are one', () => {
  assert.deepEqual(pickedApart('{"title":"Tide","labels":["a","b"],"deep":{"x":1}}'), [['title', 'Tide'], ['labels', '["a","b"]'], ['deep', '{"x":1}']]);
  assert.equal(pickedApart('not json'), null);
  assert.equal(pickedApart('[1]'), null);
});

test('an answer that grows: at every length the finished blocks and the rest are the whole', () => {
  const text = '# Tides\r\n\r\nLow **tide** at 14:20.\nSecond line\n\n- one\n- two\n  - deep\n\n  more\n1. first\n\ntext\na|b\n-|-\n1|2\n\n```js\nlet a = 1;\n\n- no list\n```\nafter\n---\n> said\n> twice\nlazy\n\n***\n\n~~~\nopen';
  const g = growing();
  let kept = 0;
  for (let n = 0; n <= text.length; n += 1) {
    const { past, now } = g(text.slice(0, n));
    assert.equal(past.join('') + now, md(text.slice(0, n)), JSON.stringify(text.slice(0, n)));
    assert.ok(past.length >= kept, 'a finished block stays finished');
    kept = past.length;
  }
  assert.ok(kept > 8);
  const start = g('Another answer');
  assert.deepEqual([start.past, start.now], [[], '<p>Another answer</p>'], 'a shorter text starts afresh');
});

test('an answer that grows by pieces of any size', () => {
  const pieces = ['a', '\n', '\n\n', '- x', ' ', '|', '-|-', '```', '> ', '#', '# h\n', '1. ', '\r', '\r\n', '**b**', '---', '  ', '[x](https://a.example.com)'];
  let seed = 7;
  const next = n => { seed = (seed * 48271) % 2147483647; return seed % n; };
  for (let run = 0; run < 300; run += 1) {
    const g = growing();
    let text = '';
    for (let i = 0; i < 24; i += 1) {
      text += pieces[next(pieces.length)];
      const { past, now } = g(text);
      assert.equal(past.join('') + now, md(text), JSON.stringify(text));
    }
  }
});

test('finished blocks aren’t parsed again', () => {
  // 600 paragraphs, each drawn as it came, against all of them anew each time.
  const grow = draw => () => {
    let text = '';
    for (let i = 0; i < 600; i += 1) { text += `Paragraph ${i} with **bold** and \`code\` in it.\n\n`; draw(text); }
  };
  assert.equal(tooMuch(grow(growing()), grow(md), 0.3), '');
});

test('many steps of one helper are no more work than as many of nobody’s', () => {
  const many = parent => [step('ask', {}, { id: 'helper' }), ...Array.from({ length: 20_000 }, (_, i) => step('read_file', {}, { id: `r-${i}`, parent }))];
  const [inside, alone] = [many('helper'), many(null)];
  assert.equal(groupsOf(inside)[0].inner[0].steps.length, 20_000);
  assert.equal(tooMuch(() => groupsOf(inside), () => groupsOf(alone), 4), '');
});

test('a call that was stopped isn’t said to have run; of one that still “runs” in an answer that ended, only that no result came', () => {
  const steps = [step('read_file', { path: 'a.md' }), step('send_mail', {}, { state: 'stopped', output: null }), step('delete_page', {}, { state: 'running', output: null })];
  for (const level of ['summary', 'full']) {
    const words = read(draw(answer(steps, { state: 'stopped' }), { level }));
    assert.doesNotMatch(words, /Sent mail|Deleted|Deleting/, level);
    assert.match(words, /Read a\.md · one call stopped · one call without a result/, level);
  }
  for (const state of ['stopped', 'done']) {
    const all = read(draw(answer(steps, { state }), { level: 'full' }));
    assert.match(all, /Stopped: send_mail.*No result came: delete_page/);
    assert.doesNotMatch(all, /Stopped: delete_page/, 'nobody said so, and it may have run');
  }
  assert.doesNotMatch(draw(answer(steps, { state: 'error' }), { level: 'full' }), /class="spin"/);
});

test('a helper’s row counts only the calls that ran, and a helper that didn’t run isn’t said to have worked', () => {
  const row = (helper, ...inner) => read(draw(answer([step('Tide planner', { message: 'When?' }, { id: 'h', ...helper }), ...inner.map(([name, state]) => step(name, {}, { parent: 'h', state }))]), { level: 'full' }));
  assert.match(row({}, ['get_tide', 'done'], ['send_mail', 'denied'], ['delete_page', 'waiting'], ['read_file', 'stopped']), /Tide planner made 1 call /);
  assert.doesNotMatch(row({}, ['send_mail', 'denied']), /made/);
  assert.match(row({ state: 'denied' }, ['send_mail', 'denied']), /Not allowed: Tide planner/);
  assert.match(row({ state: 'waiting' }, ['send_mail', 'waiting']), /Waited for your OK: Tide planner/);
  assert.match(row({ state: 'stopped' }, ['send_mail', 'stopped']), /Stopped: Tide planner/);
  assert.doesNotMatch(row({ state: 'error' }, ['send_mail', 'denied']), /answered/);
});

test('calls that name themselves or each other as parents are still an answer one can read', () => {
  for (const ring of [['a', 'a'], ['a', 'b', 'c']]) {
    const steps = [...new Set(ring)].map((id, i, all) => step('get_tide', {}, { id, parent: ring[0] === ring[1] ? id : all[(i + 1) % all.length] }));
    for (const level of ['summary', 'full']) assert.match(read(draw(answer(steps, { seconds: null }), { level })), /Worked on it/, `${ring} ${level}`);
  }
});

test('the level Hidden has one line while a tool runs, what it does now; an assistant that hides its steps says less', () => {
  const steps = [step('read_file', { path: 'a.md' }), step('search_code', {}, { state: 'running', output: null })];
  const words = (list, more, a = {}) => read(draw(answer(list, { state: 'running', text: '', ...a }), { level: 'hidden', ...more }));
  assert.equal(words(steps), 'Searching code…');
  assert.equal(words(steps, {}, { text: 'So far' }), 'Searching code…');
  assert.equal(words([steps[0]]), 'Working…', 'between two calls nothing is claimed');
  assert.equal(words(steps, { hidden: true }), 'Working…');
  assert.equal(draw(answer(steps, { state: 'done' }), { level: 'hidden' }), '');
});

test('the box for calls that wait: names and targets of any kind are text', () => {
  const html = askHtml(answer([step(EVIL, { path: EVIL }, { state: 'waiting' }), step('delete_page', { title: EVIL }, { state: 'waiting' })], { state: 'waiting' }));
  safe(html);
  assert.doesNotMatch(html, /<(?!\/?(div|b|p|ul|li|span|button|svg|path|circle|rect)\b)/);
  assert.match(html, /&lt;img/);
});
