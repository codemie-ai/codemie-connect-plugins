// The message box: what is typed is never lost, what sends it and what doesn't, and files.
import assert from 'node:assert/strict';
import test from 'node:test';
import { redraw, S } from '../plugins/codemie/ui/kit.js';
import { begin, boxOf as box, chips, choose, endAll, hint, HOSTILE, last, listed, notice, open, send, sent, words } from './helpers/chat-page.mjs';
import { answer, turn } from './helpers/fake-codemie.mjs';
import { settle } from './helpers/fake-frame.mjs';
import { same } from './helpers/same.mjs';

const png = (name, size = 12) => ({ name, type: 'image/png', size, arrayBuffer: async () => new TextEncoder().encode('a picture').buffer });

// ---------------------------------------------------------------- what sends
test('Return sends once; Shift+Return, an input method’s Return and an empty box don’t', async t => {
  const { fake, frame } = await open(t);
  same(frame.doc.activeElement, box(frame), 'an opened chat is ready to write in');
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
  assert.equal(box(frame).value, '', 'it is in the thread, on its way');
  await frame.key('Enter');
  held.release();
  await settle();
  frame.html();
  assert.deepEqual(sent(fake).map(a => a.text), ['冬は？'], 'a double Return sends once');
  assert.equal(box(frame).value, '');
  same(frame.doc.activeElement, box(frame));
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
  assert.equal(box(frame).value, 'First, and then more', 'also when it begins with the same words');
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
test('a chat that was found has no assistant in the list: a Return that can’t send in a new chat still says why', async t => {
  // One chat stands for “Pin”, “Rename” and “Move”: each brings a found one into the list, as Connect gives it.
  const { fake, frame } = await open(t, 'new', { before: f => {
    f.data.chats = Array.from({ length: 60 }, (_, i) => ({ ...f.data.chats[1], id: `ch-old-${i}`, name: i === 58 ? 'Winter leaves' : `Old chat ${i}` }));
    // Its page of the list doesn't come.
    const { call } = f;
    f.call = (op, args) => (op === 'chat.list' && args.page > 0 ? new Promise(() => {}) : call(op, args));
  } });
  t.mock.timers.enable({ apis: ['setTimeout'] });
  await frame.type('find-chat', 'winter');
  t.mock.timers.tick(300);
  t.mock.timers.reset();
  await settle();
  await frame.click('chat-menu', { id: 'ch-old-58' });
  await frame.click('pin-chat');
  assert.equal(S.chat.rail.items.at(-1).assistant, null);
  await frame.dropFiles([{ file: 'h-1', name: 'plan.pdf', size: 900 }]);
  box(frame).focus();
  await frame.key('Enter');
  assert.match(hint(frame), /^Write a few words to go with the files\./);
  assert.deepEqual([chips(frame).length, sent(fake).length], [1, 0]);
});
/** What the page throws from a timer: Connect lists that under Settings → Plugins, and leaves the page alone. */
function thrown(t) {
  const list = [];
  const later = globalThis.setTimeout;
  t.mock.method(globalThis, 'setTimeout', (fn, ms, ...more) => (ms === undefined ? setImmediate(() => { try { fn(); } catch (e) { list.push(e.message); } }) : later(fn, ms, ...more)));
  return list;
}
test('what is said under the message box can’t be drawn: the box and what was typed are there', async t => {
  const told = thrown(t);
  const { frame } = await open(t, 'new');
  await frame.write('Half a thought');
  S.chat.units.values().next().value.draft.trouble = {};
  redraw();
  await settle();
  assert.equal(box(frame).value, 'Half a thought');
  redraw();
  await settle();
  assert.deepEqual(told, ['Cannot read properties of undefined (reading \'replace\')'], 'once, however often it is drawn');
  await frame.write('Half a thought more');
  assert.match(hint(frame), /^Return sends/);
  assert.ok(frame.errors.splice(0).length, 'it doesn’t pass unseen here');
});
test('a chat that can’t be drawn: “New chat” leads out of it, and its draft is kept', async t => {
  const told = thrown(t);
  const { frame } = await open(t, 'ch-1');
  await frame.write('Half a thought');
  const { one } = S.chat;
  const { assistants } = one;
  one.assistants = null;
  redraw();
  await settle();
  assert.match(frame.html(), /This part can’t be shown\. What you typed is kept\./);
  assert.equal(told.length, 2, 'the bar and the message box, once each');
  await frame.click('new-chat');
  assert.doesNotMatch(frame.html(), /can’t be shown/);
  assert.equal(box(frame).value, '');
  one.assistants = assistants;
  await frame.show('chat', 'ch-1');
  assert.equal(box(frame).value, 'Half a thought');
  assert.ok(frame.errors.splice(0).length, 'it doesn’t pass unseen here');
});
test('not taken: the text and the files stay, and only a real failure has words', async t => {
  const { fake, frame } = await open(t);
  await frame.write('And winter?');
  await frame.dropFiles([{ file: 'h-1', name: 'plan.pdf', size: 900 }]);
  for (const [code, says, own] of [
    ['cancelled', /^Return sends/], ['offline', /^It isn’t known whether CodeMie has your message\. Can’t reach codemie\.example\.com\. This chat doesn’t show it, so it is still here\./],
    ['server', /^It isn’t known whether CodeMie has your message\. CodeMie had a problem\. This/, ''],
    // Why, in the service's own words where it has some.
    ['limit', /^Not sent\. Your budget for this month is used up\. Your/, 'Your budget for this month is used up.'],
    ['bad', /^Not sent\. This assistant can’t ask before every tool <img .*\. Your/, `This assistant can’t ask before every tool ${HOSTILE}`],
  ]) {
    fake.fail('chat.send', code, own);
    box(frame).focus();
    await frame.key('Enter');
    assert.equal(box(frame).value, 'And winter?', code);
    assert.equal(chips(frame).length, 1, code);
    assert.match(hint(frame), says, code);
  }
  assert.equal(frame.doc.querySelectorAll('img').length, 0);
  assert.deepEqual(frame.notices, []);
  fake.heal('chat.send');
  await frame.key('Enter');
  assert.equal(sent(fake).at(-1).files.length, 1);
  assert.deepEqual([box(frame).value, chips(frame)], ['', []]);
  fake.end(await last(fake));
  await settle();
});
test('CodeMie refuses a message: that a rule for safe use may be why, and where the words are; what Connect knows better stays', async t => {
  const refused = 'CodeMie refused this message. A rule for safe use may have stopped it.';
  const unread = "CodeMie can't read this request";
  for (const [own, why] of [[unread, refused], ['', refused], ["This assistant doesn't take files. Send the message without them", "This assistant doesn't take files. Send the message without them."]]) {
    const { fake, frame } = await open(t);
    fake.fail('chat.send', 'bad', own);
    await frame.write('And winter?');
    await frame.key('Enter');
    assert.equal(hint(frame).trim(), `Not sent. ${why} Your message is still here.`);
    assert.equal(box(frame).value, 'And winter?');
    // “Answer again” was in no box.
    await frame.write('');
    await frame.click('answer-again');
    assert.deepEqual(frame.notices, [why]);
    // The user has gone on.
    await frame.write('And winter?');
    const held = fake.hold('chat.send');
    await frame.key('Enter');
    await frame.show('chat', 'ch-2');
    held.release();
    await settle();
    assert.match(notice(frame), new RegExp(`wasn’t sent\\. ${why.replaceAll('.', '\\.')} It is back in the message box of its chat\\.`));
  }
  // The same of anything else is said as ever: no message was refused there, nor when its notes weren't taken.
  const { fake, frame } = await open(t, 'new');
  await frame.slots['call.menu'][0].run({ call: { name: 'm-1', title: 'Planning', notes: true } });
  await settle();
  fake.fail('files.paste', 'bad', unread);
  await frame.write('What did we decide?');
  await frame.key('Enter');
  assert.match(hint(frame), /^Not sent\. CodeMie can't read this request\./);
  fake.fail('chat.rename', 'bad', unread);
  await frame.click('chat-menu', { id: 'ch-2' });
  await frame.click('rename-chat');
  frame.doc.querySelector('.plug-sheet input').value = 'Harbor walls';
  await frame.click('save-name');
  assert.equal(fake.asked('chat.rename').length, 1);
  assert.match(frame.notices.join() + words(frame.sheet?.html ?? ''), /can't read this request/);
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
test('a chat that is gone or can’t be opened says so to a Return', async t => {
  const { fake, frame } = await open(t, 'ch-gone');
  await frame.write('Hello?');
  await frame.key('Enter');
  assert.match(hint(frame), /This chat is gone\. Copy your message into a new one/);
  fake.fail('chat.get', 'offline');
  await frame.show('chat', 'ch-2');
  await frame.write('Hello?');
  await frame.key('Enter');
  assert.match(hint(frame), /couldn’t be opened/);
  assert.equal(sent(fake).length, 0);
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
  fake.fail('files.upload', 'limit', 'CodeMie takes 5 files a minute');
  await frame.dropFiles([{ file: 'h-0', name: 'tides.pdf', size: 900 }]);
  assert.match(chips(frame)[0].join(' '), /^bad .*CodeMie takes 5 files a minute\./, 'why, in the service’s words');
  await frame.click('drop-file');
  fake.fail('files.upload', 'not_found', 'This file was handed over too long ago, or not to this plugin. Add it again');
  await frame.dropFiles([{ file: 'h-0', name: 'tides.pdf', size: 900 }]);
  assert.match(chips(frame)[0].join(' '), /^bad .*Add it again\./);
  assert.ok(!frame.doc.querySelector('[data-act=file-again]'), 'the same file can’t be sent once more');
  await frame.click('drop-file');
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
/** The window in which files are chosen is open, or they are on their way: for the page it is the same. */
const ADDING = /Files are still being added\. You can send once they are here, or once the window where you choose them is closed\./;
const goOf = frame => frame.doc.querySelector('.composer .go');
test('files: until those that are being chosen are here the message doesn’t go, and the box says why', async t => {
  const { fake, frame } = await open(t);
  const held = fake.hold('files.pick');
  await frame.click('attach');
  await frame.write('Read these');
  await frame.click('send');
  box(frame).focus();
  await frame.key('Enter');
  assert.deepEqual([sent(fake), box(frame).value], [[], 'Read these']);
  assert.match(hint(frame), ADDING);
  assert.deepEqual([chips(frame), goOf(frame).getAttribute('aria-disabled')], [[['up', 'Adding files…']], 'true']);
  held.release();
  await settle();
  assert.deepEqual([chips(frame).map(c => c[0]), sent(fake)], [['ready'], []], 'it isn’t sent by itself');
  assert.equal(goOf(frame).getAttribute('aria-disabled'), null);
  assert.doesNotMatch(hint(frame), ADDING);
  await frame.click('send');
  assert.deepEqual(sent(fake).map(m => [m.text, m.files.length]), [['Read these', 1]]);
  await endAll(fake);
});
test('files: the window is closed without any, or they can’t be added: the box is as it was, and the message goes', async t => {
  for (const code of ['cancelled', 'offline']) {
    const { fake, frame } = await open(t);
    await frame.dropFiles([{ file: 'h-1', name: 'h-1.txt', size: 900 }]);
    await frame.write('Read these');
    const [before, said] = [chips(frame), frame.notices.length];
    const held = fake.hold('files.pick');
    fake.fail('files.pick', code);
    await frame.click('attach');
    assert.deepEqual(chips(frame).map(c => c[0]), ['ready', 'up']);
    held.release();
    await settle();
    assert.deepEqual([chips(frame), box(frame).value, frame.notices.length - said], [before, 'Read these', code === 'cancelled' ? 0 : 1], code);
    box(frame).focus();
    await frame.key('Enter');
    assert.deepEqual(sent(fake).map(m => m.files.length), [1], code);
    await endAll(fake);
  }
});
test('files that are being chosen for one chat keep no other from sending, and are waited for when one is back', async t => {
  const { fake, frame } = await open(t);
  await frame.write('For the first');
  const held = fake.hold('files.pick');
  await frame.click('attach');
  await frame.show('chat', 'ch-2');
  assert.deepEqual(chips(frame), []);
  await send(fake, frame, 'For the second');
  assert.deepEqual(sent(fake).map(m => m.chat), ['ch-2']);
  await endAll(fake);
  await frame.show('assistants');
  await frame.show('chat', 'ch-1');
  assert.deepEqual(chips(frame), [['up', 'Adding files…']]);
  await frame.key('Enter');
  assert.equal(sent(fake).length, 1);
  // They come while the page is left.
  await frame.show('assistants');
  held.release();
  await settle();
  await frame.show('chat', 'ch-1');
  assert.deepEqual([chips(frame).map(c => c[0]), box(frame).value], [['ready'], 'For the first']);
  await frame.key('Enter');
  assert.deepEqual(sent(fake).map(m => [m.chat, m.files.length]), [['ch-2', 0], ['ch-1', 1]]);
  await endAll(fake);
});
test('files that are being chosen in a new chat: another assistant is taken meanwhile, or the message before begins the chat', async t => {
  const { fake, frame } = await open(t, 'new/as-ledger');
  let held = fake.hold('files.pick');
  await frame.click('attach');
  await frame.write('How high? @');
  await frame.click('pick-assistant', { id: 'as-tides' });
  assert.deepEqual(chips(frame), [['up', 'Adding files…']]);
  await frame.write('How high?');
  await frame.key('Enter');
  assert.deepEqual(sent(fake), []);
  held.release();
  await settle();
  await frame.key('Enter');
  assert.deepEqual(sent(fake).map(m => [m.assistant, m.files.length]), [['as-tides', 1]]);
  await endAll(fake);
  // The first message is on its way, and these files are for the next one.
  const other = await open(t, 'new/as-ledger');
  const first = await begin(other.fake, other.frame, 'First');
  held = other.fake.hold('files.pick');
  await other.frame.click('attach');
  first.release();
  await settle();
  await endAll(other.fake);
  await other.frame.write('Second');
  await other.frame.key('Enter');
  assert.deepEqual([sent(other.fake).length, chips(other.frame)], [1, [['up', 'Adding files…']]]);
  held.release();
  await settle();
  await other.frame.key('Enter');
  assert.deepEqual(sent(other.fake).map(m => m.files.length), [0, 1]);
  await endAll(other.fake);
});
test('files that are being chosen for a new chat, and a starter from the assistant’s page: it goes alone, they stay for their own message', async t => {
  const { fake, frame } = await open(t, 'new/as-tides');
  const held = fake.hold('files.pick');
  await frame.click('attach');
  await frame.show('assistants', 'as-tides');
  await frame.click('starter');
  await settle();
  assert.deepEqual(sent(fake), [{ assistant: 'as-tides', text: 'What changed this week?', files: [] }]);
  assert.match(words(listed(frame)), /Not sent Files Recent|Not sent Files Pinned/);
  held.release();
  await settle();
  assert.match(words(listed(frame)), /Not sent.*plan\.txt/);
  await endAll(fake);
  await frame.show('chat', 'new/as-tides');
  assert.deepEqual(chips(frame).map(c => c[0]), ['ready']);
});
test('files that are being chosen for a message that becomes one with another: that one waits for them', async t => {
  const { fake, frame } = await open(t, 'new/as-tides');
  const held = fake.hold('files.pick');
  await frame.click('attach');
  await frame.write('With a file');
  const starts = fake.hold('chat.send');
  await frame.show('assistants', 'as-tides');
  await frame.click('starter');
  // It isn't taken, and both are one.
  fake.fail('chat.send', 'offline');
  starts.release();
  await settle();
  fake.heal('chat.send');
  assert.equal(box(frame).value, 'With a file\n\nWhat changed this week?');
  assert.deepEqual(chips(frame), [['up', 'Adding files…']]);
  box(frame).focus();
  await frame.key('Enter');
  assert.equal(sent(fake).length, 1, 'only the starter was');
  held.release();
  await settle();
  await frame.key('Enter');
  assert.deepEqual(sent(fake).slice(1).map(m => [m.text, m.files.length]), [['With a file\n\nWhat changed this week?', 1]]);
  await endAll(fake);
});
test('files that are being chosen for the next message, and the last question is taken back to be changed: they stay with the message', async t => {
  for (const isSent of [false, true]) {
    const { fake, frame } = await open(t);
    await frame.write('A new message');
    const held = fake.hold('files.pick');
    await frame.click('attach');
    await frame.click('edit-question');
    assert.deepEqual(chips(frame), [], 'the question doesn’t wait for them');
    if (isSent) {
      await frame.key('Enter');
      assert.deepEqual([sent(fake).map(m => m.files.length), chips(frame)], [[0], [['up', 'Adding files…']]]);
      await endAll(fake);
    }
    held.release();
    await settle();
    if (!isSent) {
      assert.deepEqual([chips(frame), box(frame).value], [[], 'How did autumn go?']);
      await frame.click('end-edit');
    }
    assert.deepEqual([chips(frame).map(c => c[0]), box(frame).value], [['ready'], 'A new message']);
  }
});
test('files that are being chosen for the question that is being changed: they go into it, or nowhere when the change is given up', async t => {
  const { fake, frame } = await open(t);
  await frame.write('A new message');
  await frame.click('edit-question');
  let held = fake.hold('files.pick');
  await frame.click('attach');
  assert.deepEqual(chips(frame), [['up', 'Adding files…']]);
  await frame.click('end-edit');
  assert.deepEqual(chips(frame), []);
  held.release();
  await settle();
  assert.deepEqual([chips(frame), box(frame).value, frame.notices], [[], 'A new message', []]);
  await frame.click('edit-question');
  held = fake.hold('files.pick');
  await frame.click('attach');
  // A change that is given up in another chat has nothing to do with it.
  await frame.show('chat', 'ch-2');
  await frame.click('edit-question');
  await frame.click('end-edit');
  await frame.show('chat', 'ch-1');
  held.release();
  await settle();
  assert.deepEqual(chips(frame).map(c => c[0]), ['ready']);
  await frame.click('send');
  assert.deepEqual(sent(fake).map(m => [m.turn, m.files.length]), [[0, 1]]);
  assert.deepEqual([chips(frame), box(frame).value], [[], 'A new message']);
  await endAll(fake);
});
test('files that are being chosen for the next message while a changed question isn’t taken and comes back: they stay with the message', async t => {
  for (const code of ['permission', 'slow']) {
    const { fake, frame } = await open(t);
    await frame.click('edit-question');
    await frame.write('How did winter go?');
    const [asks, held] = [fake.hold('chat.send'), fake.hold('files.pick')];
    await frame.key('Enter');
    await frame.click('attach');
    const reading = fake.hold('chat.get');
    fake.fail('chat.send', code);
    asks.release();
    await settle();
    assert.deepEqual([box(frame).value, chips(frame)], ['How did winter go?', []], code);
    held.release();
    await settle();
    assert.deepEqual(chips(frame), [], code);
    // CodeMie has the question after all: it leaves the box, and the file doesn't.
    if (code === 'slow') { fake.heal('chat.send'); await fake.call('chat.send', sent(fake)[0]); }
    reading.release();
    await settle();
    if (code !== 'slow') await frame.click('end-edit');
    assert.deepEqual([box(frame).value, chips(frame).map(c => c[0])], ['', ['ready']], code);
    await endAll(fake);
  }
});
test('files that couldn’t be added while the user is elsewhere: it is said once the chats are on screen, with the names that are known', async t => {
  const { fake, frame } = await open(t);
  const back = async () => {
    await frame.hide();
    const before = frame.notices.length;
    return async () => { assert.equal(frame.notices.length, before, 'Connect would drop it'); await frame.show('chat', 'ch-2'); return frame.notices.slice(before); };
  };
  // All at once: Connect gives no names.
  let held = fake.hold('files.pick');
  await frame.click('attach');
  let isBack = await back();
  fake.fail('files.pick', 'offline');
  held.release();
  await settle();
  assert.deepEqual(await isBack(), ['The files you chose weren’t added to your message. Can’t reach codemie.example.com.']);
  fake.heal('files.pick');
  // One of them.
  await frame.show('chat', 'ch-1');
  fake.refused.set('plan.txt', 'It is too large.');
  held = fake.hold('files.pick');
  await frame.click('attach');
  isBack = await back();
  held.release();
  await settle();
  assert.deepEqual(await isBack(), ['“plan.txt” wasn’t added to your message.']);
  // Dropped ones; what the user has taken out isn't missed.
  await frame.show('chat', 'ch-1');
  held = fake.hold('files.upload');
  await frame.dropFiles(['a', 'b', 'c', 'd', 'e'].map(name => ({ file: name, name: `${name}.txt`, size: 9 })));
  await frame.click('drop-file', { key: S.chat.units.get('ch-1').draft.files.find(f => f.name === 'b.txt').key });
  isBack = await back();
  fake.fail('files.upload', 'offline');
  held.release();
  await settle();
  assert.deepEqual(await isBack(), ['“a.txt”, “c.txt”, “d.txt” and 1 more weren’t added to your message.']);
  // Who is at the message sees it there.
  await frame.show('chat', 'ch-1');
  const { length } = frame.notices;
  await frame.dropFiles([{ file: 'f', name: 'f.txt', size: 9 }]);
  assert.deepEqual([chips(frame).at(-1)[0], frame.notices.length], ['bad', length]);
});
test('files that are being chosen while another account signs in: they are nobody’s, and nothing is said about them', async t => {
  const { fake, frame } = await open(t);
  const held = fake.hold('files.pick');
  await frame.click('attach');
  fake.refused.set('plan.txt', 'It is too large.');
  fake.dropped.set('h-1', 'plan.txt');
  const upload = fake.hold('files.upload');
  await frame.dropFiles([{ file: 'h-1', name: 'plan.txt', size: 900 }]);
  await frame.section();
  await frame.click('sign-out');
  fake.person = { username: 'oskar.lind', name: 'Oskar Lind' };
  await frame.click('sign-in');
  await frame.show('chat', 'ch-1');
  assert.deepEqual(chips(frame), []);
  const { length } = frame.notices;
  held.release();
  upload.release();
  await settle();
  assert.deepEqual([chips(frame), frame.notices.length], [[], length]);
  await send(fake, frame, 'Mine');
  assert.deepEqual(sent(fake).map(m => m.files), [[]]);
  await endAll(fake);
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
test('an assistant that takes no files: there is no button, and a drop says so', async t => {
  const { fake, frame } = await open(t, 'ch-1', { before: f => { f.data.assistants[0].takesFiles = false; } });
  assert.ok(!frame.doc.querySelector('[data-act=attach]'));
  await frame.dropFiles([{ file: 'h-1', name: 'plan.pdf', size: 900 }]);
  assert.deepEqual([frame.notices, fake.asked('files.upload').length], [['Ledger reader takes no files.'], 0]);
});
test('files dropped on another page of the plugin aren’t taken, and it says where they go', async t => {
  const { fake, frame } = await open(t);
  for (const id of ['assistants', 'skills', 'analytics']) {
    await frame.show(id);
    await frame.dropFiles([{ file: 'h-1', name: 'plan.pdf', size: 900 }]);
    assert.match(frame.notices.at(-1), /Open a chat first/, id);
  }
  assert.equal(fake.asked('files.upload').length, 0);
  await frame.show('chat', 'ch-1');
  assert.deepEqual(chips(frame), []);
});
test('files for an assistant that takes none: said for a paste too, and held back when they are here already', async t => {
  const { fake, frame } = await open(t, 'ch-1', { before: f => { f.data.assistants[1].takesFiles = false; } });
  await frame.dropFiles([{ file: 'h-1', name: 'plan.pdf', size: 900 }]);
  await frame.write('@');
  await frame.click('pick-assistant', { id: 'as-tides' });
  assert.ok(!frame.doc.querySelector('[data-act=attach]'), 'nothing to attach with');
  box(frame).focus();
  await frame.paste({ files: [png('image.png')] });
  assert.deepEqual(frame.notices, ['Tide planner takes no files.']);
  await frame.paste({ files: [], text: 'Words' });
  assert.equal(frame.notices.length, 1);
  await frame.write('Look at this');
  await frame.key('Enter');
  assert.equal(sent(fake).length, 0);
  assert.match(hint(frame), /Tide planner takes no files\. Take them out/);
  await frame.click('drop-to');
  assert.ok(frame.find('attach'));
  box(frame).focus();
  await frame.key('Enter');
  assert.equal(sent(fake)[0].files.length, 1);
  await endAll(fake);
});

// ---------------------------------------------------------------- a change on its way, and a chat that goes
test('the chat’s messages are cleared while a changed question is on its way: each text is there once, taken or not', async t => {
  for (const [code, now] of [['offline', 'Half\n\nChanged'], [null, 'Half']]) {
    const { fake, frame } = await open(t);
    await frame.write('Half');
    await frame.click('edit-question');
    await frame.dropFiles([{ file: 'h-1', name: 'plan.pdf', size: 900 }]);
    // CodeMie's reply is late, whatever it is.
    if (code) fake.fail('chat.send', code);
    const { call } = fake;
    let release;
    const gate = new Promise(done => { release = done; });
    fake.call = async (op, args) => { try { return await call(op, args); } finally { if (op === 'chat.send') await gate; } };
    await frame.write('Changed');
    await frame.key('Enter');
    await frame.click('head-menu');
    await frame.click('clear-chat');
    release();
    await settle();
    assert.equal(box(frame).value, now);
    assert.equal(chips(frame).length, code ? 1 : 0);
    assert.doesNotMatch(words(frame.html()), /You are changing/);
  }
});
test('the chat’s messages are cleared while “Answer again” is on its way: a change that was begun isn’t one any more', async t => {
  const { fake, frame } = await open(t);
  await frame.write('Half');
  await frame.click('edit-question');
  await frame.write('Changed');
  const held = fake.hold('chat.send');
  await frame.click('answer-again');
  await frame.click('head-menu');
  await frame.click('clear-chat');
  held.release();
  await settle();
  assert.equal(box(frame).value, 'Half\n\nChanged');
  assert.doesNotMatch(words(frame.html()), /You are changing/);
});
test('another question was asked in CodeMie’s own window while one is being changed: the change doesn’t replace that one', async t => {
  // Under the number of the one that is changed: CodeMie has nothing of an answer that failed there.
  const { fake, frame } = await open(t);
  fake.forgets = 'turn';
  await frame.write('And winter?');
  await frame.key('Enter');
  fake.end(await last(fake), 'error', { code: 'server', message: 'It broke' });
  await settle();
  await frame.write('Half');
  await frame.click('edit-question');
  await frame.write('And spring?');
  fake.data.chats[0].turns.push(turn(1, 'Asked elsewhere', [answer('An answer.')]));
  await frame.show('chat', 'ch-2');
  await frame.show('chat', 'ch-1');
  assert.equal(box(frame).value, 'Half\n\nAnd spring?');
  await frame.key('Enter');
  assert.deepEqual([sent(fake).at(-1).turn, fake.data.chats[0].turns.map(x => x.user.text)], [undefined, ['How did autumn go?', 'Asked elsewhere', 'Half\n\nAnd spring?']]);
  await endAll(fake);
});
test('the same question is still the last one when the chat is read again: the change goes on', async t => {
  const { fake, frame } = await open(t);
  await frame.click('edit-question');
  await frame.write('And winter?');
  await frame.show('chat', 'ch-2');
  await frame.show('chat', 'ch-1');
  assert.match(words(frame.html()), /You are changing/);
  await frame.key('Enter');
  assert.equal(sent(fake).at(-1).turn, 0);
  await endAll(fake);
});
test('a message isn’t taken, and its chat was deleted meanwhile: it waits in a new chat with its assistant, asks no less, and that is said', async t => {
  for (const code of ['not_found', 'offline', 'cancelled']) {
    const { fake, frame } = await open(t, 'ch-2', { before: f => { f.data.chats[1].policy = 'ask'; } });
    await frame.dropFiles([{ file: 'h-1', name: 'plan.pdf', size: 900 }]);
    await choose(frame, { skill: 'sk-digest' });
    const held = await begin(fake, frame, 'And tomorrow?');
    await frame.click('chat-menu', { id: 'ch-2' });
    await frame.click('delete-chat');
    fake.fail('chat.send', code);
    const read = fake.asked('chat.get').length;
    held.release();
    await settle();
    fake.heal('chat.send');
    assert.equal(fake.asked('chat.get').length, read, 'it isn’t looked for');
    assert.match(notice(frame), /Your message to Tide planner wasn’t sent\..*Its chat was deleted, so now it is in the new chat with Tide planner, under “Not sent” in your chats\./, code);
    assert.doesNotMatch(notice(frame), /isn’t there any more/);
    if (code === 'offline') assert.match(notice(frame), /Can’t reach/);
    assert.match(words(listed(frame)), /Not sent.*And tomorrow\?/);
    await frame.click('new-with', { id: 'as-tides' });
    assert.equal(chips(frame).length, 1);
    if (code !== 'offline') assert.match(hint(frame), /^Return sends/);
    box(frame).focus();
    await frame.key('Enter');
    const { files, ...rest } = sent(fake).at(-1);
    assert.deepEqual([rest, files.length], [{ assistant: 'as-tides', text: 'And tomorrow?', skills: ['sk-digest'], ask: true }, 1]);
    await endAll(fake);
  }
});
test('the chat of a refused message was deleted: the new one asks before every tool if that one did, whoever was to answer', async t => {
  for (const other of [false, true]) {
    for (const [chat, own, ask] of [['ask', 'smart', true], ['ask', 'ask', true], ['smart', 'auto', undefined], [null, 'ask', undefined]]) {
      const { fake, frame } = await open(t, 'ch-2', { before: f => { f.data.chats[1].policy = chat; f.data.assistants[other ? 0 : 1].policy = own; } });
      await frame.write(`And the ledger?${other ? ' @' : ''}`);
      if (other) await frame.click('pick-assistant', { id: 'as-ledger' });
      const held = fake.hold('chat.send');
      await frame.key('Enter');
      await frame.click('chat-menu', { id: 'ch-2' });
      await frame.click('delete-chat');
      fake.fail('chat.send', 'offline');
      held.release();
      await settle();
      fake.heal('chat.send');
      await frame.show('chat', `new/${other ? 'as-ledger' : 'as-tides'}`);
      assert.equal(box(frame).value.trim(), 'And the ledger?');
      box(frame).focus();
      await frame.key('Enter');
      assert.equal(sent(fake).at(-1).ask, ask, `${chat}, by itself ${own}`);
      await endAll(fake);
    }
  }
});
test('the refused message was for another assistant than the deleted chat’s: the new chat is with that one, as far as it takes the choices', async t => {
  const { fake, frame } = await open(t, 'ch-1', { before: f => { f.data.assistants[1].type = 'bedrock_agentcore_runtime'; } });
  await choose(frame, { skill: 'sk-knots', source: 'src-handbook' });
  await frame.write('How high? @');
  await frame.click('pick-assistant', { id: 'as-tides' });
  const held = await begin(fake, frame, 'How high?');
  await frame.click('head-menu');
  await frame.click('delete-chat');
  // Its address is asked for once more.
  await frame.show('chat', 'ch-1');
  fake.fail('chat.send', 'not_found');
  held.release();
  await settle();
  fake.heal('chat.send');
  assert.match(frame.notices.join(' '), /Tide planner doesn’t take these, so they were left out: knot-guide/);
  assert.match(frame.notices.join(' '), /Its chat was deleted, so now it is in the new chat with Tide planner, under/);
  await frame.click('new-with', { id: 'as-tides' });
  assert.doesNotMatch(words(frame.html()), /answers this message/);
  await frame.key('Enter');
  assert.deepEqual(sent(fake).at(-1), { assistant: 'as-tides', text: 'How high?', files: [], sources: ['src-handbook'] });
  await endAll(fake);
});
test('a chat is deleted while “Answer again” is on its way: the words that stood in its box are in a new chat with who it named, and that is said', async t => {
  // CodeMie says no, or has asked it by then; the box named the usual assistant or another one.
  for (const [code, other] of [['not_found', false], ['offline', true], [null, false], [null, true]]) {
    const { fake, frame } = await open(t, 'ch-2', { before: f => { f.data.chats[1].policy = 'ask'; } });
    const { call } = fake;
    let reply;
    if (!code) fake.call = async (op, args) => { const got = await call(op, args); if (op === 'chat.send') await new Promise(go => { reply = go; }); return got; };
    await frame.write('Half a thought');
    if (other) { await frame.write('Half a thought @'); await frame.click('pick-assistant', { id: 'as-ledger' }); }
    await frame.dropFiles([{ file: 'h-1', name: 'plan.pdf', size: 900 }]);
    const held = code ? fake.hold('chat.send') : { release: () => reply() };
    await frame.click('answer-again');
    if (!code) { fake.call = call; await endAll(fake); }
    await frame.click('chat-menu', { id: 'ch-2' });
    await frame.click('delete-chat');
    if (code) fake.fail('chat.send', code);
    held.release();
    await settle();
    fake.heal('chat.send');
    const [id, name] = other ? ['as-ledger', 'Ledger reader'] : ['as-tides', 'Tide planner'];
    // The new chat on screen is one with the assistant used last.
    assert.equal(notice(frame), `The chat was deleted. What you typed in it is now in ${other ? `the message box of the new chat with ${name}` : `the new chat with ${name}, under “Not sent” in your chats`}.`);
    assert.doesNotMatch(words(listed(frame)), /Low tide/, 'the chat stays deleted');
    if (other) assert.equal(box(frame).value.trim(), 'Half a thought'); else assert.match(words(listed(frame)), /Not sent.*Half a thought/);
    await frame.show('chat', `new/${id}`);
    assert.deepEqual([box(frame).value.trim(), chips(frame).length], ['Half a thought', 1]);
    assert.match(hint(frame), /^Return sends/);
    box(frame).focus();
    await frame.key('Enter');
    assert.deepEqual([sent(fake).at(-1).assistant, sent(fake).at(-1).ask], [id, true]);
    await endAll(fake);
  }
});
test('a chat that was deleted while its message was on its way doesn’t come back with the answer', async t => {
  const { fake, frame } = await open(t, 'ch-2');
  const { call } = fake;
  let reply;
  fake.call = async (op, args) => { const got = await call(op, args); if (op === 'chat.send') await new Promise(go => { reply = go; }); return got; };
  await frame.write('And tomorrow?');
  await frame.key('Enter');
  fake.call = call;
  await endAll(fake);
  await frame.click('chat-menu', { id: 'ch-2' });
  await frame.click('delete-chat');
  const said = frame.notices.length;
  reply();
  await settle();
  assert.doesNotMatch(words(listed(frame)), /Low tide|Not sent/);
  assert.equal(frame.notices.length, said);
});
test('the same for a changed question, in the new chat that is on screen by then; “Answer again” leaves nothing', async t => {
  const { fake, frame } = await open(t);
  const remove = async () => { await frame.click('head-menu'); await frame.click('delete-chat'); };
  await frame.write('Half');
  await frame.click('edit-question');
  const held = await begin(fake, frame, 'Changed');
  await remove();
  await frame.show('chat', 'new/as-ledger');
  fake.fail('chat.send', 'not_found');
  held.release();
  await settle();
  assert.equal(box(frame).value, 'Half\n\nChanged');
  assert.match(notice(frame), /Its chat was deleted, so now it is in the message box of the new chat with Ledger reader\./);
  assert.doesNotMatch(words(frame.html()), /You are changing/);
  await frame.write('');
  fake.heal('chat.send');
  await frame.show('chat', 'ch-2');
  const again = fake.hold('chat.send');
  await frame.click('answer-again');
  await remove();
  fake.fail('chat.send', 'not_found');
  const said = frame.notices.length;
  again.release();
  await settle();
  assert.equal(frame.notices.length, said);
  assert.doesNotMatch(words(listed(frame)), /Not sent/);
});
