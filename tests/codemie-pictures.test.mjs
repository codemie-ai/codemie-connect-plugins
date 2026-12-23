// The icons of assistants (ui/pictures.js): asked for when they are on screen, shrunk, and put on every
// square of their assistant without drawing the page.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fakeCodemie } from './helpers/fake-codemie.mjs';
import { openFrame, settle } from './helpers/fake-frame.mjs';
import { endAll, open, send } from './helpers/chat-page.mjs';

/** The assistants whose picture is on their squares. */
const shown = frame => frame.sheets.flatMap(s => s.cssRules).map(r => /data-icon="([^"]+)"/.exec(r)?.[1]).filter(Boolean);
const asked = fake => fake.asked('assistants.icon').map(a => a.assistant);
const squares = (frame, id, within = '.cmx') => frame.doc.querySelectorAll(`${within} .face`).filter(f => f.dataset.icon === id).length;
/** The page `route`, with an icon for each of `ids`; `give(frame, name)` makes the picture. */
async function begin(t, route, ids, give = (frame, id) => frame.pictures.make(id), before) {
  const fake = fakeCodemie(t);
  before?.(fake);
  const all = [...fake.data.assistants, ...fake.data.market];
  for (const id of ids) all.find(a => a.id === id).icon = true;
  const frame = await openFrame(t, { codemie: fake });
  for (const id of ids) fake.data.icons[id] = give(frame, id);
  if (route) await frame.show(...route);
  return { fake, frame };
}
const many = n => fake => { fake.data.assistants = Array.from({ length: n }, (_, i) => ({ ...fake.data.assistants[0], id: `as-${i}`, name: `Buoy ${i}` })); fake.data.chats = []; };

test('a square shows its letters until the picture is there; no page is drawn for that, and each is asked for once', async t => {
  const { fake, frame } = await begin(t, null, ['as-ledger']);
  const held = fake.hold('assistants.icon');
  await frame.show('chat', 'ch-1');
  assert.ok(squares(frame, 'as-ledger') > 2, 'the list, the head and the answer');
  assert.deepEqual([asked(fake), shown(frame)], [['as-ledger'], []]);
  const [html, draws, paints] = [frame.main.innerHTML, frame.draws, frame.paints];
  held.release();
  await settle();
  assert.deepEqual(shown(frame), ['as-ledger']);
  assert.ok(frame.main.innerHTML === html, 'the page is as it was');
  assert.deepEqual([frame.draws, frame.paints], [draws, paints]);
  await frame.show('assistants');
  await frame.show('assistants', 'as-ledger');
  await frame.show('chat', 'ch-1');
  assert.deepEqual([asked(fake), shown(frame)], [['as-ledger'], ['as-ledger']]);
});

test('what isn’t said to have an icon isn’t asked for; a “yes” from anywhere wins over the list of chats', async t => {
  const { fake, frame } = await begin(t, null, ['as-ledger'], undefined, f => { for (const c of f.data.chats) c.assistant.icon = false; });
  // What an assistant can do is read with a new chat: that waits here.
  const held = fake.hold('assistants.get');
  await frame.show('chat', 'new');
  assert.ok(squares(frame, 'as-ledger') > 0);
  assert.deepEqual(asked(fake), [], 'the list says no');
  held.release();
  await frame.show('assistants');
  assert.deepEqual(asked(fake), ['as-ledger'], 'its card says yes');
  await frame.show('chat', 'new');
  assert.deepEqual([asked(fake), shown(frame)], [['as-ledger'], ['as-ledger']]);
});

test('wherever an answer names an assistant, it may say “yes”: a list, a chat’s assistants, helpers, a skill’s assistants', async t => {
  const ways = {
    'a row of the chats': [f => { f.data.chats[1].assistant.icon = true; }, ['chat', 'new/as-ledger']],
    'an assistant of a chat': [f => { f.data.assistants[1].icon = true; for (const c of f.data.chats) c.assistant.icon = false; }, ['chat', 'ch-2']],
    'a helper': [f => { f.data.assistants[0].helpers[0].icon = true; }, ['assistants', 'as-ledger']],
    'an assistant of a skill': [f => { f.data.skills[0].assistants = [{ id: 'as-tides', name: 'Tide planner', icon: true }]; }, ['skills', 'sk-digest']],
  };
  for (const [name, [before, route]] of Object.entries(ways)) {
    const { fake, frame } = await begin(t, null, [], undefined, before);
    fake.data.icons['as-tides'] = frame.pictures.make('tides');
    await frame.show(...route);
    assert.deepEqual([asked(fake), shown(frame)], [['as-tides'], ['as-tides']], name);
  }
});

test('400 are kept: the oldest goes, and is asked for again when it is seen again', async t => {
  const ids = Array.from({ length: 401 }, (_, i) => `as-${i}`);
  const { fake, frame } = await begin(t, null, ids, undefined, many(401));
  for (const id of ids) await frame.show('assistants', id);
  assert.deepEqual([asked(fake).length, shown(frame).length, shown(frame)[0]], [401, 400, 'as-1']);
  await frame.show('assistants', 'as-0');
  assert.deepEqual([asked(fake).at(-1), shown(frame).length, shown(frame)[0]], ['as-0', 400, 'as-2']);
});

test('of more than 400 the oldest that is out of sight goes', async t => {
  const ids = Array.from({ length: 402 }, (_, i) => `as-${i}`);
  const { fake, frame } = await begin(t, null, ids, undefined, f => { many(402)(f); f.data.assistants[401].helpers = [{ id: 'as-0', name: 'Buoy 0', icon: true }]; f.data.assistants[400].helpers = []; });
  for (const id of ids.slice(0, 401)) await frame.show('assistants', id);
  await frame.show('assistants', 'as-0');
  assert.deepEqual([shown(frame).length, shown(frame).slice(0, 1), shown(frame).at(-1)], [400, ['as-2'], 'as-0']);
  // as-2 is the oldest by now, and stands on this page.
  fake.data.assistants[401].helpers = [{ id: 'as-2', name: 'Buoy 2', icon: true }];
  await frame.show('assistants', 'as-401');
  assert.deepEqual([shown(frame).length, shown(frame).slice(0, 2), shown(frame).at(-1)], [400, ['as-2', 'as-4'], 'as-401']);
});

test('only what is on screen is asked for, four at once; what went out of sight before its turn isn’t', async t => {
  const { fake, frame } = await begin(t, null, Array.from({ length: 12 }, (_, i) => `as-${i}`), undefined, many(12));
  const n = el => Number(el.dataset.icon?.slice(3));
  frame.pictures.sight(el => n(el) < 6);
  const held = Array.from({ length: 4 }, () => fake.hold('assistants.icon'));
  await frame.show('assistants');
  assert.deepEqual(asked(fake), ['as-0', 'as-1', 'as-2', 'as-3']);
  // The list is scrolled: 4 and 5 are gone, 8 and 9 came.
  frame.pictures.sight(el => [8, 9].includes(n(el)));
  await settle();
  assert.equal(asked(fake).length, 4);
  for (const h of held) h.release();
  await settle();
  assert.deepEqual(asked(fake).slice(4), ['as-8', 'as-9']);
  frame.pictures.sight(() => true);
  await settle();
  assert.equal(new Set(asked(fake)).size, 12);
  assert.equal(asked(fake).length, 12);
});

test('without a picture the letters stay: none, no picture at all, an SVG, one that is broken, huge, empty or shut', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-21T09:00:00Z') });
  const ways = {
    none: () => undefined, page: () => 'data:text/html;base64,PGI+', address: () => 'https://codemie.example.com/icon.png',
    hostile: () => 'data:image/png;base64,AAAA"),url("https://codemie.example.com/x', broken: f => f.pictures.make('broken', { isBroken: true }),
    huge: f => f.pictures.make('huge', { w: 60_000, h: 60_000 }), wide: f => f.pictures.make('wide', { w: 4097, h: 8 }), high: f => f.pictures.make('high', { w: 8, h: 4097 }), empty: f => f.pictures.make('empty', { ink: 0 }), shut: f => f.pictures.make('shut', { isShut: true }), svg: f => f.pictures.make('<svg/>', { type: 'image/svg+xml' }),
  };
  const ids = Object.keys(ways).map((_, i) => `as-${i}`);
  const { fake, frame } = await begin(t, null, ids, (f, id) => ways[Object.keys(ways)[id.slice(3)]](f), many(ids.length));
  await frame.show('assistants');
  assert.equal(asked(fake).length, ids.length);
  assert.deepEqual(shown(frame), []);
  assert.deepEqual(frame.pictures.drawn.map(d => d.name).sort(), ['empty', 'shut'], 'a huge one isn’t drawn');
  assert.equal(frame.pictures.loaded.length, 6, 'what isn’t a picture isn’t even loaded');
  await frame.show('chat', 'new');
  await frame.show('assistants');
  assert.equal(asked(fake).length, ids.length, 'not at once again');
  // It may have been the network: half an hour later they are asked for once more.
  for (const id of ids) fake.data.icons[id] = frame.pictures.make(id);
  t.mock.timers.tick(31 * 60_000);
  await frame.show('chat', 'new');
  await frame.show('assistants');
  assert.deepEqual([asked(fake).length, shown(frame).length], [2 * ids.length, ids.length]);
  // One that is there stays.
  t.mock.timers.tick(31 * 60_000);
  await frame.show('chat', 'new');
  await frame.show('assistants');
  assert.equal(asked(fake).length, 2 * ids.length);
});
test('an error says nothing: the letters stay, and no other page speaks of it', async t => {
  const { fake, frame } = await begin(t, null, ['as-ledger']);
  fake.fail('assistants.icon', 'cancelled');
  await frame.show('assistants');
  assert.deepEqual([asked(fake), shown(frame), frame.notices], [['as-ledger'], [], []]);
});

test('hidden, nothing is asked for; a “not on screen” isn’t taken for “no icon”, and isn’t asked over and over', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-21T09:00:00Z') });
  const { fake, frame } = await begin(t, null, ['as-ledger', 'as-tides']);
  const turn = async hidden => { frame.doc.hidden = hidden; frame.doc.fire('visibilitychange'); await settle(); };
  await turn(true);
  await frame.show('assistants');
  assert.deepEqual(asked(fake), []);
  // Connect sees it otherwise than the page: a sheet of its own is over it.
  fake.screen = false;
  await turn(false);
  assert.equal(asked(fake).length, 2);
  await frame.show('assistants', 'as-ledger');
  await frame.show('assistants');
  assert.deepEqual([asked(fake).length, shown(frame)], [2, []], 'not with each drawing');
  fake.screen = true;
  t.mock.timers.tick(1500);
  await frame.show('chat', 'new');
  assert.deepEqual(shown(frame).sort(), ['as-ledger', 'as-tides']);
  assert.equal(asked(fake).length, 4);
});

test('what came never stands in the page; what is kept is small and has a ground to be seen on', async t => {
  const { fake, frame } = await begin(t, ['assistants'], ['as-ledger', 'as-tides'], (f, id) => (id === 'as-ledger'
    ? f.pictures.make('sign', { w: 104, h: 104, light: 250 }) : f.pictures.make('photo', { type: 'image/jpeg', w: 400, h: 200, light: 40 })));
  const all = `${frame.doc.body.innerHTML}${frame.sheets.flatMap(s => s.cssRules).join('')}`;
  assert.equal(frame.pictures.loaded.length, 2);
  for (const data of Object.values(fake.data.icons)) assert.ok(!all.includes(data), 'what came is nowhere in the page');
  assert.deepEqual(frame.pictures.drawn, [
    { name: 'sign', x: 0, y: 0, w: 104, h: 104, side: 104, ground: '#2a2c31', under: 'destination-over' },
    { name: 'photo', x: -52, y: 0, w: 208, h: 104, side: 104, ground: '#fff', under: 'destination-over' },
  ]);
});

test('another account: the pictures go, and one that comes late isn’t shown', async t => {
  const { fake, frame } = await begin(t, ['assistants'], ['as-ledger']);
  assert.deepEqual(shown(frame), ['as-ledger']);
  fake.data.assistants[1].icon = true;
  fake.data.icons['as-tides'] = frame.pictures.make('tides');
  const held = fake.hold('assistants.icon');
  await frame.show('assistants', 'as-tides');
  assert.deepEqual(asked(fake), ['as-ledger', 'as-tides']);
  fake.person = { username: 'oskar.lind', name: 'Oskar Lind' };
  for (const a of fake.data.assistants) a.icon = false;
  await frame.section();
  await frame.click('sign-out');
  await frame.click('sign-in');
  held.release();
  await settle();
  await frame.show('assistants');
  assert.deepEqual([shown(frame), asked(fake).length], [[], 2]);
});

test('Connect draws by position: a square that is another assistant’s by now gets that one’s picture', async t => {
  const { fake, frame } = await begin(t, null, ['as-ledger', 'as-tides']);
  const held = fake.hold('assistants.icon');
  await frame.show('chat', 'new/as-ledger');
  const face = frame.doc.querySelector('.thread-head .face');
  await frame.show('chat', 'new/as-tides');
  assert.equal(face.isConnected && face.dataset.icon, 'as-tides', 'the same element');
  held.release();
  await settle();
  assert.deepEqual([asked(fake).sort(), shown(frame).sort()], [['as-ledger', 'as-tides'], ['as-ledger', 'as-tides']]);
});

test('every square of an assistant says whose it is: cards, details, helpers, a chat and its list, the pickers, a skill', async t => {
  const { fake, frame } = await open(t, 'ch-1');
  const at = (within, id = 'as-ledger') => assert.ok(squares(frame, id, within) > 0, `${within} has a square for ${id}`);
  for (const where of ['.thread-head', '.msg.bot', '.rail']) at(where);
  await frame.click('toggle-panel');
  at('.config');
  await frame.click('open-picker', { kind: 'begin' });
  at('.pop');
  await frame.key('Escape');
  await frame.write('@');
  at('.pop', 'as-tides');
  await frame.click('pick-assistant', { id: 'as-tides' });
  at('.overs', 'as-tides');
  await send(fake, frame, 'And now?');
  at('.msg.bot', 'as-tides');
  await endAll(fake);
  await frame.show('chat', 'new/as-ledger');
  at('.welcome');
  await frame.show('assistants');
  at('.card');
  await frame.show('assistants', 'as-ledger');
  at('.detail-head');
  at('.cmx', 'as-tides');
  fake.data.skills[0].assistants = [{ id: 'as-ledger', name: 'Ledger reader', icon: false }];
  await frame.show('skills', 'sk-digest');
  at('.cmx');
  // A person is no assistant.
  await frame.section();
  assert.equal(frame.doc.querySelectorAll('.face.round[data-icon]').length, 0);
});
