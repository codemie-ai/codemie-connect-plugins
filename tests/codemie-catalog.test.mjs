// Assistants and Skills: lists, details and what is on this Mac, as the HTML the pages give for
// invented answers of the service.
import test from 'node:test';
import assert from 'node:assert/strict';
import { S, search } from '../plugins/codemie/ui/kit.js';
import { assistant, fakeCodemie, installed, ORIGIN, skill } from './helpers/fake-codemie.mjs';
import { openFrame, settle } from './helpers/fake-frame.mjs';

const EVIL = `"><img src=x onerror=alert(1)>'`;
const start = async (t, opts) => { const codemie = fakeCodemie(t, opts); return { codemie, frame: await openFrame(t, { codemie }) }; };
/** What a person reads: the HTML without its tags. */
const read = html => html.replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
const cards = html => [...html.matchAll(/<article class="card"[\s\S]*?<\/article>/g)].map(m => m[0]);
/** No missing value is written out as a word. */
const clean = html => assert.doesNotMatch(read(html), /\b(null|undefined|NaN|\[object)\b/);
const nulls = (o, keep) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, keep.includes(k) || Array.isArray(v) ? (Array.isArray(v) && !keep.includes(k) ? [] : v) : null]));

test('assistants: the projects’ own first, with who made them and who sees them', async t => {
  const { codemie, frame } = await start(t);
  const html = await frame.show('assistants');
  assert.deepEqual(codemie.asked('assistants.list'), [{ scope: 'project', page: 0 }]);
  const [first, second] = cards(html);
  assert.match(read(first), /Ledger reader by Mira Holt/);
  assert.match(first, /data-act="chat-with" data-id="as-ledger"/);
  assert.match(first, /aria-label="Remove Ledger reader from favorites"[^>]*aria-pressed="true"|aria-pressed="true"[^>]*aria-label="Remove Ledger reader from favorites"/);
  assert.match(read(second), /Only you/);
  assert.match(html, /aria-selected="true"[^>]*data-id="project"|data-id="project"[^>]*aria-selected="true"/);
  assert.match(html, /<input[^>]*type="search"[^>]*aria-label="Search assistants"/);
  assert.ok(html.includes(`<a class="btn" href="${ORIGIN}/assistants/new"`), 'a new one is made in CodeMie, in the browser');
  assert.ok((await frame.show('skills')).includes(`<a class="btn" href="${ORIGIN}/skills/new"`));
});

test('assistants: tabs, filters and sorting ask the service for what they say', async t => {
  const { codemie, frame } = await start(t);
  await frame.show('assistants');
  const html = await frame.click('tab', { page: 'assistants', id: 'marketplace' });
  assert.match(read(html), /Lamp keeper/);
  assert.match(read(html), /1\.5K/);
  await frame.change('filter', 'name', { page: 'assistants', name: 'sort' });
  await frame.change('filter', 'cat-eng', { page: 'assistants', name: 'category' });
  assert.deepEqual(codemie.asked('assistants.list').slice(1), [
    { scope: 'marketplace', sort: 'usage', page: 0 }, { scope: 'marketplace', sort: 'name', page: 0 },
    { scope: 'marketplace', category: 'cat-eng', sort: 'name', page: 0 },
  ]);
  const favorites = await frame.click('tab', { page: 'assistants', id: 'favorites' });
  assert.equal(cards(favorites).length, 1);
  assert.doesNotMatch(favorites, /data-name="sort"/, 'the server sorts the marketplace only');
});

test('a search takes 300 characters, as many as Connect does', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { codemie, frame } = await start(t);
  await frame.show('assistants');
  await frame.type('find', 'tide '.repeat(100), { page: 'assistants' });
  t.mock.timers.tick(400);
  await settle();
  assert.equal(codemie.asked('assistants.list').at(-1).search, 'tide '.repeat(60).trim());
  assert.match(search('an-look', 'Find a person', ''), / maxlength="300"/);
});

test('assistants: a search waits for the typing to stop, and only its last answer is drawn', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { codemie, frame } = await start(t);
  await frame.show('assistants');
  await frame.type('find', 'ti', { page: 'assistants' });
  await frame.type('find', 'tide', { page: 'assistants' });
  assert.equal(codemie.asked('assistants.list').length, 1);
  const held = codemie.hold('assistants.list');
  t.mock.timers.tick(400);
  await frame.type('find', '', { page: 'assistants' });
  t.mock.timers.tick(400);
  await settle();
  assert.equal(cards(frame.html()).length, 2);
  held.release();
  await settle();
  assert.equal(cards(frame.html()).length, 2, 'the older answer came last and is dropped');
  await frame.type('find', EVIL, { page: 'assistants' });
  t.mock.timers.tick(400);
  await settle();
  const none = frame.html();
  assert.doesNotMatch(none, /<img/);
  assert.match(read(none), /No assistant matches/);
  assert.match(read(await frame.click('clear', { page: 'assistants' })), /Ledger reader/);
});

test('assistants: more pages are added to the ones shown', async t => {
  const { codemie, frame } = await start(t);
  codemie.data.assistants = Array.from({ length: 50 }, (_, i) => assistant(`as-${i}`, { name: `Reader ${i}` }));
  let html = await frame.show('assistants');
  assert.equal(cards(html).length, 24);
  assert.match(read(html), /24 of 50/);
  codemie.data.assistants.splice(0, 1);
  html = await frame.click('more', { page: 'assistants' });
  codemie.fail('assistants.list', 'offline');
  html = await frame.click('more', { page: 'assistants' });
  assert.equal(cards(html).length, 48, 'what was read stays');
  assert.match(html, /Can’t reach/);
  codemie.heal('assistants.list');
  html = await frame.click('more', { page: 'assistants' });
  assert.equal(new Set(html.match(/data-act="open" data-page="assistants" data-id="[^"]+"/g)).size, cards(html).length, 'none twice');
  assert.doesNotMatch(html, /data-act="more"/);
});

test('cards with every nullable field missing', async t => {
  const { codemie, frame } = await start(t);
  codemie.data.assistants = [nulls(assistant('as-bare'), ['id'])];
  codemie.data.skills = [nulls(skill('sk-bare'), ['id'])];
  for (const id of ['assistants', 'skills']) {
    const html = await frame.show(id);
    assert.equal(cards(html).length, 1);
    clean(html);
    assert.match(read(cards(html)[0]), /Untitled/);
    assert.doesNotMatch(cards(html)[0], /class="stat"/, 'an unknown figure isn’t a 0');
  }
});

test('details with every nullable field missing', async t => {
  const { codemie, frame } = await start(t);
  codemie.data.assistants = [nulls(assistant('as-bare'), ['id'])];
  codemie.data.skills = [{ ...nulls(skill('sk-bare'), ['id']), texts: {} }];
  const a = await frame.show('assistants', 'as-bare');
  clean(a);
  assert.match(read(a), /Tools None listed\./);
  const s = await frame.show('skills', 'sk-bare');
  clean(s);
  assert.match(read(s), /SKILL\.md/);
});

test('hostile text in every field stays text, attributes included', async t => {
  const { codemie, frame } = await start(t);
  const bad = { name: EVIL, about: EVIL, project: EVIL, by: EVIL, categories: [EVIL] };
  codemie.data.assistants = [assistant('as-evil', {
    ...bad, instructions: EVIL, model: EVIL, starters: [EVIL], tools: [{ kit: EVIL, tools: [EVIL] }], mcp: [EVIL], sources: [{ name: EVIL, kind: EVIL }],
    skills: [{ id: 'sk-x', name: EVIL }], helpers: [{ id: 'as-x', name: EVIL }], variables: [{ key: EVIL, about: EVIL }], type: EVIL, updated: EVIL,
  })];
  codemie.data.skills = [skill('sk-evil', {
    ...bad, content: EVIL, kits: [EVIL], mcp: [EVIL], files: [{ path: EVIL, size: 3, script: true }], assistants: [{ id: 'as-x', name: EVIL }], texts: { [EVIL]: EVIL },
  })];
  codemie.data.installed = [installed(EVIL, { name: EVIL, folder: EVIL, scope: 'project', id: 'sk-evil' })];
  codemie.data.categories = [{ id: 'cat-eng', name: EVIL }];
  codemie.data.account.projects = [{ name: EVIL, title: EVIL, admin: false }];
  const pages = [
    await frame.show('assistants'), await frame.show('assistants', 'as-evil'), await frame.show('skills'), await frame.show('skills', 'sk-evil'),
    await frame.click('file-text', { path: EVIL }), await frame.show('skills'), await frame.click('tab', { page: 'skills', id: 'installed' }), await frame.section(),
  ];
  for (const html of pages) {
    assert.doesNotMatch(html, /<img/);
    for (const tag of html.match(/<[^>]*>/g)) assert.doesNotMatch(tag.replace(/"[^"]*"/g, ''), /onerror|["'&;]/, 'no attribute was closed early');
    assert.match(html, /&lt;img|Mira Holt/);
  }
});

test('assistant details: whether its tools ask isn’t known yet', async t => {
  const { codemie, frame } = await start(t);
  codemie.data.assistants[0].unsure = true;
  assert.match(read(await frame.show('assistants', 'as-ledger')), /Tools Connect doesn’t know yet whether its tools wait\. It checks before each message\./);
  Object.assign(codemie.data.assistants[1], { unsure: true, tools: [], mcp: [], sources: [] });
  assert.doesNotMatch(read(await frame.show('assistants', 'as-tides')), /its tools wait/, 'it has none');
});

test('assistant details: one without tools of its own may still run some, and says so', async t => {
  const { codemie, frame } = await start(t);
  const [, tides] = codemie.data.assistants;
  const says = async more => { Object.assign(tides, { type: 'codemie', tools: [], mcp: [], skills: [], helpers: [], sources: [], policy: 'smart', ...more }); await frame.show('assistants'); return read(await frame.show('assistants', 'as-tides')); };
  const plain = await says({});
  assert.match(plain, /Tools None listed\./);
  assert.doesNotMatch(plain, /Asks before|without asking|only reads/, 'nothing that could ask');
  const outside = await says({ type: 'A2A' });
  assert.match(outside, /Tools It runs outside CodeMie\. Its tools aren’t known here and run without asking\./);
  assert.match(outside, /Tools Uses its tools without asking/, 'and in the overview');
  for (const more of [{ skills: [{ id: 'sk-digest', name: 'meeting-digest' }] }, { helpers: [{ id: 'as-ledger', name: 'Ledger reader' }] }, { sources: [{ name: 'Harbor handbook', kind: 'Wiki' }] }]) {
    const html = await says(more);
    assert.match(html, /Tools None of its own\. Its skills, its data and the assistants it can ask may bring some\./);
    assert.match(html, /Tools Asks before tools that change something/);
  }
  assert.match(await says({ policy: 'auto', policyLocked: true, skills: [{ id: 'sk-digest', name: 'meeting-digest' }] }), /Tools Uses its tools without asking/);
  for (const policyLocked of [true, false]) assert.doesNotMatch(await says({ policy: 'auto', policyLocked }), /without asking/, 'it has none that it could use');
});

test('assistant details: what it does, what it may do, what it needs', async t => {
  const { codemie, frame } = await start(t);
  const html = await frame.show('assistants', 'as-ledger');
  const words = read(html);
  for (const part of ['Ledger reader', 'by Mira Holt', 'What as-ledger does.', 'What changed this week?', 'Answer in short sentences.', 'Plain model',
    'Tracker', 'Find issue, Read issue', 'tide-server', 'Harbor handbook', 'meeting-digest', 'Tide planner', 'TRACKER_TOKEN', 'Your tracker sign-in',
    'Asks before tools that change something', 'The project']) assert.ok(words.includes(part), part);
  await frame.click('starter', { id: 'as-ledger', text: 'What changed this week?' });
  assert.equal(frame.went[0], 'chat/new/as-ledger');
  assert.deepEqual(codemie.asked('chat.send'), [{ assistant: 'as-ledger', text: 'What changed this week?', files: [] }], 'a starter is sent at once');
});

test('details: open and edit in CodeMie, and copy the link', async t => {
  const { frame } = await start(t);
  for (const [page, id, menu] of [['assistants', 'as-ledger', 'assistant-menu'], ['skills', 'sk-digest', 'skill-menu']]) {
    await frame.show(page, id);
    for (const [words, address] of [['Open in CodeMie', `${ORIGIN}/${page}/${id}`], ['Edit in CodeMie', `${ORIGIN}/${page}/${id}/edit`]]) {
      await frame.click(menu);
      await frame.follow(words);
      assert.equal(frame.opened.at(-1), address);
      assert.equal(frame.menu(), '', 'the menu doesn’t wait behind Connect’s dialog');
    }
    await frame.click(menu);
    await frame.click('copy-link');
    assert.equal(frame.copied.at(-1), `${ORIGIN}/${page}/${id}`);
    assert.equal(frame.menu(), '');
  }
});

test('details: one that runs outside CodeMie over A2A has a form of its own there', async t => {
  const { codemie, frame } = await start(t);
  codemie.data.assistants[1].type = 'A2A';
  await frame.show('assistants', 'as-tides');
  for (const [words, address] of [['Open in CodeMie', 'as-tides'], ['Edit in CodeMie', 'remote/as-tides/edit']]) {
    await frame.click('assistant-menu');
    await frame.follow(words);
    assert.equal(frame.opened.at(-1), `${ORIGIN}/assistants/${address}`);
  }
});

test('assistant details: what its card said shows at once', async t => {
  const { codemie, frame } = await start(t);
  await frame.show('assistants');
  const held = codemie.hold('assistants.get');
  await frame.click('open', { page: 'assistants', id: 'as-tides' });
  await settle();
  assert.match(read(frame.html()), /Tide planner.*Loading the rest/);
  held.release();
  await settle();
  assert.match(read(frame.html()), /Answer in short sentences/);
});

test('assistant details: where it is on this Mac, without a visit to Skills', async t => {
  const { codemie, frame } = await start(t);
  codemie.data.installed = [installed('in-a', { kind: 'assistant', id: 'as-ledger', name: 'Ledger reader' })];
  assert.match(read(await frame.show('assistants', 'as-ledger')), /On this Mac Claude Code · all projects/);
});

test('assistant details: very long instructions are cut, and that is said', async t => {
  const { codemie, frame } = await start(t);
  codemie.data.assistants[0].instructions = 'y'.repeat(300_000);
  const html = await frame.show('assistants', 'as-ledger');
  assert.ok(html.length < 250_000);
  assert.match(read(html), /Only the beginning is shown/);
});

test('an address no id has is told at once', async t => {
  const { frame } = await start(t);
  await frame.show('assistants');
  assert.match(read(await frame.show('assistants', '../../secret')), /This assistant is gone/);
});

test('assistant details: gone, not allowed, ids nobody has, and a route opened directly', async t => {
  const { codemie, frame } = await start(t);
  assert.match(read(await frame.show('assistants', 'as-nobody')), /This assistant is gone/);
  assert.match(frame.html(), /data-act="go" data-to="assistants"/);
  const asked = codemie.calls.length;
  assert.match(read(await frame.show('assistants', '../../secret')), /This assistant is gone/);
  assert.equal(codemie.calls.slice(asked).filter(c => c.op === 'assistants.get').length, 0, 'never asked for');
  codemie.fail('assistants.get', 'permission');
  assert.match(frame.html(), /gone/);
  assert.match(read(await frame.show('assistants', 'as-ledger')), /can’t open/);
  codemie.heal('assistants.get');
  assert.match(read(await frame.click('again')), /Answer in short sentences/);
  assert.match(read(await (await openFrame(t, { codemie })).show('skills', 'sk-digest')), /Read the notes first/);
});

test('each error of a list has words and a way on, and the page never stays waiting', async t => {
  for (const id of ['assistants', 'skills']) {
    for (const code of ['offline', 'permission', 'not_found', 'unavailable', 'slow', 'limit', 'busy', 'cancelled', 'bad', 'server']) {
      const { codemie, frame } = await start(t);
      codemie.fail(`${id}.list`, code, 'raw <b>words</b>');
      const html = await frame.show(id);
      assert.doesNotMatch(html, /class="card wait"|raw <b>/, code);
      assert.match(html, /class="blank"/, code);
      assert.match(html, /data-act="again"/, code);
      codemie.heal(`${id}.list`);
      assert.ok(cards(await frame.click('again')).length > 0, code);
    }
    const { codemie, frame } = await start(t);
    codemie.fail(`${id}.list`, 'expired');
    assert.match(await frame.show(id), /sign-in has ended/);
  }
});

test('a server without favorites, a member, a project admin and an admin', async t => {
  const none = await start(t, { features: { favorites: false } });
  const html = await none.frame.show('assistants');
  assert.doesNotMatch(html, /favorites/i);
  const { frame, codemie } = await start(t, { role: 'member' });
  const own = await frame.show('assistants');
  assert.match(own, /data-act="pick-project"/);
  await frame.click('pick-project', { page: 'assistants' });
  assert.doesNotMatch(frame.menu(), /Orchard/);
  await frame.click('project', { page: 'assistants', name: 'lantern' });
  assert.equal(frame.menu(), '');
  assert.deepEqual(codemie.asked('assistants.list').at(-1), { scope: 'project', project: 'lantern', page: 0 });
  assert.match(read(frame.html()), /Lantern/);
  assert.equal(codemie.asked('projects.search').length, 0, 'a member has their own projects only');
  for (const role of ['project_admin', 'admin']) {
    const other = await start(t, { role });
    assert.ok(cards(await other.frame.show('assistants')).length > 0, role);
  }
});

test('a request that ends after the page closed changes nothing, and the page asks again', async t => {
  const { codemie, frame } = await start(t);
  const list = codemie.hold('assistants.list');
  await frame.show('assistants');
  assert.match(frame.html(), /class="card wait"/);
  await frame.hide();
  list.release();
  await settle();
  assert.equal(S.assistants.list.items.length, 0);
  assert.equal(cards(await frame.show('assistants')).length, 2);
  const one = codemie.hold('assistants.get');
  await frame.show('assistants', 'as-ledger');
  await frame.show('assistants', 'as-tides');
  one.release();
  await settle();
  assert.match(read(frame.html()), /^.*Tide planner/);
  assert.doesNotMatch(read(frame.html()), /What as-ledger does/);
});

test('favorites: at once, and back with words when CodeMie refuses', async t => {
  const { codemie, frame } = await start(t);
  await frame.show('assistants');
  const html = await frame.click('fav', { page: 'assistants', id: 'as-tides' });
  assert.match(html, /Remove Tide planner from favorites/);
  assert.equal(codemie.data.assistants[1].favorite, true);
  codemie.fail('assistants.favorite', 'server');
  assert.match(await frame.click('fav', { page: 'assistants', id: 'as-tides' }), /Remove Tide planner from favorites/);
  assert.equal(frame.notices.length, 1);
  await frame.show('skills', 'sk-knots');
  assert.match(await frame.click('fav', { page: 'skills', id: 'sk-knots' }), /Remove knot-guide from favorites/);
});

test('skills: cards say what is installed; Install asks Connect', async t => {
  const { codemie, frame } = await start(t);
  const [first, second] = cards(await frame.show('skills'));
  assert.match(read(first), /Installed/);
  // As the skill's own page writes them: Connect asks where first.
  assert.match(read(first), /Install elsewhere…/);
  assert.match(read(second), /Install…$/);
  codemie.answer = false;
  await frame.click('install', { id: 'sk-knots' });
  assert.deepEqual(frame.notices, []);
  codemie.answer = true;
  const html = await frame.click('install', { id: 'sk-knots' });
  assert.deepEqual(codemie.asked('skills.install'), [{ id: 'sk-knots' }, { id: 'sk-knots' }]);
  assert.match(read(cards(html)[1]), /Install elsewhere…/);
  assert.equal(frame.notices.length, 1);
  await frame.show('assistants', 'as-ledger');
  await frame.click('install-assistant', { id: 'as-ledger' });
  assert.deepEqual(codemie.asked('skills.install').at(-1), { assistant: 'as-ledger' });
});

test('one dialog at a time: a second click on Install does nothing', async t => {
  const { codemie, frame } = await start(t);
  await frame.show('skills');
  const held = codemie.hold('skills.install');
  const [other, pressed] = cards(await frame.click('install', { id: 'sk-knots' }));
  assert.match(pressed, /disabled/);
  assert.match(read(pressed), /Getting the skill…$/);
  assert.match(read(other), /Install elsewhere…$/, 'only the one that was pressed');
  await frame.click('install', { id: 'sk-knots' });
  assert.equal(codemie.asked('skills.install').length, 1);
  held.release();
  await settle();
  assert.doesNotMatch(cards(frame.html())[1], /disabled/);
  assert.doesNotMatch(read(frame.html()), /Getting/);
});

test('on this Mac: the states, where each went, and what can be done', async t => {
  const { codemie, frame } = await start(t);
  codemie.data.installed = [
    installed('in-ok', { name: 'one' }), installed('in-edited', { name: 'two', agent: 'copilot', state: 'edited' }),
    installed('in-update', { name: 'three', agent: 'both', scope: 'project', folder: 'harbor-web', state: 'update' }),
    installed('in-missing', { name: 'four', state: 'missing', scope: 'project', folder: null, kind: 'assistant', id: 'as-ledger' }),
  ];
  await frame.show('skills');
  const html = await frame.click('tab', { page: 'skills', id: 'installed' });
  assert.deepEqual(codemie.asked('skills.installed').at(-1), { check: true });
  const words = read(html);
  for (const part of ['Up to date', 'Changed on this Mac', 'Update ready', 'Folder is gone', 'Claude Code · all projects', 'GitHub Copilot · all projects',
    'Claude Code and GitHub Copilot · harbor-web, a folder for each', 'Claude Code · one project']) assert.ok(words.includes(part), part);
  assert.match(html, /data-act="skill-update" data-key="in-update"/);
  assert.doesNotMatch(html, /data-act="skill-update" data-key="in-ok"/);
  await frame.click('skill-update', { key: 'in-update' });
  assert.equal(codemie.data.installed[2].state, 'ok');
  await frame.click('installed-menu', { key: 'in-ok' });
  await frame.click('skill-reveal', { key: 'in-ok' });
  assert.deepEqual(codemie.asked('skills.reveal'), [{ key: 'in-ok' }]);
  await frame.click('installed-menu', { key: 'in-missing' });
  assert.match(frame.menu(), /Install again…/);
  assert.doesNotMatch(frame.menu(), /skill-reveal|skill-update/, 'there is no folder to show or update');
  const left = await frame.click('skill-remove', { key: 'in-missing' });
  assert.doesNotMatch(read(left), /four/);
  codemie.data.installed = [];
  await frame.show('assistants');
  assert.match(read(await frame.show('skills')), /Nothing installed yet/);
});

test('on this Mac: a skill for both agents has two folders; one that Connect can’t look at isn’t called gone', async t => {
  const { codemie, frame } = await start(t);
  codemie.data.installed = [installed('in-both', { name: 'one', agent: 'both' }), installed('in-gone', { name: 'two', agent: 'both', state: 'missing' }), installed('in-closed', { name: 'three', state: 'unreadable' })];
  await frame.show('skills');
  const [, both, gone, closed] = read(await frame.click('tab', { page: 'skills', id: 'installed' })).split(/(?:one|two|three) (?=Claude Code)/);
  assert.match(both, /^Claude Code and GitHub Copilot · all projects, a folder for each · .*Up to date/);
  assert.match(gone, /Folders are gone/);
  assert.match(closed, /^Claude Code · all projects · .*Connect isn’t allowed to look into its folder\..*Can’t be checked/);
  assert.doesNotMatch(closed, /gone/);
  await frame.click('installed-menu', { key: 'in-both' });
  assert.match(read(frame.menu()), /Show in Finder One of its two folders/);
  await frame.click('installed-menu', { key: 'in-closed' });
  assert.match(read(frame.menu()), /^Show in Finder Remove…$/);
  codemie.fail('skills.reveal', 'permission', 'Connect may not look into this folder. Allow it in System Settings');
  await frame.click('skill-reveal', { key: 'in-closed' });
  assert.equal(frame.notices.at(-1), 'Connect may not look into this folder. Allow it in System Settings.');
});

test('a skill Connect refuses: its own words say why', async t => {
  const { codemie, frame } = await start(t);
  await frame.show('skills', 'sk-digest');
  for (const [code, words] of [['bad', 'This skill brings a file that agents load by themselves: AGENTS.md'], ['server', 'Connect can’t write into the folder of the skills. Nothing was changed.'],
    ['limit', 'This skill has more than 100 files'], ['permission', 'This skill came from another CodeMie server. Sign in there to update it']]) {
    codemie.fail('skills.install', code, words);
    await frame.click('install', { id: 'sk-digest' });
    assert.equal(frame.notices.at(-1), `${words.replace(/\.$/, '')}.`, code);
  }
  codemie.fail('skills.install', 'offline', 'whatever the network said');
  await frame.click('install', { id: 'sk-digest' });
  assert.match(frame.notices.at(-1), /^Can’t reach .*Check your network/, 'where the plugin knows better what to do');
  codemie.fail('skills.install', 'bad', ' ');
  await frame.click('install', { id: 'sk-digest' });
  assert.match(frame.notices.at(-1), /^Connect didn’t take this request/, 'no words came');
  const page = async code => { codemie.fail('assistants.get', code, 'a word of its own'); await frame.show('skills'); return read(await frame.show('assistants', 'as-ledger')).includes('a word of its own'); };
  assert.deepEqual([await page('permission'), await page('offline')], [true, false], 'on a page too');
});

test('on this Mac works offline and signed out', async t => {
  const { codemie, frame } = await start(t);
  codemie.fail('skills.list', 'offline');
  const offline = await frame.show('skills');
  assert.match(offline, /data-act="on-this-mac"/);
  assert.match(read(await frame.click('on-this-mac')), /meeting-digest/);
  const out = await start(t, { state: 'expired' });
  await out.frame.show('assistants');
  await out.frame.click('on-this-mac');
  assert.equal(out.frame.went.at(-1), 'skills');
  const html = out.frame.html();
  assert.match(read(html), /meeting-digest/);
  assert.match(html, /data-act="sign-in"/);
  assert.deepEqual(out.codemie.asked('skills.installed').at(-1), {}, 'nothing to check with');
});

test('on this Mac, with nobody signed in', async t => {
  const { frame } = await start(t, { state: 'out' });
  assert.match(await frame.show('skills'), /Sign in to use CodeMie here[\s\S]*data-act="on-this-mac"/);
  const html = await frame.click('on-this-mac');
  assert.match(read(html), /meeting-digest/);
  assert.match(html, /data-act="sign-in"/);
  await frame.click('tab', { page: 'skills', id: 'project' });
  assert.match(frame.html(), /Sign in to use CodeMie here/);
  await frame.click('tab', { page: 'skills', id: 'installed' });
  assert.match(read(frame.html()), /meeting-digest/, 'both ways');
  await frame.show('assistants');
  await frame.click('on-this-mac');
  await settle();
  assert.match(read(frame.html()), /meeting-digest/);
});

test('on this Mac stays open when the user signs out', async t => {
  const { frame } = await start(t);
  await frame.show('skills');
  await frame.click('tab', { page: 'skills', id: 'installed' });
  await frame.section();
  await frame.click('sign-out');
  assert.match(read(await frame.show('skills')), /You are not signed in.*meeting-digest/);
});

test('on this Mac, asked for on the skills page itself', async t => {
  const { frame } = await start(t, { state: 'expired' });
  assert.match(await frame.show('skills'), /data-act="on-this-mac"/);
  assert.match(read(await frame.click('on-this-mac')), /meeting-digest/);
});

test('a search still waiting when the tab changes is not asked for there', async t => {
  const { codemie, frame } = await start(t);
  await frame.show('skills');
  const asked = codemie.asked('skills.list').length;
  await frame.type('find', 'knot', { page: 'skills' });
  await frame.click('tab', { page: 'skills', id: 'installed' });
  await new Promise(r => setTimeout(r, 400));
  assert.equal(codemie.asked('skills.list').length, asked);
});

test('a file by any name can be opened', async t => {
  const { codemie, frame } = await start(t);
  codemie.fail('skills.file', 'slow');
  codemie.data.skills[0].files.push({ path: '__proto__', size: 3, script: false });
  await frame.show('skills', 'sk-digest');
  assert.match(read(await frame.click('file-text', { path: '__proto__' })), /too long/);
});

test('skill details: its files, read one at a time', async t => {
  const { codemie, frame } = await start(t);
  let html = await frame.show('skills', 'sk-digest');
  const words = read(html);
  for (const part of ['meeting-digest', 'by Oskar Lind', 'SKILL.md', 'scripts/collect.sh Script', 'Read the notes first.', 'Tracker, tide-server', 'Ledger reader', 'Claude Code · all projects']) {
    assert.ok(words.includes(part), part);
  }
  html = await frame.click('file-text', { path: 'scripts/collect.sh' });
  assert.match(html, /echo collected/);
  codemie.data.skills[0].texts['template.md'] = null;
  assert.match(read(await frame.click('file-text', { path: 'template.md' })), /not text/);
  codemie.fail('skills.file', 'slow');
  assert.match(read(await frame.click('file-text', { path: 'scripts/collect.sh' })), /echo collected/, 'read once');
  await frame.show('skills', 'sk-lamps');
  html = await frame.click('file-text', { path: 'template.md' });
  assert.match(html, /too long/);
  assert.doesNotMatch(html, /data-act="copy-file"/, 'nothing to copy yet');
  await frame.click('file-text', { path: 'SKILL.md' });
  await frame.click('copy-file');
  assert.match(frame.copied[0], /# sk-lamps/);
  await frame.click('skill-chat', { id: 'sk-lamps' });
  assert.equal(frame.went.at(-1), 'chat/new');
  assert.match(read(await frame.click('toggle-panel')), /Skills lamp-check/, 'the skill is turned on in the new chat');
});

test('a very long file is drawn from its beginning only', async t => {
  const { codemie, frame } = await start(t);
  codemie.data.skills[0].texts['template.md'] = 'x'.repeat(900_000);
  await frame.show('skills', 'sk-digest');
  const html = await frame.click('file-text', { path: 'template.md' });
  assert.ok(html.length < 300_000);
  assert.match(read(html), /Only the beginning is shown/);
});

test('on this Mac: “Up to date” only after Connect has compared it with CodeMie', async t => {
  const { codemie, frame } = await start(t, { state: 'out' });
  codemie.data.installed = [installed('in-1', { name: 'one' })];
  await frame.show('skills');
  const out = read(await frame.click('tab', { page: 'skills', id: 'installed' }));
  assert.match(out, /Sign in to see which skills have an update/);
  assert.match(out, /all projects · installed [^·]* Installed$/);
  assert.doesNotMatch(out, /Up to date/);
  await frame.click('sign-in');
  await frame.show('assistants');
  await frame.show('skills');
  assert.match(read(frame.html()), /Up to date/);
});

test('on this Mac and on a detail page: what is being fetched for Connect’s dialog says so', async t => {
  const { codemie, frame } = await start(t);
  codemie.data.installed = [installed('in-new', { name: 'one', state: 'update' }), installed('in-own', { name: 'two', state: 'edited' }), installed('in-gone', { id: 'sk-digest', name: 'three', state: 'missing' })];
  const during = async (op, act) => {
    const held = codemie.hold(op);
    const html = read(await act());
    held.release();
    await settle();
    assert.doesNotMatch(read(frame.html()), /Getting/);
    return html;
  };
  await frame.show('skills');
  await frame.click('tab', { page: 'skills', id: 'installed' });
  assert.match(await during('skills.update', () => frame.click('skill-update', { key: 'in-new' })), /one Claude.*Getting the skill….*two Claude/);
  await frame.click('installed-menu', { key: 'in-own' });
  assert.match(await during('skills.update', () => frame.click('skill-update', { key: 'in-own' })), /two Claude.*Getting the skill….*three Claude/);
  await frame.click('installed-menu', { key: 'in-gone' });
  assert.match(await during('skills.install', () => frame.click('install', { id: 'sk-digest' })), /three Claude.*Getting the skill…/);
  await frame.click('installed-menu', { key: 'in-new' });
  assert.doesNotMatch(await during('skills.remove', () => frame.click('skill-remove', { key: 'in-new' })), /Getting/, 'nothing is fetched to remove one');
  await frame.show('assistants', 'as-ledger');
  assert.match(await during('skills.install', () => frame.click('install-assistant', { id: 'as-ledger' })), /Getting the assistant…/);
});

test('lists: no number of pages, and a project that isn’t asked for', async t => {
  const { codemie, frame } = await start(t);
  for (let i = 0; i < 40; i += 1) codemie.data.assistants.push(assistant(`as-${i}`, { name: `Helper ${i}` }));
  const { call } = codemie;
  codemie.call = async (op, args) => { const got = await call(op, args); return op === 'assistants.list' ? { ...got, pages: null, total: null } : got; };
  assert.match(read(await frame.show('assistants')), /Show more 24 of many/);
  assert.doesNotMatch(read(await frame.click('more')), /Show more/, 'a page that isn’t full is the last one');
  codemie.call = call;
  codemie.data.market.length = 0;
  await frame.click('pick-project', { page: 'assistants' });
  await frame.click('project', { name: 'harbor' });
  const market = read(await frame.click('tab', { page: 'assistants', id: 'marketplace' }));
  assert.match(market, /Nobody published one yet/);
  assert.doesNotMatch(market, /Clear filters/);
});
