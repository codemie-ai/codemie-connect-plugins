// What a message goes with: the menus behind @ and /, the model, data and tools, and what an assistant
// takes of it.
import assert from 'node:assert/strict';
import test from 'node:test';
import { begin, boxOf as box, endAll, hint, last, open, sent, words } from './helpers/chat-page.mjs';
import { settle } from './helpers/fake-frame.mjs';
import { same } from './helpers/same.mjs';

// ---------------------------------------------------------------- who answers, skills, model, data
test('@ picks who answers this one message, with the keyboard', async t => {
  const { fake, frame } = await open(t);
  await frame.write('mira@');
  assert.equal(frame.menu(), '', 'an address isn’t a mention');
  await frame.write('@');
  assert.match(words(frame.menu()), /Tide planner.*Lamp keeper/);
  await frame.key('Escape');
  assert.equal(frame.menu(), '');
  same(frame.doc.activeElement, box(frame));
  await frame.write('Ask @');
  t.mock.timers.enable({ apis: ['setTimeout'] });
  await frame.type('find-pick', 'tide');
  t.mock.timers.tick(250);
  await settle();
  await frame.key('Enter');
  assert.equal(frame.menu(), '');
  assert.equal(box(frame).value, 'Ask ', 'the character that opened it is gone');
  same(frame.doc.activeElement, box(frame));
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
test('the text moves under an open @ menu: picking takes out the @, and no letter of the user’s', async t => {
  for (const [first, typed, at, caret, now] of [['First', 'Second @', 8, 'First\n\nSecond '.length, 'First\n\nSecond '], ['@home', '@', 1, 0, '@home\n\n'], ['First', 'Ask @ about it  ', 5, 0, 'First\n\nAsk  about it']]) {
    const { fake, frame } = await open(t, 'new/as-ledger');
    const held = await begin(fake, frame, first);
    await frame.click('new-chat');
    const el = box(frame);
    el.focus();
    el.value = typed;
    el.setSelectionRange(at, at);
    frame.doc.fire('input', el);
    await settle();
    assert.match(frame.menu(), /Which assistant/);
    fake.fail('chat.send', 'offline');
    held.release();
    await settle();
    await frame.click('pick-assistant', { id: 'as-tides' });
    assert.equal(box(frame).value, now, typed);
    if (caret) assert.equal(box(frame).selectionStart, caret);
  }
});
test('a refused starter comes behind the @ whose menu is open: picking takes out that one', async t => {
  const { fake, frame } = await open(t);
  fake.data.chats[0].turns.length = 0;
  await frame.show('chat', 'ch-2');
  await frame.show('chat', 'ch-1');
  const held = fake.hold('chat.send');
  await frame.click('say');
  await frame.write('@');
  fake.fail('chat.send', 'offline');
  held.release();
  await settle();
  await frame.click('pick-assistant', { id: 'as-tides' });
  assert.equal(box(frame).value.trim(), 'What changed this week?');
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
test('a Marketplace assistant of a project the user isn’t in: its chat has models, belongs to no project, and never asks for that one', async t => {
  const looks = async (frame, when) => {
    await frame.click('toggle-panel');
    await frame.click('open-picker', { kind: 'model' });
    assert.match(words(frame.menu()), /Plain model.*Deep model/, when);
    await frame.key('Escape');
    await frame.click('tools-menu');
    assert.match(words(frame.menu()), /Make images/, when);
    await frame.key('Escape');
    const [data, add] = ['.composer', '.config'].map(at => frame.doc.querySelector(`${at} [data-kind=source]`));
    assert.deepEqual([data, add].map(el => el.getAttribute('aria-disabled')), ['true', 'true'], when);
    assert.equal(data.getAttribute('title'), 'Data sources belong to a project, and this chat has none', when);
    assert.doesNotMatch(frame.doc.querySelector('.under-title').textContent, /orchard/, when);
    await frame.click('toggle-panel', { act: 'toggle-panel' });
  };
  const { fake, frame } = await open(t, 'new/as-lamp');
  await looks(frame, 'a new one');
  await frame.write('How high?');
  await frame.key('Enter');
  await endAll(fake);
  await looks(frame, 'begun here');
  assert.deepEqual(sent(fake), [{ assistant: 'as-lamp', text: 'How high?', files: [] }]);
  const [chat] = fake.data.chats;
  const again = await open(t, chat.id, { before: f => { f.data.chats.unshift(structuredClone(chat)); } });
  await looks(again.frame, 'read from CodeMie');
  for (const f of [fake, again.fake]) {
    assert.deepEqual(f.asked('models.list').filter(a => a.project), []);
    assert.deepEqual(f.asked('sources.list'), []);
  }
});
test('a menu is open when its chat’s project becomes known: it gets that project’s list and never stays at “Loading…”', async t => {
  // A new chat: the assistant, and with it the project, is still being read.
  for (const [menu, use] of [
    [['open-picker', { kind: 'model' }], async frame => { await frame.type('find-pick', 'deep'); assert.match(words(frame.menu()), /Deep model/); }],
    [['tools-menu'], async frame => { await frame.click('flip', { key: 'web' }); assert.match(words(frame.menu()), /Make images/); }],
  ]) {
    let held;
    const { fake, frame } = await open(t, 'new/as-ledger', { before: f => { held = f.hold('assistants.get'); } });
    await frame.click(...menu);
    held.release();
    await settle();
    await use(frame);
    await frame.key('Escape');
    assert.deepEqual(fake.asked('models.list').map(a => a.project), [undefined, 'harbor'], 'once each');
  }
  // A chat that is still being read, in another project than its assistant is.
  const { fake, frame } = await open(t, 'new/as-ledger');
  const held = fake.hold('chat.get');
  await frame.show('chat', 'ch-1');
  await frame.click('open-picker', { kind: 'source' });
  fake.data.assistants[0].project = 'lantern';
  held.release();
  await settle();
  await frame.type('find-pick', 'handbook');
  assert.match(words(frame.menu()), /Harbor handbook/);
  assert.deepEqual(fake.asked('sources.list'), [{ project: 'harbor' }, { project: 'lantern' }]);
});
test('Return in a picker picks from what is typed, not from the rows of before', async t => {
  const { frame } = await open(t);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  await frame.write('@');
  await frame.type('find-pick', 'tide');
  await frame.key('Enter');
  assert.match(words(frame.html()), /Tide planner answers this message/);
  await frame.write('/');
  await frame.type('find-pick', 'knot');
  await frame.key('Enter');
  assert.match(words(frame.html()), /Skills 1/);
  await frame.click('open-picker', { kind: 'skill' });
  assert.equal(frame.find('pick-skill', { id: 'sk-knots' }).getAttribute('aria-checked'), 'true');
});
test('Return in a picker that finds nothing, or whose words change meanwhile, picks nothing', async t => {
  const { fake, frame } = await open(t);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  await frame.write('@');
  await frame.type('find-pick', 'nobody by that name');
  await frame.key('Enter');
  assert.notEqual(frame.menu(), '');
  await frame.type('find-pick', 'tide');
  const held = fake.hold('assistants.list');
  await frame.key('Enter');
  await frame.type('find-pick', 'ledger');
  held.release();
  await settle();
  assert.notEqual(frame.menu(), '');
  assert.doesNotMatch(words(frame.html()), /answers this message/);
});
test('a picker’s older answer never stands in for the newer one, and no row changes under the keyboard', async t => {
  const { fake, frame } = await open(t);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  await frame.write('@');
  const type = async q => { await frame.type('find-pick', q); t.mock.timers.tick(250); await settle(); };
  const held = fake.hold('assistants.list');
  const second = fake.hold('assistants.list');
  await type('lamp');
  await type('tide');
  assert.match(words(frame.menu()), /Tide planner/);
  held.release();
  second.release();
  await settle();
  assert.match(words(frame.menu()), /Tide planner/);
  assert.doesNotMatch(words(frame.menu()), /Lamp keeper/);
  const late = fake.hold('assistants.list');
  await type('');
  await frame.key('ArrowDown');
  assert.equal(frame.doc.activeElement.dataset.id, 'as-tides');
  late.release();
  await settle();
  assert.equal(frame.doc.activeElement.dataset.input, 'find-pick', 'the row is another one now');
});

// ---------------------------------------------------------------- what an assistant and a model take
test('an assistant that runs outside CodeMie: no files, model, skills or tools to choose, and none are sent', async t => {
  const { fake, frame } = await open(t, 'ch-1', { before: f => { Object.assign(f.data.assistants[1], { type: 'bedrock_agentcore_runtime', policy: 'auto' }); } });
  await frame.click('open-picker', { kind: 'model' });
  await frame.click('pick-model', { id: 'deep' });
  await frame.click('open-picker', { kind: 'skill' });
  await frame.click('pick-skill', { id: 'sk-digest' });
  await frame.key('Escape');
  await frame.click('tools-menu');
  await frame.click('flip', { key: 'web' });
  await frame.key('Escape');
  await frame.write('@');
  await frame.click('pick-assistant', { id: 'as-tides' });
  const bar = () => frame.doc.querySelectorAll('.composer-bar button').map(b => b.dataset.kind ?? b.dataset.act);
  assert.deepEqual(bar(), ['source', 'send']);
  await frame.write('And on Friday?');
  await frame.key('Enter');
  assert.deepEqual(sent(fake).at(-1), { chat: 'ch-1', assistant: 'as-tides', text: 'And on Friday?', files: [] });
  await endAll(fake);
  assert.deepEqual(bar(), ['attach', 'tools-menu', 'skill', 'source', 'model', 'send'], 'the usual one has them as before');
  await frame.show('chat', 'new/as-tides');
  await frame.click('toggle-panel');
  const panel = words(frame.doc.querySelector('.config').innerHTML);
  assert.doesNotMatch(panel, /Skills|Web search|Model /);
  assert.match(panel, /runs outside CodeMie/);
  assert.ok(!frame.doc.querySelector('[data-act=policy]'));
});
test('a picture for a model that reads none: the message can go, and the hint says it', async t => {
  const { fake, frame } = await open(t);
  fake.dropped.set('h-1', 'chart.png');
  await frame.dropFiles([{ file: 'h-1', name: 'chart.png', size: 40 }]);
  assert.match(hint(frame), /^Return sends/);
  await frame.click('open-picker', { kind: 'model' });
  await frame.click('pick-model', { id: 'deep' });
  assert.match(hint(frame), /Deep model can’t read pictures/);
  await frame.write('What is on it?');
  await frame.key('Enter');
  assert.equal(sent(fake).length, 1);
  await endAll(fake);
  assert.match(hint(frame), /^Return sends/);
});
test('a picture for a chat whose own model reads none: said without opening any menu', async t => {
  const { fake, frame } = await open(t, 'ch-1', { before: f => { f.data.chats[0].model = 'deep'; } });
  fake.dropped.set('h-1', 'chart.png');
  await frame.dropFiles([{ file: 'h-1', name: 'chart.png', size: 40 }]);
  assert.match(hint(frame), /Deep model can’t read pictures/);
  const failing = await open(t);
  failing.fake.fail('models.list', 'offline');
  failing.fake.dropped.set('h-1', 'chart.png');
  await failing.frame.click('toggle-panel');
  await failing.frame.dropFiles([{ file: 'h-1', name: 'chart.png', size: 40 }]);
  await failing.frame.write('Hello');
  assert.equal(failing.fake.asked('models.list').length, 2, 'each list is asked for once, not at each redraw');
});
test('a picture in a chat on a model that reads none, for another assistant: the chat’s model counts for everybody who answers there', async t => {
  const { fake, frame } = await open(t, 'ch-1', { before: f => { f.data.chats[0].model = 'deep'; } });
  fake.dropped.set('h-1', 'chart.png');
  await frame.dropFiles([{ file: 'h-1', name: 'chart.png', size: 40 }]);
  assert.match(hint(frame), /Deep model can’t read pictures/);
  await frame.write('What is this? @');
  await frame.click('pick-assistant', { id: 'as-tides' });
  assert.match(hint(frame), /Deep model can’t read pictures/);
  await frame.click('open-picker', { kind: 'model' });
  await frame.click('pick-model', { id: 'plain' });
  assert.match(hint(frame), /^Return sends/, 'but for the one chosen for this message');
});
test('“Make images” is there when CodeMie has a model that makes them', async t => {
  const { fake, frame } = await open(t);
  await frame.click('tools-menu');
  assert.match(words(frame.menu()), /Make images/);
  assert.deepEqual(fake.asked('models.list').filter(a => a.makes), [{ project: 'harbor', makes: 'images' }]);
  const none = await open(t, 'ch-1', { before: f => { f.data.imageModels = []; } });
  await none.frame.click('tools-menu');
  assert.match(words(none.frame.menu()), /Web search/);
  assert.doesNotMatch(words(none.frame.menu()), /Make images/);
  await none.frame.key('Escape');
  await none.frame.click('toggle-panel');
  assert.doesNotMatch(words(none.frame.html()), /Make images/);
});
test('a tool is on, off, or as the assistant is set, and goes back to that', async t => {
  const { fake, frame } = await open(t);
  const say = async text => { await frame.write(text); box(frame).focus(); await frame.key('Enter'); await endAll(fake); return sent(fake).at(-1).web; };
  const flip = async () => { await frame.click('tools-menu'); await frame.click('flip', { key: 'web' }); const said = words(frame.find('flip', { key: 'web' }).innerHTML); await frame.key('Escape'); return said; };
  assert.equal(await say('One'), undefined);
  assert.match(await flip(), /On in this chat/);
  assert.equal(await say('Two'), true);
  assert.match(await flip(), /Off in this chat/);
  assert.equal(await say('Three'), false);
  assert.match(await flip(), /Look things up online/);
  assert.equal(await say('Four'), undefined);
  await frame.click('toggle-panel');
  await frame.change('tool', 'off', { key: 'web' });
  assert.equal(await say('Five'), false);
  await frame.change('tool', '', { key: 'web' });
  assert.equal(await say('Six'), undefined);
});
test('a new chat whose assistant asks before everything: what can’t be chosen yet is off, and it says so', async t => {
  const { frame } = await open(t, 'new/as-ledger', { before: f => { f.data.assistants[0].policy = 'ask'; } });
  await frame.click('toggle-panel');
  const off = () => ['ask', 'smart', 'auto'].filter(id => frame.find('policy', { id }).getAttribute('aria-disabled') === 'true');
  assert.deepEqual(off(), ['smart', 'auto']);
  assert.match(words(frame.html()), /The others can be chosen once the chat has begun/);
  await frame.show('chat', 'new/as-tides');
  assert.deepEqual(off(), ['auto']);
});

test('Chat settings: the model’s button shows that it opens a menu, as the tools’ beside it', async t => {
  const { frame } = await open(t);
  await frame.click('toggle-panel');
  const button = frame.doc.querySelector('.config [data-act=open-picker][data-kind=model]');
  assert.equal(button.getAttribute('aria-haspopup'), 'dialog');
  assert.equal(button.querySelectorAll('svg').length, 1);
});

test('up to twenty data sources go with a message, also when two unsent ones become one', async t => {
  const { fake, frame } = await open(t, 'new/as-ledger', { before: f => { for (let i = 0; i < 25; i += 1) f.data.sources.push({ id: `src-${i}`, name: `Source ${i}`, kind: 'Wiki' }); } });
  await frame.click('open-picker', { kind: 'source' });
  assert.match(words(frame.menu()), /Up to 20, searched besides the assistant’s own data\./);
  for (let i = 0; i < 21; i += 1) await frame.click('pick-source', { id: `src-${i}` });
  assert.deepEqual(frame.notices, ['A message takes up to 20 data sources.']);
  await frame.key('Escape');
  const held = await begin(fake, frame, 'First');
  await frame.click('new-chat');
  await frame.click('open-picker', { kind: 'source' });
  await frame.click('pick-source', { id: 'src-24' });
  await frame.key('Escape');
  await frame.write('Second');
  fake.fail('chat.send', 'offline');
  held.release();
  await settle();
  assert.match(frame.notices.join(' '), /Left out: Source 19\./);
  fake.heal('chat.send');
  await frame.key('Enter');
  assert.equal(sent(fake).at(-1).sources.length, 20);
  await endAll(fake);
});
test('a menu with more than it shows says so, and so does one whose half couldn’t be read', async t => {
  const { fake, frame } = await open(t, 'ch-1', { before: f => {
    for (let i = 0; i < 120; i += 1) { f.data.sources.push({ id: `src-${i}`, name: `Source ${i}`, kind: 'Wiki' }); f.data.skills.push({ ...f.data.skills[0], id: `sk-${i}`, name: `skill-${i}` }); }
  } });
  await frame.click('open-picker', { kind: 'source' });
  assert.match(words(frame.menu()), /Search to see more\./);
  await frame.type('find-pick', 'source 11');
  assert.doesNotMatch(words(frame.menu()), /see more|Type more/);
  await frame.key('Escape');
  await frame.click('open-picker', { kind: 'skill' });
  assert.match(words(frame.menu()), /Search to see more\./, 'the first ones of each kind only');
  await frame.key('Escape');
  await frame.write('@');
  assert.doesNotMatch(words(frame.menu()), /see more/);
  await frame.key('Escape');
  const { call } = fake;
  for (const [scope, said, kept] of [['marketplace', 'The Marketplace couldn’t be read', 'Ledger reader'], ['project', 'Your projects couldn’t be read', 'Lamp keeper']]) {
    let isDown = true;
    fake.call = async (op, args) => { if (isDown && op === 'assistants.list' && args.scope === scope) throw Object.assign(new Error('Offline'), { code: 'offline' }); return call(op, args); };
    await frame.write('');
    await frame.write('@');
    assert.match(words(frame.menu()), new RegExp(`${kept}.*${said}\\. Try again`));
    isDown = false;
    await frame.click('pick-again');
    assert.doesNotMatch(words(frame.menu()), /couldn’t be read/);
    await frame.key('Escape');
  }
});
