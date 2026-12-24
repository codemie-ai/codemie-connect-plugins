// The CodeMie plugin and the account: whose data is on the pages, what Settings offers, the project
// menu, and the addresses of CodeMie's own pages.
import test from 'node:test';
import assert from 'node:assert/strict';
import { S } from '../plugins/codemie/ui/kit.js';
import { codemieUrl, webLink } from '../plugins/codemie/ui/account.js';
import { assistant, fakeCodemie, ORIGIN } from './helpers/fake-codemie.mjs';
import { openFrame, settle } from './helpers/fake-frame.mjs';

const start = async (t, opts) => { const codemie = fakeCodemie(t, opts); return { codemie, frame: await openFrame(t, { codemie }) }; };
const read = html => html.replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

test('another server with the same name: nothing of the first stays', async t => {
  const { codemie, frame } = await start(t);
  await frame.section();
  await frame.show('assistants');
  S.assistants.q = 'tide';
  S.draft = { text: 'about the first server' };
  codemie.data.account.state = 'expired';
  await frame.click('tab', { page: 'assistants', id: 'marketplace' });
  codemie.person = { origin: 'https://tides.example.com' };
  codemie.data.assistants = [assistant('as-new', { name: 'Reef guide', favorite: true })];
  codemie.data.market = [];
  const html = await frame.click('sign-in');
  assert.match(html, /tides\.example\.com[\s\S]*Reef guide/);
  assert.doesNotMatch(html, /Ledger reader|Lamp keeper/);
  assert.deepEqual([S.assistants.q, S.draft], ['', null]);
  const settings = await frame.section();
  assert.match(settings, /Reef guide/);
  assert.doesNotMatch(settings, /Ledger reader/);
});

test('an ended session that comes without a name: the pages live with it, and somebody else starts afresh', async t => {
  const { codemie, frame } = await start(t);
  await frame.show('assistants');
  S.assistants.q = 'tide';
  codemie.data.account = { state: 'expired', name: 'Mira Holt', origin: ORIGIN, role: null, projects: [], features: {} };
  await frame.click('tab', { page: 'assistants', id: 'marketplace' });
  for (const id of ['chat', 'assistants', 'skills', 'analytics']) assert.match(await frame.show(id), /sign-in has ended/, id);
  assert.match(await frame.section(), /sign-in has ended/);
  await frame.show('assistants');
  assert.equal(S.assistants.q, 'tide', 'taken as the same person until somebody signs in');
  codemie.person = { username: 'oskar.lind', name: 'Oskar Lind' };
  await frame.click('sign-in');
  assert.equal(S.assistants.q, '');
});

test('an ended session of another server without a name: the pages are emptied once, not at every read', async t => {
  const { codemie, frame } = await start(t);
  await frame.show('assistants');
  S.assistants.q = 'tide';
  codemie.data.account = { state: 'expired', name: null, username: null, origin: 'https://tides.example.com', role: null, projects: [], features: {} };
  await frame.click('tab', { page: 'assistants', id: 'marketplace' });
  await frame.show('skills');
  assert.equal(S.assistants.q, '', 'nothing of the first server stays');
  S.draft = { text: 'typed after that' };
  S.assistants.q = 'reef';
  for (const id of ['assistants', 'skills']) await frame.show(id);
  assert.deepEqual([S.assistants.q, S.draft], ['reef', { text: 'typed after that' }]);
});

test('somebody else whose server knows only their name: nothing of the first stays', async t => {
  const { codemie, frame } = await start(t);
  await frame.show('assistants');
  S.assistants.q = 'tide';
  codemie.data.account.state = 'expired';
  await frame.click('tab', { page: 'assistants', id: 'marketplace' });
  codemie.person = { username: null, name: 'Oskar Lind' };
  await frame.click('sign-in');
  assert.equal(S.assistants.q, '');
});

test('somebody whose server tells no user name is never taken for the one before: nothing stays, whatever is told of either', async t => {
  const NONE = { username: null, name: null };
  const ways = {
    'neither has names': [NONE, NONE], 'only the second has none': [{}, NONE], 'the same name': [{ name: 'Mira Holt' }, { username: null, name: 'Mira Holt' }],
    'the same name, and never a user name': [{ username: null, name: 'Mira Holt' }, { username: null, name: 'Mira Holt' }], 'only the first has none': [NONE, { username: 'oskar.lind', name: 'Oskar Lind' }],
    'an empty one': [{ username: '', name: '' }, { username: '', name: '' }],
  };
  // The second one signs in here, or in another window of Connect.
  for (const [name, [first, second]] of Object.entries(ways)) {
    for (const isHere of [true, false]) {
      const codemie = fakeCodemie(t);
      Object.assign(codemie.data.account, first);
      const frame = await openFrame(t, { codemie });
      await frame.show('chat', 'new');
      await frame.write('a secret of the first person');
      codemie.data.account.state = 'expired';
      await frame.hide();
      await frame.show('chat', 'ch-1');
      codemie.data.chats = codemie.data.chats.slice(1);
      codemie.person = second;
      if (isHere) await frame.click('sign-in'); else Object.assign(codemie.data.account, second, { state: 'in' });
      const heard = frame.hosted.filter(h => h.name === 'account').length;
      await frame.show('chat', 'ch-2');
      await frame.show('chat', 'new');
      assert.doesNotMatch(frame.main.innerHTML, /secret|Autumn/, `${name}, ${isHere ? 'here' : 'elsewhere'}`);
      assert.equal(frame.doc.querySelector('.composer textarea').value, '', name);
      if (!isHere) assert.equal(frame.hosted.filter(h => h.name === 'account').length, heard + 1, 'the host half hears of it');
    }
  }
});

test('while a sign-in without a user name has ended, what is here stays readable', async t => {
  const { codemie, frame } = await start(t);
  Object.assign(codemie.data.account, { username: null, name: null });
  await frame.show('chat', 'ch-1');
  await frame.write('half a thought');
  codemie.data.account.state = 'expired';
  await frame.click('answer-again');
  await frame.show('chat', 'ch-1');
  assert.equal(frame.doc.querySelector('.composer textarea').value, 'half a thought');
  assert.match(read(frame.html()), /Your CodeMie sign-in has ended\. What you typed is kept/);
});

test('the host half hears of every change of the account, whoever finds it, and once', async t => {
  const { codemie, frame } = await start(t);
  const heard = () => frame.hosted.filter(h => h.name === 'account').length;
  await frame.show('assistants');
  await frame.show('skills');
  assert.equal(heard(), 0, 'it reads the account itself at the start');
  codemie.data.account.state = 'expired';
  await frame.click('tab', { page: 'skills', id: 'marketplace' });
  await frame.show('assistants');
  assert.equal(heard(), 1, 'the session ended');
  await frame.show('skills');
  assert.equal(heard(), 1);
  Object.assign(codemie.data.account, { state: 'in', username: 'oskar.lind', name: 'Oskar Lind' });
  await frame.show('assistants');
  assert.equal(heard(), 2, 'somebody else signed in, in another window of Connect');
  await frame.section();
  await frame.click('sign-out');
  assert.equal(heard(), 3, 'signing out is told once');
  await frame.click('sign-in');
  assert.equal(heard(), 4, 'and so is signing in');
  codemie.data.account.state = 'expired';
  await frame.hide();
  await frame.section();
  await frame.click('sign-in');
  assert.equal(heard(), 5, 'also when only the host half can have seen that the session ended');
});

test('signed out in another window: at the next call the chats and the draft go, and nobody after that sees them', async t => {
  const { codemie, frame } = await start(t);
  await frame.show('chat', 'ch-1');
  await frame.write('about the harbor');
  Object.assign(codemie.data.account, { state: 'out', origin: null, name: null, username: null, role: null, projects: [], features: {} });
  const html = await frame.click('answer-again');
  assert.match(read(html), /^Sign in to use CodeMie here/);
  assert.doesNotMatch(html, /Autumn|harbor/);
  Object.assign(codemie.data.account, { state: 'in', origin: ORIGIN, username: 'oskar.lind', name: 'Oskar Lind' });
  codemie.data.chats = [];
  await frame.hide();
  await frame.show('chat', 'new');
  assert.doesNotMatch(frame.html(), /Autumn|harbor/);
  assert.equal(frame.doc.querySelector('.composer textarea').value, '');
});

test('somebody else has signed in, seen while a sheet or a menu is open: both close, with what they show', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 11, 22, 14) });
  for (const [id, route, ...clicks] of [
    ['chat', 'ch-1', ['chat-menu', { id: 'ch-1' }], ['rename-chat']],
    ['chat', 'ch-1', ['share-chat']],
    ['chat', 'ch-1', ['chat-menu', { id: 'ch-1' }], ['move-chat']],
    ['chat', 'new', ['open-picker', { kind: 'skill' }]],
    ['assistants', '', ['pick-project']],
  ]) {
    const { codemie, frame } = await start(t);
    await frame.show('skills');
    // A minute later the next page asks who is signed in, and is shown meanwhile.
    t.mock.timers.tick(61_000);
    const held = codemie.hold('account.get');
    await frame.show(id, route);
    for (const click of clicks) await frame.click(...click);
    assert.ok(frame.sheet || frame.menu());
    Object.assign(codemie.data.account, { username: 'oskar.lind', name: 'Oskar Lind' });
    held.release();
    await settle();
    assert.equal(S.account.name, 'Oskar Lind');
    assert.deepEqual([!frame.sheet, !frame.menu()], [true, true], clicks.join());
  }
});

test('settings: signing in and out from there', async t => {
  const { frame } = await start(t, { state: 'out' });
  assert.match(await frame.section(), /Not signed in/);
  const html = await frame.click('sign-in');
  assert.match(html, /Mira Holt/);
  assert.match(html, /<option value="as-ledger">Ledger reader/, 'and what it offers is read');
  const out = await frame.click('sign-out');
  assert.match(out, /Not signed in/);
  assert.doesNotMatch(out, /Mira Holt|Ledger reader/);
});

test('settings: the assistants offered are read each time, and a failed read is said', async t => {
  const { codemie, frame } = await start(t);
  assert.doesNotMatch(await frame.section(), /Tide planner/);
  await frame.show('assistants');
  await frame.click('fav', { page: 'assistants', id: 'as-tides' });
  assert.match(await frame.section(), /<option value="as-tides">Tide planner/);
  await frame.hide();
  codemie.fail('assistants.list', 'offline');
  const failed = await frame.section();
  assert.match(failed, /couldn’t be read/);
  assert.match(failed, /Tide planner/, 'what was read stays');
  codemie.heal('assistants.list');
  codemie.data.assistants[1].favorite = false;
  const again = await frame.click('again');
  assert.doesNotMatch(again, /couldn’t be read|Tide planner/);
});

test('addresses of CodeMie’s own pages', async t => {
  await start(t);
  S.account = { state: 'in', origin: ORIGIN };
  assert.equal(codemieUrl(), `${ORIGIN}/`);
  assert.equal(codemieUrl('assistants', 'as-ledger', 'edit'), `${ORIGIN}/assistants/as-ledger/edit`);
  assert.equal(codemieUrl('chats', 'a/../b?c#d'), `${ORIGIN}/chats/a%2F..%2Fb%3Fc%23d`);
  assert.equal(codemieUrl('analytics'), `${ORIGIN}/analytics`);
  for (const origin of [null, 'http://localhost:8080', 'javascript:alert(1)']) {
    S.account = { state: 'in', origin };
    assert.equal(codemieUrl('analytics'), '', 'Connect opens https only');
    assert.equal(webLink('Open', 'Open', 'analytics'), '');
  }
});

/** An admin's project menu, open; `find` types in it and lets the wait for the typing pass. */
async function projectMenu(t, role = 'admin') {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { codemie, frame } = await start(t, { role });
  await frame.show('assistants');
  await frame.click('pick-project', { page: 'assistants' });
  const words = () => read(frame.menu());
  const wait = async () => { t.mock.timers.tick(300); await settle(); };
  return { codemie, frame, words, wait, find: async q => { await frame.type('find-project', q); await wait(); } };
}

test('an auditor looks for any project, as an admin does; a member only among their own', async t => {
  const { codemie, words, find } = await projectMenu(t, 'auditor');
  assert.doesNotMatch(words(), /Orchard/);
  await find('orch');
  assert.match(words(), /Orchard/);
  assert.deepEqual(codemie.asked('projects.search'), [{ search: 'orch' }]);
  for (const role of ['member', 'project_admin']) {
    const other = await start(t, { role });
    await other.frame.show('assistants');
    await other.frame.click('pick-project', { page: 'assistants' });
    assert.doesNotMatch(other.frame.menu(), /find-project/, role);
  }
});

test('the project menu of an admin says that it looks, finds nothing, or could not look', async t => {
  const { codemie, frame, words, wait, find } = await projectMenu(t);
  const held = codemie.hold('projects.search');
  await frame.type('find-project', 'orch');
  assert.match(words(), /Looking for more projects…/);
  assert.doesNotMatch(words(), /No project matches/);
  await wait();
  assert.match(words(), /Looking for more projects…/);
  held.release();
  await settle();
  assert.match(words(), /Orchard/);
  assert.doesNotMatch(words(), /Looking/);
  await find('zzz');
  assert.match(words(), /No project matches/);
  codemie.fail('projects.search', 'offline');
  await find('lan');
  assert.match(words(), /couldn’t be read/);
  assert.doesNotMatch(words(), /No project matches/);
  codemie.heal('projects.search');
  await frame.click('find-project-again');
  await wait();
  assert.match(words(), /Lantern/);
});

test('a late project search is drawn in no other menu', async t => {
  const { codemie, frame, words, find } = await projectMenu(t);
  const held = codemie.hold('projects.search');
  await find('orch');
  assert.equal(codemie.asked('projects.search').length, 1, 'it is on its way');
  await frame.key('Escape');
  await frame.show('assistants', 'as-ledger');
  await frame.click('assistant-menu');
  assert.match(words(), /new chats/);
  held.release();
  await settle();
  assert.match(words(), /new chats/);
  assert.doesNotMatch(words(), /Orchard|All projects/);
});

test('a project search still waiting when the menu closes is not asked', async t => {
  const { codemie, frame, wait } = await projectMenu(t);
  await frame.type('find-project', 'orch');
  await frame.key('Escape');
  await wait();
  assert.equal(codemie.asked('projects.search').length, 0);
  assert.deepEqual(frame.notices, []);
});

test('a list of projects that is cut says how to see the others', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { codemie, frame } = await start(t);
  codemie.data.account.projects.push(...Array.from({ length: 120 }, (_, i) => ({ name: `reef-${i}`, title: `Reef ${i}`, admin: false })));
  await frame.show('assistants');
  await frame.click('pick-project', { page: 'assistants' });
  assert.match(read(frame.menu()), /Search to see more\.$/);
  await frame.type('find-project', 'reef 11');
  assert.doesNotMatch(read(frame.menu()), /see more/);
  await frame.key('Escape');
  await frame.show('analytics');
  await settle();
  await frame.click('an-choose', { kind: 'projects' });
  assert.match(read(frame.menu()), /Search to see more\.$/);
  await frame.type('an-look', 'reef 11');
  assert.doesNotMatch(read(frame.menu()), /see more/);
});
