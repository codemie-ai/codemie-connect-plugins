// Names that somebody else wrote (a tool, a file, an assistant) in the CodeMie plugin's pages: they are
// read as what they are, and never pass for a part of the page.
import test from 'node:test';
import assert from 'node:assert/strict';
import { btn, ibtn, more, plain } from '../plugins/codemie/ui/parts.js';
import { md } from '../plugins/codemie/ui/markdown.js';
import { askHtml } from '../plugins/codemie/ui/steps.js';
import { answer, turn } from './helpers/fake-codemie.mjs';
import { open, step, words } from './helpers/chat-page.mjs';

/** “invoice” + an override that turns what follows around + a character without width. */
const TURNED = 'invoice\u202efdp.exe\u200b';
const SHOWN = 'invoice\\u{202e}fdp.exe\\u{200b}';

test('characters nobody sees, or that turn a name around, are shown as codes; ordinary names stay', () => {
  assert.equal(plain(TURNED), SHOWN);
  assert.equal(plain('a\u0007b\u2066c\u{e0041}d\ufeff'), 'a\\u{7}b\\u{2066}c\\u{e0041}d\\u{feff}');
  for (const name of ['Résumé – été.pdf', 'план.docx', 'דוח שנתי.xlsx', 'sun ☀️.png', '日本語.txt']) assert.equal(plain(name), name);
  assert.equal(plain(null), '');
});

test('the calls that wait: a tool’s name and its target can’t hide or turn anything', () => {
  const html = askHtml({ state: 'waiting', steps: [step('a', { name: TURNED, state: 'waiting', input: JSON.stringify({ path: `/tmp/${TURNED}` }) })] });
  assert.doesNotMatch(html, /[\u202e\u200b]/);
  assert.equal(words(html).split(SHOWN).length - 1, 2, words(html));
});

test('files on a page: the same, and one that isn’t the answer’s own is called a file', async t => {
  const own = { file: 'QUJD', name: TURNED, type: 'text/plain', picture: false };
  for (const html of [md('[here](sandbox:/v1/files/QUJD)', { files: [own] }), md(`[${TURNED}](sandbox:/v1/files/WFla)`)]) {
    assert.doesNotMatch(html, /[\u202e\u200b]/);
    assert.ok(words(html).includes(SHOWN), words(html));
  }
  assert.equal(words(md('[Review…](sandbox:/v1/files/WFla)')).trim(), 'File: Review…');
  assert.equal(words(md('![Review…](sandbox:/v1/files/WFla)')).trim(), 'File: Review…');
  assert.equal(words(md('[](sandbox:/v1/files/WFla)')).trim(), 'File');
  assert.equal(words(md('[Review…](sandbox:/v1/files/QUJD)', { files: [{ ...own, name: 'plan.txt' }] })).trim(), 'plan.txt', 'CodeMie says what it is called');
  const { frame } = await open(t, 'ch-1', { before: fake => { fake.data.chats[0].turns = [turn(0, 'And?', [answer('Done.', { files: [own] })], { files: [{ ...own, file: 'QUJE' }] })]; } });
  assert.doesNotMatch(frame.html(), /[\u202e\u200b]/);
  assert.equal(words(frame.html()).split(SHOWN).length - 1, 2);
  await frame.click('chat-files');
  assert.doesNotMatch(frame.menu(), /[\u202e\u200b]/);
});

test('a picture opens in a sheet that says it is one, with its name under that', async t => {
  const { frame } = await open(t, 'ch-1', { before: fake => { fake.data.chats[0].turns = [turn(0, 'And?', [answer('![Allow this tool?](sandbox:/v1/files/ZmlsZS0z)')])]; } });
  await frame.click('file', { file: 'ZmlsZS0z' });
  assert.equal(frame.sheet.label, 'Picture');
  assert.match(words(frame.sheet.html), /^ Picture .*Allow this tool\?/);
  assert.doesNotMatch(frame.sheet.html, /<h2>Allow/);
});

test('an attribute that is added to a button never lands inside one of its values', () => {
  const trap = 'x title= data-act= </button>';
  for (const [html, kind] of [[more('More', 'chat-menu', { data: { id: trap } }), 'menu'], [ibtn('dots', trap, 'chat-menu', { opens: 'menu', data: { id: trap } }), 'menu'], [btn(trap, 'pick', { opens: 'dialog', end: 'chevron-down', data: { id: trap } }), 'dialog']]) {
    assert.ok(html.includes('data-id="x title= data-act= &lt;/button&gt;"'), html);
    assert.equal(html.split(` aria-haspopup="${kind}"`).length, 2, html);
    assert.match(html.replace(/"[^"]*"/g, '""'), /^<button type="" class="" data-act="" data-id=""( title=""( aria-label="")?)? aria-haspopup="">/);
  }
});
