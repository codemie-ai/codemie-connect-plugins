// The CodeMie plugin's page kit: Markdown to a fixed set of elements, errors in words, pages that
// open and close, the four states of the account.
import test from 'node:test';
import assert from 'node:assert/strict';
import { md } from '../plugins/codemie/ui/markdown.js';
import { btn, call, copy, esc, go, guard, icon, on, page, S, took } from '../plugins/codemie/ui/kit.js';
import { fakeCodemie, installed, ORIGIN } from './helpers/fake-codemie.mjs';
import { openFrame, settle } from './helpers/fake-frame.mjs';
import { tooMuch } from './helpers/work.mjs';

/** The elements of a piece of HTML, as `name attribute attribute`. */
const elements = html => [...html.matchAll(/<([a-z][a-z0-9]*)((?:\s+[a-z-]+(?:="[^"]*")?)*)\s*\/?>/gi)]
  .map(([, name, rest]) => [name, ...[...rest.matchAll(/([a-z-]+)(?:="[^"]*")?/gi)].map(a => a[1])]);
const KNOWN = new Set(['p', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol', 'li', 'blockquote', 'hr', 'br', 'b', 'i', 'del', 'code', 'pre', 'a', 'div', 'span',
  'button', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'svg', 'path', 'circle', 'rect']);
function safe(html) {
  for (const [name, ...attributes] of elements(html)) {
    assert.ok(KNOWN.has(name.toLowerCase()), `<${name}> isn’t one of Markdown’s elements`);
    assert.ok(!attributes.some(a => /^on/i.test(a) || a === 'style'), `<${name}> carries ${attributes}`);
  }
  assert.equal((html.match(/</g) ?? []).length, (html.match(/<\/?[a-z][a-z0-9]*(?:\s+[a-z-]+(?:="[^"<>]*")?)*\s*\/?>/gi) ?? []).length, 'every “<” starts an element of ours');
  for (const [, href] of html.matchAll(/href="([^"]*)"/g)) assert.match(href, /^https:\/\//);
}

test('esc covers text and attributes', () => {
  assert.equal(esc(`<b a="1" c='2'>&`), '&lt;b a=&quot;1&quot; c=&#39;2&#39;&gt;&amp;');
  assert.equal(esc(null), '');
});

test('how long something took is written one way: seconds while they matter, then minutes and hours', () => {
  const said = [0.34, 4.2, 9.97, 38, 59.7, 119.7, 125, 599.8, 2529, 3600, 3900, 37 * 3600 + 120];
  assert.deepEqual(said.map(took), ['0.3 s', '4.2 s', '10 s', '38 s', '1 min', '2 min', '2 min 5 s', '10 min', '42 min', '1 h', '1 h 5 min', '37 h 2 min']);
});

test('markdown: the usual elements', () => {
  assert.equal(md('One **two** *three* `4 < 5` ~~six~~'), '<p>One <b>two</b> <i>three</i> <code>4 &lt; 5</code> <del>six</del></p>');
  assert.equal(md('# Top\n\ntext'), '<h3>Top</h3><p>text</p>');
  assert.equal(md('a\nb'), '<p>a\nb</p>');
  assert.equal(md('a  \nb'), '<p>a<br>b</p>');
  assert.equal(md('> said\n> twice'), '<blockquote><p>said\ntwice</p></blockquote>');
  assert.equal(md('---'), '<hr>');
  assert.equal(md('***all of it***'), '<p><b><i>all of it</i></b></p>');
  assert.equal(md('snake_case_name and 2 * 3 * 4'), '<p>snake_case_name and 2 * 3 * 4</p>');
  assert.equal(md('\\*not\\* so'), '<p>*not* so</p>');
  assert.equal(md('**bold with `a ** b` inside**'), '<p><b>bold with <code>a ** b</code> inside</b></p>');
  assert.equal(md(''), '');
  assert.equal(md(null), '');
});

test('markdown: nested lists keep their levels', () => {
  assert.equal(md('- a\n  - b\n    - c\n- d'), '<ul><li>a<ul><li>b<ul><li>c</li></ul></li></ul></li><li>d</li></ul>');
  assert.equal(md('3. a\n   - b\n4. c'), '<ol start="3"><li>a<ul><li>b</li></ul></li><li>c</li></ol>');
  assert.equal(md('1. a\n\n   more\n2. b'), '<ol><li>a<p>more</p></li><li>b</li></ol>');
  assert.match(md('- [x] done\n- [ ] open'), /<li>☑ done<\/li><li>☐ open<\/li>/);
  assert.match(md('- a\n  ```js\n  x\n  ```\n- b'), /<li>a<div class="code">[\s\S]*<code>x<\/code>[\s\S]*<\/li><li>b<\/li>/);
});

test('markdown: tables, and none wider than its head', () => {
  const html = md('| Day | High |\n|---|--:|\n| Mon | **3** |\n| Tue | 4 | extra |\n| `a\\|b` |');
  assert.match(html, /<thead><tr><th>Day<\/th><th class="r">High<\/th><\/tr><\/thead>/);
  assert.match(html, /<tr><td>Mon<\/td><td class="r"><b>3<\/b><\/td><\/tr>/);
  assert.doesNotMatch(html, /extra/);
  assert.match(html, /<code>a\|b<\/code>/);
});

test('markdown: code has its language and a Copy button, also while it is still coming', () => {
  const html = md('```js\nif (a < b) {}\n```');
  assert.match(html, /<span>js<\/span><button type="button" class="link" data-act="copy-code">Copy<\/button>/);
  assert.match(html, /<pre><code>if \(a &lt; b\) \{\}<\/code><\/pre>/);
  assert.match(md('```\nhalf'), /<code>half<\/code>/);
  assert.match(md('```"><img src=x>\nhalf\n```'), /<span>&quot;&gt;&lt;img<\/span>/);
});

test('markdown: HTML is text; no script, handler or foreign address gets through', () => {
  const hostile = [
    '<script>alert(1)</script>', '<img src=x onerror=alert(1)>', '<a href="javascript:alert(1)">x</a>',
    '[x](javascript:alert(1))', '[x](JaVaScRiPt:alert(1))', '[x]( javascript:alert(1))', '[x](data:text/html,<script>1</script>)',
    '[x](https://a.example.com/"onmouseover="alert(1))', '[x](https://a.example.com/" onmouseover="alert(1))', '![x](data:image/svg+xml,<svg onload=1>)',
    '![" onerror="alert(1)](https://a.example.com/a.png)', '[x](vbscript:1)', '[x](//evil.example.com)', '[x](file:///etc/hosts)',
    '<https://a.example.com/"onclick=1>', '`</code><script>1</script>`', '```\n</code></pre><script>1</script>\n```',
    '| <img src=x onerror=1> |\n|---|\n| <svg/onload=1> |', '# <iframe src=x>', '> <style>*{}</style>', '- <b onclick=1>', '[<img src=x>](https://a.example.com)',
    '![x](sandbox:/v1/files/abc"onclick="1)', '[x](sandbox:/v1/files/../../secret)', '\u0000<b>\u0000', '&lt;script&gt;',
    '[a\\](https://a.example.com)<script>', '**<script>**1**</script>**',
  ];
  for (const text of hostile) safe(md(text));
  safe(md(hostile.join('\n\n')));
  safe(md(hostile.join(' ')));
  for (const text of hostile.slice(3, 7)) assert.doesNotMatch(md(text), /href/, text);
  assert.doesNotMatch(md('[Sign in](https://codemie.example.com@evil.example.net/)'), /href/, 'an address that hides its host');
});

test('markdown: https links open through Connect, a picture from another site is a link', () => {
  assert.equal(md('[the *guide*](https://docs.example.com/a?b=1&c=2 "t")'),
    '<p><a href="https://docs.example.com/a?b=1&amp;c=2" title="https://docs.example.com/a?b=1&amp;c=2">the <i>guide</i></a></p>');
  assert.match(md('see https://docs.example.com/a_(b).'), /<a href="https:\/\/docs\.example\.com\/a_\(b\)"[^>]*>https:\/\/docs\.example\.com\/a_\(b\)<\/a>\.<\/p>/);
  const picture = md('![A chart](https://pictures.example.net/c.png)');
  assert.doesNotMatch(picture, /<img|src=/);
  assert.match(picture, /<a class="remote" href="https:\/\/pictures\.example\.net\/c\.png"/);
  assert.match(picture, /Picture on pictures\.example\.net: A chart/);
});

test('markdown: a file CodeMie made is a button with its token', () => {
  const files = [{ file: 'QUJD', name: 'tide "table".csv', type: 'text/csv', picture: false }];
  assert.match(md('[here](sandbox:/v1/files/QUJD)', { files }), /<button type="button" class="file" data-act="file" data-file="QUJD" data-name="tide &quot;table&quot;\.csv" title="/);
  assert.match(md('![A chart](sandbox:/v1/files/WFla+/=)'), /data-file="WFla\+\/=" data-name="A chart" data-picture="true"/);
});

test('markdown: inside a link nothing else can be pressed', () => {
  const html = md('[![chart](sandbox:/v1/files/abc) and [more](https://codemie.example.com/b)](https://codemie.example.com/a)');
  assert.doesNotMatch(html, /<button/);
  assert.ok((html.match(/<a /g) ?? []).length <= 1, html);
  safe(html);
});

test('markdown takes time in step with the length of the text', () => {
  const pieces = ['word **bold** `code` [a](https://a.example.com) ', '[', '*a ', '**a', '`', '`a``b', '![', '[a](', '[a](https://a.example.com/', '_a', '|a', '| a |\n|---|\n', '> ',
    '- ', '- a\n  ', '<', '(', '\\', '~~', '***', 'https://', '    ', '\n', '#', '# a #\n', '1. a\n', '```\n', '[[a]', ')]('];
  // The same length at once and in 16 parts: about the same work when it is in step, 16 times as much when it grows with the square.
  for (const piece of pieces) {
    const part = piece.repeat(Math.ceil(25_000 / piece.length));
    const whole = part.repeat(16);
    assert.equal(tooMuch(() => md(whole), () => { for (let i = 0; i < 16; i += 1) md(part); }, 4), '', JSON.stringify(piece));
  }
});

test('an unknown icon draws nothing', () => {
  assert.match(icon('search'), /^<svg class="ic" [^>]*aria-hidden="true">/);
  assert.equal(icon('no-such-icon'), '');
});

test('the service’s errors come in words, with its own message beside them', async t => {
  const codemie = fakeCodemie(t);
  await (await openFrame(t, { codemie })).show('assistants');
  const said = {};
  for (const code of ['signed_out', 'expired', 'offline', 'permission', 'not_found', 'unavailable', 'slow', 'limit', 'busy', 'cancelled', 'bad', 'server']) {
    codemie.fail('assistants.categories', code, `raw ${code}`);
    const e = await call('assistants.categories').then(() => assert.fail(), x => x);
    assert.equal(e.code, code);
    assert.doesNotMatch(e.message, /raw|undefined|null|_/, code);
    assert.equal(e.detail, `raw ${code}`);
    S.account.state = 'in';
    said[code] = e.message;
  }
  assert.equal(new Set(Object.values(said)).size, 12, 'each code has its own words');
  assert.match(said.offline, /codemie\.example\.com/);
});

test('“busy” and “gone” mean several things: Connect’s own words say which, and its general ones say no more than ours', async t => {
  const codemie = fakeCodemie(t);
  const frame = await openFrame(t, { codemie });
  page('test', { label: 'Test', view: () => btn('Delete', 'test-delete') });
  on('test-delete', () => call('chat.remove', { chat: 'ch-1' }));
  await frame.show('test');
  const told = async (code, message) => { codemie.fail('chat.remove', code, message); await frame.click('test-delete'); return frame.notices.at(-1); };
  assert.equal(await told('busy', 'CodeMie is still answering in this chat. Stop it first'), 'CodeMie is still answering in this chat. Stop it first.');
  assert.equal(await told('not_found', "The folder of this skill isn't there any more. Install it again, or take it off the list"), "The folder of this skill isn't there any more. Install it again, or take it off the list.");
  assert.equal(await told('not_found', "CodeMie doesn't have this, or has it no more"), 'This isn’t there any more. It was deleted, or your account can no longer see it.');
  const busy = await told('busy', 'CodeMie is still busy with this');
  assert.doesNotMatch(busy, /open|asking|dialog/, 'nothing need be open');
  assert.match(busy, /Try again/);
});

test('a cancelled dialog is quiet; another failure in a click is told once', async t => {
  const codemie = fakeCodemie(t);
  const frame = await openFrame(t, { codemie });
  page('test', { label: 'Test', view: () => btn('Install', 'test-install') + btn('Slip', 'test-throws') });
  on('test-install', () => call('skills.install', { id: 'sk-digest' }));
  await frame.show('test');
  codemie.answer = false;
  await frame.click('test-install');
  assert.deepEqual(frame.notices, []);
  codemie.answer = true;
  codemie.screen = false;
  await frame.click('test-install');
  assert.equal(frame.notices.length, 1);
  on('test-throws', () => { throw new Error('a slip of ours'); });
  await frame.click('test-throws');
  assert.equal(frame.notices.length, 2);
});

test('a page opens for each new route and closes when it leaves the screen', async t => {
  const frame = await openFrame(t, { codemie: fakeCodemie(t) });
  const seen = [];
  page('test', { label: 'Test', state: () => ({ n: 0 }), view: r => `<p>${r}</p>`, open: r => seen.push(`open ${r}`), close: () => seen.push('close') });
  assert.equal(await frame.show('test', 'a'), '<p>a</p>');
  frame.html();
  await frame.show('test', 'b');
  await frame.hide();
  await frame.hide();
  await frame.show('test', 'b');
  await frame.show('skills');
  assert.deepEqual(seen, ['open a', 'open b', 'close', 'open b', 'close']);
  assert.deepEqual(S.test, { n: 0 });
});

test('the test frame sees a field whose value changed and wasn’t drawn again, but for the one being typed in', async t => {
  const frame = await openFrame(t, { codemie: fakeCodemie(t) });
  const field = (id, v) => `<input data-input="test-${id}" value="${esc(v)}">`;
  page('test', { label: 'Test', state: () => ({ a: '', b: 'one' }), view: () => field('a', S.test.a) + field('b', S.test.b) });
  on('test-a', el => { S.test.a = el.value; });
  await frame.show('test');
  await frame.type('test-a', 'typed');
  S.test.b = 'two';
  assert.throws(() => frame.html(), /nobody asked for a redraw/);
  S.test.b = 'one';
  frame.html();
});

test('guard: only the newest request counts, and none after the page closed', () => {
  const g = guard();
  const first = g.take();
  const second = g.take();
  assert.equal(first(), false);
  assert.equal(second(), true);
  g.drop();
  assert.equal(second(), false);
});

test('copy says when Connect’s clipboard limit cut the text', async t => {
  const frame = await openFrame(t, { codemie: fakeCodemie(t) });
  copy('short');
  copy('x'.repeat(10_001));
  assert.equal(frame.copied.length, 2);
  assert.match(frame.notices[0], /^Copied\.$/);
  assert.match(frame.notices[1], /first 10 000 characters/);
});

test('the account: signed out, ended, offline, and still looking', async t => {
  for (const id of ['assistants', 'skills']) {
    const out = await (await openFrame(t, { codemie: fakeCodemie(t, { state: 'out' }) })).show(id);
    assert.match(out, /Sign in to use CodeMie here/);
    assert.match(out, /data-act="sign-in"/);
    const ended = await (await openFrame(t, { codemie: fakeCodemie(t, { state: 'expired' }) })).show(id);
    assert.match(ended, /Your CodeMie sign-in has ended/);
    assert.match(ended, /data-act="sign-in"/);
    const codemie = fakeCodemie(t);
    codemie.fail('account.get', 'offline');
    const frame = await openFrame(t, { codemie });
    const offline = await frame.show(id);
    assert.match(offline, /Can’t reach CodeMie/);
    assert.match(offline, /data-act="again"/);
    codemie.heal('account.get');
    assert.match(await frame.click('again'), /class="cards"/, 'back online, the page fills');
    const slow = fakeCodemie(t);
    const held = slow.hold('account.get');
    const waiting = await openFrame(t, { codemie: slow });
    assert.match(await waiting.show(id), /role="status"/);
    held.release();
    await settle();
    assert.match(waiting.html(), /class="cards"/);
  }
});

test('any trouble with the account has words and a way on', async t => {
  for (const code of ['server', 'slow', 'busy', 'limit', 'permission', 'unavailable', 'bad']) {
    const codemie = fakeCodemie(t);
    codemie.fail('account.get', code, 'raw words');
    const html = await (await openFrame(t, { codemie })).show('assistants');
    assert.match(html, /<b>[^<]+<\/b>/, code);
    assert.match(html, /data-act="again"/, code);
  }
});

test('signing in: Connect asks, the page goes on; a No is quiet; a new account starts afresh', async t => {
  const codemie = fakeCodemie(t, { state: 'out' });
  const frame = await openFrame(t, { codemie });
  await frame.show('assistants');
  codemie.answer = false;
  assert.match(await frame.click('sign-in'), /Sign in to use CodeMie here/);
  assert.deepEqual(frame.notices, []);
  codemie.answer = true;
  assert.match(await frame.click('sign-in'), /Ledger reader/);
  assert.ok(frame.hosted.some(h => h.name === 'account'), 'the host half hears it, for the widget');
  S.assistants.q = 'tide';
  await frame.section();
  await frame.click('sign-out');
  assert.match(await frame.show('assistants'), /Sign in to use CodeMie here/);
  assert.equal(S.assistants.q, '', 'nothing of the old account stays');
  assert.doesNotMatch(JSON.stringify(S), /Ledger reader|Mira Holt/);
});

test('a session that ends while a page is open is said at once, and the page fills after signing in', async t => {
  const codemie = fakeCodemie(t);
  const frame = await openFrame(t, { codemie });
  await frame.show('assistants');
  codemie.data.account.state = 'expired';
  assert.match(await frame.click('tab', { page: 'assistants', id: 'marketplace' }), /Your CodeMie sign-in has ended/);
  assert.match(await frame.click('sign-in'), /Lamp keeper/);
});

test('another account, seen when a page opens: nothing of the first stays, and the page fills', async t => {
  const codemie = fakeCodemie(t, { state: 'expired' });
  const frame = await openFrame(t, { codemie });
  assert.match(await frame.show('assistants'), /sign-in has ended/);
  S.assistants.q = 'tide';
  await frame.hide();
  Object.assign(codemie.data.account, { state: 'in', username: 'oskar.lind', name: 'Oskar Lind' });
  assert.match(await frame.show('assistants'), /class="cards"[\s\S]*Ledger reader/);
  assert.equal(S.assistants.q, '');
});

test('chat and analytics opened first: the account is read there too', async t => {
  for (const [id, shown] of [['chat', /data-input="draft"/], ['analytics', /data-act="an-period"/]]) {
    assert.match(await (await openFrame(t, { codemie: fakeCodemie(t) })).show(id), shown, id);
    const frame = await openFrame(t, { codemie: fakeCodemie(t, { state: 'out' }) });
    assert.match(await frame.show(id), /data-act="sign-in"/, id);
    assert.match(await frame.click('sign-in'), shown, id);
  }
});

test('settings: who is signed in, the assistant for a new chat, how much of the steps to show', async t => {
  for (const [role, words] of [['member', 'Member'], ['project_admin', 'Project admin'], ['auditor', 'Auditor'], ['admin', 'Admin']]) {
    const codemie = fakeCodemie(t, { role });
    codemie.data.account.name = 'Mira <Holt>';
    const frame = await openFrame(t, { codemie });
    const html = await frame.section();
    assert.match(html, /Mira &lt;Holt&gt;/);
    assert.match(html, new RegExp(`${words} · ${ORIGIN.slice(8).replaceAll('.', '\\.')}`));
    assert.match(html, /data-act="sign-out"/);
    assert.match(html, /<option value="as-ledger">Ledger reader<\/option>/, 'favorites are offered');
    await frame.change('setting', 'as-ledger', { key: 'assistant' });
    await frame.change('setting', 'full', { key: 'steps' });
    assert.deepEqual(frame.hosted.filter(h => h.name === 'set').map(h => h.args), [{ key: 'assistant', value: 'as-ledger' }, { key: 'steps', value: 'full' }]);
    const after = await frame.section();
    assert.match(after, /<option value="as-ledger" selected>/);
    assert.match(after, /<option value="full" selected>/);
  }
  const out = await (await openFrame(t, { codemie: fakeCodemie(t, { state: 'out' }) })).section();
  assert.match(out, /Not signed in/);
  assert.match(out, /data-act="sign-in"/);
});

test('⌘K, a meeting’s menu and the pages: what the plugin adds to Connect', async t => {
  const frame = await openFrame(t, { codemie: fakeCodemie(t) });
  assert.deepEqual(frame.activities.map(a => [a.id, a.label]), [['chat', 'Chat'], ['assistants', 'Assistants'], ['skills', 'Skills'], ['analytics', 'Analytics']]);
  assert.deepEqual(frame.palette.map(p => p.label), ['New CodeMie chat', 'CodeMie assistants', 'CodeMie skills', 'CodeMie analytics']);
  for (const item of frame.palette) item.run();
  assert.deepEqual(frame.went, ['chat/new', 'assistants', 'skills', 'analytics']);
  for (const id of ['chat', 'assistants', 'skills', 'analytics']) assert.match(await frame.show(id), /<h1/, id);
  const own = frame.styles.filter(css => css.includes('{'));
  assert.deepEqual([own.length, frame.styles.length], [3, 5], 'and one each for the icons and the diagrams, empty at first');
  assert.deepEqual(frame.sheets.flatMap(x => x.cssRules), []);
  assert.ok(own.every(css => css.includes('.cmx')), 'the base styles, the chat’s and the analytics’');
});

test('Ask CodeMie: a new chat with the meeting’s notes as a file', async t => {
  const codemie = fakeCodemie(t);
  const frame = await openFrame(t, { codemie, commands: { notes: ({ folder }) => ({ title: `Tides/2026: ${folder}`, text: 'We chose ☕.' }) } });
  const [item] = frame.slots['call.menu'];
  const meeting = { kind: 'call', call: { name: '2026-12-20_100000 Tides', title: 'Tides', notes: true } };
  assert.equal(item.label, 'Ask CodeMie');
  assert.equal(item.when(meeting), true);
  assert.equal(item.when({ kind: 'call', call: { ...meeting.call, notes: false } }), false, 'nothing to ask about without notes');
  item.run(meeting);
  assert.deepEqual(frame.went, ['chat/new'], 'the page opens at once, while the click still counts');
  assert.equal(S.draft.reading, true);
  await settle();
  assert.equal(S.draft, null, 'the chat page took it');
  assert.equal(codemie.asked('files.paste').length, 0, 'nothing leaves the computer before the message does');
  await frame.write('What did we choose?');
  await frame.key('Enter');
  assert.deepEqual(codemie.asked('files.paste').map(f => [f.name, f.type, Buffer.from(f.data, 'base64').toString('utf8')]), [['Tides-2026- 2026-12-20_100000 Tides.md', 'text/markdown', 'We chose ☕.']]);
});

test('Ask CodeMie: notes that can’t be read are said, and the chat stays', async t => {
  const frame = await openFrame(t, { codemie: fakeCodemie(t), commands: { notes: () => { throw Object.assign(new Error('not_found: Tides: no minutes yet'), { code: 'not_found' }); } } });
  frame.slots['call.menu'][0].run({ kind: 'call', call: { name: 'x', title: 'Tides', notes: true } });
  await settle();
  assert.equal(S.draft, null);
  assert.match(frame.html(), /data-input="draft"/);
  assert.equal(frame.notices.length, 1);
  assert.match(frame.notices[0], /notes/);
});

test('go is Connect’s, by page and route; to the page on screen it opens that again', async t => {
  const frame = await openFrame(t, { codemie: fakeCodemie(t) });
  go('skills/sk-digest');
  await settle();
  assert.deepEqual(frame.went, ['skills/sk-digest']);
  const seen = [];
  page('test', { label: 'Test', view: () => '', open: r => seen.push(r) });
  await frame.show('test', 'new');
  go('test/new');
  assert.deepEqual(seen, ['new', 'new'], 'Connect says nothing when the address stays');
  go('test/new', { replace: true });
  go('test');
  await settle();
  assert.deepEqual(seen, ['new', 'new', '']);
});

test('the fake refuses what Connect would', async () => {
  const ends = [];
  const codemie = fakeCodemie({ after: f => ends.push(f) });
  const code = (op, args) => codemie.call(op, args).then(() => 'taken', e => e.code);
  assert.equal(await code('assistants.get', { id: 'as-ledger' }), 'taken');
  assert.deepEqual(codemie.problems, []);
  assert.equal(await code('assistants.steal', {}), 'bad');
  assert.equal(await code('assistants.get', {}), 'bad');
  assert.equal(await code('assistants.get', { id: '../x' }), 'bad');
  assert.equal(await code('assistants.get', { id: 'as-ledger', extra: 1 }), 'bad');
  assert.equal(await code('analytics.get', { report: 'nonsense', filters: {} }), 'bad');
  await assert.rejects(codemie.host('assistants.get', { id: 'as-ledger' }));
  assert.equal(codemie.problems.length, 6);
  assert.throws(() => { for (const f of ends) f(); }, /contract/);
  codemie.screen = false;
  assert.equal(await code('assistants.favorite', { id: 'as-ledger', on: true }), 'permission');
});

test('the fake: installed skills need nobody signed in, and a missing one can’t be updated', async t => {
  const codemie = fakeCodemie(t, { state: 'out' });
  const code = (op, args) => codemie.call(op, args).then(() => 'taken', e => e.code);
  assert.equal((await codemie.call('skills.installed', { check: true })).length, 1);
  assert.equal(await code('skills.reveal', { key: 'in-1' }), 'taken');
  assert.equal(await code('skills.update', { key: 'in-1' }), 'signed_out');
  assert.deepEqual(await codemie.call('skills.remove', { key: 'in-1' }), []);
  await codemie.call('account.signIn', {});
  codemie.data.installed.push(installed('in-gone', { state: 'missing' }));
  assert.equal(await code('skills.update', { key: 'in-gone' }), 'not_found');
  assert.deepEqual(await codemie.call('skills.remove', { key: 'in-gone' }), []);
});
