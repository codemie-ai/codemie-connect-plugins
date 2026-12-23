// The message box: what is typed is never lost, what sends it and what doesn't, files, the menus
// behind @ and /, and what a message goes with.
import assert from 'node:assert/strict';
import test from 'node:test';
import { fakeCodemie } from './helpers/fake-codemie.mjs';
import { openFrame, settle } from './helpers/fake-frame.mjs';

const words = html => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
async function open(t, route = 'ch-1', opts = {}) {
  const fake = fakeCodemie(t, opts);
  opts.before?.(fake);
  const frame = await openFrame(t, { codemie: fake, commands: opts.commands, settings: opts.settings });
  await frame.show('chat', route);
  return { fake, frame };
}
const box = frame => frame.doc.querySelector('.composer textarea');
const chips = frame => frame.doc.querySelectorAll('.composer .files .file').map(f => [f.className.split(' ').at(-1), f.textContent]);
const hint = frame => frame.doc.querySelector('.hint').textContent;
const sent = fake => fake.asked('chat.send');
const last = async fake => (await fake.call('chat.running')).at(-1).stream;
const png = (name, size = 12) => ({ name, type: 'image/png', size, arrayBuffer: async () => new TextEncoder().encode('a picture').buffer });

// ---------------------------------------------------------------- what sends
test('Return sends once; Shift+Return, an input method’s Return and an empty box don’t', async t => {
  const { fake, frame } = await open(t);
  assert.equal(frame.doc.activeElement, box(frame), 'an opened chat is ready to write in');
  await frame.key('Enter');
  await frame.write('   ');
  await frame.key('Enter');
  await frame.write('冬は？');
  for (const more of [{ shiftKey: true }, { altKey: true }, { isComposing: true }, { keyCode: 229 }]) {
    const event = await frame.key('Enter', more);
    assert.equal(event.defaultPrevented, false, JSON.stringify(more));
  }
  await frame.key('Enter', { repeat: true });
  assert.equal(sent(fake).length, 0);
  const held = fake.hold('chat.send');
  assert.equal((await frame.key('Enter')).defaultPrevented, true);
  assert.equal(box(frame).value, '冬は？', 'it stays until CodeMie has it');
  await frame.key('Enter');
  held.release();
  await settle();
  frame.html();
  assert.deepEqual(sent(fake).map(a => a.text), ['冬は？'], 'a double Return sends once');
  assert.equal(box(frame).value, '');
  assert.equal(frame.doc.activeElement, box(frame));
  fake.end(await last(fake));
  await settle();
});
test('what is typed while a message is on its way is the next one', async t => {
  const { fake, frame } = await open(t);
  await frame.write('First');
  const held = fake.hold('chat.send');
  await frame.key('Enter');
  await frame.write('First, and then more');
  held.release();
  await settle();
  assert.equal(box(frame).value, ', and then more');
  fake.end(await last(fake));
  await settle();
});
test('Return while an answer runs: nothing is sent, nothing is lost, and it says why', async t => {
  const { fake, frame } = await open(t);
  await frame.write('First');
  await frame.key('Enter');
  await frame.write('Second');
  await frame.key('Enter');
  assert.equal(sent(fake).length, 1);
  assert.equal(box(frame).value, 'Second');
  assert.match(hint(frame), /Ledger reader is still answering\. Your message stays here/);
  fake.end(await last(fake));
  await settle();
  assert.match(hint(frame), /Return sends/);
  await frame.key('Enter');
  assert.deepEqual(sent(fake).map(a => a.text), ['First', 'Second']);
  fake.end(await last(fake));
  await settle();
});
test('not taken: the text and the files stay, and only a real failure has words', async t => {
  const { fake, frame } = await open(t);
  await frame.write('And winter?');
  await frame.dropFiles([{ file: 'h-1', name: 'plan.pdf', size: 900 }]);
  for (const [code, says] of [['cancelled', /^Return sends/], ['offline', /Not sent\. Can’t reach codemie\.example\.com\. Your message is still here/], ['limit', /Not sent\. That is too much/], ['server', /Not sent\. CodeMie had a problem/]]) {
    fake.fail('chat.send', code);
    box(frame).focus();
    await frame.key('Enter');
    assert.equal(box(frame).value, 'And winter?', code);
    assert.equal(chips(frame).length, 1, code);
    assert.match(hint(frame), says, code);
  }
  assert.deepEqual(frame.notices, []);
  fake.heal('chat.send');
  await frame.key('Enter');
  assert.equal(sent(fake).at(-1).files.length, 1);
  assert.deepEqual([box(frame).value, chips(frame)], ['', []]);
  fake.end(await last(fake));
  await settle();
});
test('CodeMie answers in this chat already: the text stays, and the chat is read again', async t => {
  const { fake, frame } = await open(t);
  fake.fail('chat.send', 'busy');
  const reads = fake.asked('chat.get').length;
  await frame.write('And winter?');
  await frame.key('Enter');
  assert.equal(box(frame).value, 'And winter?');
  assert.match(hint(frame), /Not sent\./);
  assert.equal(fake.asked('chat.get').length, reads + 1);
});
test('the sign-in ends: what is on screen and in the box stays, and goes on after a sign-in', async t => {
  const { fake, frame } = await open(t);
  await frame.write('And winter?');
  fake.data.account.state = 'expired';
  await frame.key('Enter');
  assert.match(words(frame.html()), /Your CodeMie sign-in has ended\. What you typed is kept\..*How did autumn go\?/);
  assert.equal(box(frame).value, 'And winter?');
  await frame.key('Enter');
  assert.equal(sent(fake).length, 1, 'nothing is asked of CodeMie meanwhile');
  await frame.click('sign-in');
  assert.doesNotMatch(words(frame.html()), /has ended/);
  assert.equal(box(frame).value, 'And winter?');
  box(frame).focus();
  await frame.key('Enter');
  assert.equal(sent(fake).at(-1).text, 'And winter?');
  fake.end(await last(fake));
  await settle();
});
test('another account signs in: nothing of the first one’s chats or drafts is left', async t => {
  const { fake, frame } = await open(t);
  await frame.write('Private words');
  fake.data.account.state = 'expired';
  await frame.key('Enter');
  fake.person = { username: 'oskar.lind', name: 'Oskar Lind' };
  await frame.click('sign-in');
  await frame.show('chat', 'new');
  assert.equal(box(frame).value, '');
  await frame.show('chat', 'ch-1');
  assert.equal(box(frame).value, '');
});
test('each chat has its own draft; a new chat’s goes along when it gets its id', async t => {
  const { fake, frame } = await open(t);
  await frame.write('For the first');
  await frame.show('chat', 'ch-2');
  assert.equal(box(frame).value, '');
  await frame.write('For the second');
  await frame.show('assistants');
  await frame.show('chat', 'ch-1');
  assert.equal(box(frame).value, 'For the first');
  await frame.show('chat', 'new/as-tides');
  await frame.write('When is high tide?');
  const held = fake.hold('chat.send');
  await frame.key('Enter');
  await frame.write('When is high tide? And low?');
  held.release();
  await settle();
  assert.equal(frame.went.at(-1), 'chat/ch-new-1');
  assert.equal(box(frame).value, 'And low?');
  assert.equal(fake.asked('chat.get').filter(a => a.chat === 'ch-new-1').length, 0, 'it is all here: nothing is read');
  assert.match(words(frame.main.querySelector('.msgs').innerHTML), /When is high tide\?.*Tide planner/);
  assert.match(words(frame.main.querySelector('.rail').innerHTML), /When is high tide\?/);
  fake.end(await last(fake));
  await settle();
  await frame.show('chat', 'new');
  assert.equal(box(frame).value, '');
  await frame.show('chat', 'ch-2');
  assert.equal(box(frame).value, 'For the second');
});
test('a new chat is sent and left at once: the user stays where they went', async t => {
  const { fake, frame } = await open(t, 'new/as-tides');
  await frame.write('When is high tide?');
  const held = fake.hold('chat.send');
  await frame.key('Enter');
  await frame.show('chat', 'ch-1');
  await frame.write('Autumn');
  held.release();
  await settle();
  assert.deepEqual(frame.went, []);
  assert.equal(box(frame).value, 'Autumn');
  assert.match(words(frame.main.querySelector('.rail').innerHTML), /When is high tide\?/);
  await frame.show('chat', 'ch-new-1');
  const stream = await last(fake);
  fake.write(stream, 'At 20:40.');
  await settle();
  assert.match(words(frame.main.querySelector('.msgs').innerHTML), /When is high tide\?.*At 20:40\./);
  assert.equal(box(frame).value, '');
  fake.end(stream);
  await settle();
});
test('Up in an empty box edits the last message, Escape gives it up', async t => {
  const { frame } = await open(t);
  await frame.key('ArrowUp');
  assert.equal(box(frame).value, 'How did autumn go?');
  await frame.key('Escape');
  assert.equal(box(frame).value, '');
  assert.doesNotMatch(words(frame.html()), /changing your last message/);
  await frame.write('Words');
  await frame.key('ArrowUp');
  assert.equal(box(frame).value, 'Words');
});

// ---------------------------------------------------------------- files
test('files: dropped, uploaded with one call; a failed one says why and holds the message back', async t => {
  const { fake, frame } = await open(t);
  fake.dropped.set('h-1', 'plan.pdf').set('h-2', 'big.zip').set('h-3', 'chart.png');
  fake.refused.set('big.zip', 'CodeMie takes no archives.');
  const held = fake.hold('files.upload');
  await frame.dropFiles([{ file: 'h-1', name: 'plan.pdf', size: 900 }, { file: 'h-2', name: 'big.zip', size: 2_097_152 }, { file: 'h-3', name: 'chart.png', size: 40 }]);
  assert.deepEqual(chips(frame).map(c => c[0]), ['up', 'up', 'up']);
  await frame.write('Look at these');
  await frame.key('Enter');
  assert.match(hint(frame), /still on their way/);
  held.release();
  await settle();
  frame.html();
  assert.deepEqual(fake.asked('files.upload'), [{ handles: ['h-1', 'h-2', 'h-3'] }]);
  assert.deepEqual(chips(frame).map(([state, text]) => [state, /takes no archives/.test(text)]), [['ready', false], ['bad', true], ['ready', false]]);
  await frame.key('Enter');
  assert.equal(sent(fake).length, 0);
  assert.match(hint(frame), /Take out the file/);
  await frame.click('drop-file', { key: frame.doc.querySelector('.file.bad [data-act=drop-file]').dataset.key });
  box(frame).focus();
  await frame.key('Enter');
  assert.equal(sent(fake)[0].files.length, 2);
  assert.match(words(frame.main.querySelector('#cm-q-1').innerHTML), /plan\.pdf.*chart\.png.*Look at these/);
  fake.end(await last(fake));
  await settle();
});
test('files: at most 20 of them, each up to 100 MB', async t => {
  const { fake, frame } = await open(t);
  await frame.dropFiles(Array.from({ length: 19 }, (_, i) => ({ file: `h-${i}`, name: `h-${i}.txt`, size: 10 })));
  await frame.dropFiles([{ file: 'h-big', name: 'film.mov', size: 100 * 1_048_576 + 1 }, { file: 'h-x', name: 'h-x.txt', size: 10 }, { file: 'h-y', name: 'h-y.txt', size: 10 }]);
  assert.equal(chips(frame).length, 20);
  assert.match(chips(frame).at(-1).join(' '), /^bad .*over 100 MB/);
  assert.deepEqual(frame.notices, ['A message takes up to 20 files. 2 were left out.']);
  assert.equal(fake.asked('files.upload').length, 1, 'what can’t go isn’t uploaded');
});
test('files: the upload fails as a whole, and one of them is tried again', async t => {
  const { fake, frame } = await open(t);
  fake.dropped.set('h-1', 'plan.pdf').set('h-2', 'notes.md');
  fake.fail('files.upload', 'offline');
  await frame.dropFiles([{ file: 'h-1', name: 'plan.pdf', size: 900 }, { file: 'h-2', name: 'notes.md', size: 9 }]);
  assert.match(chips(frame)[0].join(' '), /^bad .*Can’t reach codemie\.example\.com/);
  fake.heal('files.upload');
  await frame.click('file-again', { key: frame.doc.querySelector('[data-act=file-again]').dataset.key });
  assert.deepEqual(fake.asked('files.upload').at(-1), { handles: ['h-1'] });
  assert.deepEqual(chips(frame).map(c => c[0]), ['ready', 'bad']);
});
test('files: an upload that ends in another chat stays with its own', async t => {
  const { fake, frame } = await open(t);
  const held = fake.hold('files.upload');
  await frame.dropFiles([{ file: 'h-1', name: 'h-1.txt', size: 900 }]);
  await frame.show('chat', 'ch-2');
  held.release();
  await settle();
  assert.deepEqual(chips(frame), []);
  await frame.show('chat', 'ch-1');
  assert.deepEqual(chips(frame).map(c => c[0]), ['ready']);
});
test('files: the picker, and an answer of Cancel in it', async t => {
  const { fake, frame } = await open(t);
  fake.fail('files.pick', 'cancelled');
  await frame.click('attach');
  assert.deepEqual([chips(frame), frame.notices], [[], []]);
  fake.heal('files.pick');
  await frame.click('attach');
  assert.deepEqual(chips(frame).map(c => c[0]), ['ready']);
  await frame.write('');
  await frame.key('Enter');
  assert.match(hint(frame), /Write a few words to go with the files/);
});
test('paste: a picture becomes a file, a text stays a text, and 8 MB is the most', async t => {
  const { fake, frame } = await open(t);
  box(frame).focus();
  const event = await frame.paste({ files: [png('image.png')] });
  await settle();
  assert.equal(event.defaultPrevented, true);
  assert.deepEqual(fake.asked('files.paste'), [{ name: 'image.png', type: 'image/png', data: btoa('a picture') }]);
  assert.deepEqual(chips(frame).map(c => c[0]), ['ready']);
  assert.equal((await frame.paste({ files: [png('table.png')], text: 'a\tb' })).defaultPrevented, false);
  await frame.paste({ files: [png('huge.png', 8 * 1_048_576 + 1)] });
  assert.match(chips(frame).at(-1).join(' '), /^bad .*8 MB/);
  assert.equal(fake.asked('files.paste').length, 1);
});
test('an assistant that takes no files: the button is off, and a drop says so', async t => {
  const { fake, frame } = await open(t, 'ch-1', { before: f => { f.data.assistants[0].takesFiles = false; } });
  assert.equal(frame.find('attach').getAttribute('aria-disabled'), 'true');
  await frame.dropFiles([{ file: 'h-1', name: 'plan.pdf', size: 900 }]);
  assert.deepEqual([frame.notices, fake.asked('files.upload').length], [['Ledger reader takes no files.'], 0]);
});

// ---------------------------------------------------------------- @, / and what a message goes with
test('@ picks who answers this one message, with the keyboard', async t => {
  const { fake, frame } = await open(t);
  await frame.write('mira@');
  assert.equal(frame.menu(), '', 'an address isn’t a mention');
  await frame.write('@');
  assert.match(words(frame.menu()), /Tide planner.*Lamp keeper/);
  await frame.key('Escape');
  assert.equal(frame.menu(), '');
  assert.equal(frame.doc.activeElement, box(frame));
  await frame.write('Ask @');
  t.mock.timers.enable({ apis: ['setTimeout'] });
  await frame.type('find-pick', 'tide');
  t.mock.timers.tick(250);
  await settle();
  await frame.key('Enter');
  assert.equal(frame.menu(), '');
  assert.equal(box(frame).value, 'Ask ', 'the character that opened it is gone');
  assert.equal(frame.doc.activeElement, box(frame));
  assert.match(words(frame.html()), /Tide planner answers this message/);
  await frame.write('Ask about Friday');
  await frame.key('Enter');
  assert.deepEqual(sent(fake).at(-1), { chat: 'ch-1', assistant: 'as-tides', text: 'Ask about Friday', files: [] });
  assert.doesNotMatch(words(frame.html()), /answers this message/);
  fake.end(await last(fake));
  await settle();
  await frame.show('chat', 'new');
  await frame.write('@');
  await frame.key('ArrowDown');
  await frame.key('ArrowDown');
  await frame.click('pick-assistant', { id: 'as-tides' });
  assert.equal(frame.went.at(-1), 'chat/new/as-tides');
  assert.match(words(frame.html()), /Tide planner/);
});
test('/ picks a skill; up to ten go with each message of the chat', async t => {
  const { fake, frame } = await open(t, 'ch-1', { before: f => { for (let i = 0; i < 11; i += 1) f.data.skills.push({ ...f.data.skills[0], id: `sk-${i}`, name: `skill-${i}` }); } });
  await frame.write('/');
  await frame.click('pick-skill', { id: 'sk-digest' });
  assert.deepEqual([frame.menu(), box(frame).value], ['', '']);
  await frame.click('open-picker', { kind: 'skill' });
  for (let i = 0; i < 10; i += 1) await frame.click('pick-skill', { id: `sk-${i}` });
  assert.deepEqual(frame.notices, ['A message takes up to 10 skills.']);
  await frame.click('pick-skill', { id: 'sk-0' });
  await frame.key('Escape');
  await frame.write('Sum it up');
  await frame.key('Enter');
  assert.deepEqual(sent(fake)[0].skills, ['sk-digest', 'sk-1', 'sk-2', 'sk-3', 'sk-4', 'sk-5', 'sk-6', 'sk-7', 'sk-8']);
  fake.end(await last(fake));
  await settle();
});
test('model, data and tools go with a message once they are chosen, as the account allows', async t => {
  const { fake, frame } = await open(t, 'ch-1', { features: { webSearch: false } });
  await frame.click('open-picker', { kind: 'model' });
  await frame.click('pick-model', { id: 'deep' });
  await frame.click('open-picker', { kind: 'source' });
  await frame.click('pick-source', { id: 'src-handbook' });
  await frame.key('Escape');
  await frame.click('tools-menu');
  assert.doesNotMatch(words(frame.menu()), /Web search/);
  await frame.click('flip', { key: 'code' });
  await frame.click('flip', { key: 'images' });
  await frame.click('flip', { key: 'images' });
  await frame.key('Escape');
  await frame.write('Draw it');
  await frame.key('Enter');
  assert.deepEqual(sent(fake)[0], { chat: 'ch-1', assistant: 'as-ledger', text: 'Draw it', files: [], model: 'deep', sources: ['src-handbook'], code: true, images: false });
  fake.end(await last(fake));
  await settle();
  await frame.show('chat', 'ch-2');
  await frame.write('And here');
  await frame.key('Enter');
  assert.deepEqual(sent(fake).at(-1), { chat: 'ch-2', assistant: 'as-tides', text: 'And here', files: [] }, 'another chat has its own choices');
  fake.end(await last(fake));
  await settle();
});
test('a picker whose list can’t be read says so and tries again', async t => {
  const { fake, frame } = await open(t);
  fake.fail('models.list', 'offline');
  await frame.click('open-picker', { kind: 'model' });
  assert.match(words(frame.menu()), /Can’t reach codemie\.example\.com/);
  fake.heal('models.list');
  await frame.click('pick-again');
  assert.match(words(frame.menu()), /Deep model/);
});
test('a new chat that asks before every tool keeps to it once it exists', async t => {
  const { fake, frame } = await open(t, 'new/as-ledger');
  await frame.click('toggle-panel');
  assert.equal(frame.find('policy', { id: 'auto' }).getAttribute('aria-disabled'), 'true');
  await frame.click('policy', { id: 'ask' });
  await frame.write('Hello');
  await frame.key('Enter');
  assert.equal(sent(fake)[0].ask, true);
  assert.deepEqual(fake.asked('chat.policy'), [{ chat: 'ch-new-1', assistant: 'as-ledger', policy: 'ask' }]);
  assert.equal(frame.find('policy', { id: 'ask' }).getAttribute('aria-pressed'), 'true');
  fake.end(await last(fake));
  await settle();
});

// ---------------------------------------------------------------- what a new chat brings
test('a new chat: a starter is sent on a click; without an assistant it asks for one', async t => {
  const { fake, frame } = await open(t, 'new/as-ledger');
  await frame.click('say');
  assert.deepEqual(sent(fake), [{ assistant: 'as-ledger', text: 'What changed this week?', files: [] }]);
  fake.end(await last(fake));
  await settle();
  const other = await open(t, 'new', { before: f => { f.data.chats.length = 0; } });
  await other.frame.write('Hello');
  await other.frame.key('Enter');
  assert.equal(sent(other.fake).length, 0);
  assert.match(hint(other.frame), /Choose an assistant first/);
  assert.equal(box(other.frame).value, 'Hello');
});
test('a new chat starts with the assistant from the settings, else with the one used last', async t => {
  const one = await open(t, 'new', { settings: { assistant: 'as-tides' } });
  assert.match(words(one.frame.html()), /What as-tides does\./);
  const two = await open(t, 'new');
  assert.match(words(two.frame.html()), /What as-ledger does\./);
  await two.frame.click('new-with', { id: 'as-tides' });
  assert.equal(two.frame.went.at(-1), 'chat/new/as-tides');
});
test('a meeting’s notes come as a file, what a skill brings is turned on, and both only once', async t => {
  const { fake, frame } = await open(t, 'new');
  await frame.slots['call.menu'][0].run({ call: { name: 'm-1', title: 'Planning', notes: true } });
  await settle();
  frame.html();
  assert.match(chips(frame)[0].join(' '), /^ready Planning\.md/);
  assert.equal(fake.asked('files.paste').length, 1);
  await frame.show('skills', 'sk-digest');
  await frame.click('skill-chat', { id: 'sk-digest' });
  assert.match(words(frame.html()), /Skills 1/);
  assert.equal(fake.asked('files.paste').length, 1);
  await frame.write('What did we decide?');
  await frame.key('Enter');
  assert.deepEqual([sent(fake)[0].skills, sent(fake)[0].files.length], [['sk-digest'], 1]);
  fake.end(await last(fake));
  await settle();
});
test('a starter from an assistant’s page is sent at once', async t => {
  const { fake, frame } = await open(t, 'new');
  await frame.show('assistants', 'as-ledger');
  const starter = frame.doc.querySelector('.starter');
  await frame.click(starter.dataset.act, { ...(starter.dataset.text ? { text: starter.dataset.text } : {}) });
  await settle();
  frame.html();
  assert.deepEqual(sent(fake), [{ assistant: 'as-ledger', text: 'What changed this week?', files: [] }]);
  assert.equal(frame.went.at(-1), 'chat/ch-new-1');
  fake.end(await last(fake));
  await settle();
});
