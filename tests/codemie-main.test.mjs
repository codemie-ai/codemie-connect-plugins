// The CodeMie plugin's host half (Today's widget, the two notices, what the page asks it for), run
// in a realm with only the ECMAScript built-ins, as Connect's QuickJS host does; and its manifest.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { budget, fakeCodemie } from './helpers/fake-codemie.mjs';
import { settle } from './helpers/fake-frame.mjs';
import { budgetPanel } from '../plugins/codemie/ui/budgets.js';
import { fig, say } from '../plugins/codemie/ui/figures.js';
import { S } from '../plugins/codemie/ui/kit.js';

const PLUGIN = fileURLToPath(new URL('../plugins/codemie/', import.meta.url));
const manifest = JSON.parse(readFileSync(`${PLUGIN}plugin.json`, 'utf8'));

async function load(t, { codemie = fakeCodemie(t), settings = {}, store = new Map(), root = '/Users/mira/Connect/plugins/codemie/store', sources = {}, now = () => Date.UTC(2026, 11, 21, 9) } = {}) {
  const values = { ...Object.fromEntries(manifest.settings.map(s => [s.key, s.default])), ...settings };
  const half = { codemie, store, commands: {}, timers: [], notices: [], widgets: {}, changed: [], reads: [], settings: values };
  const ctx = {
    id: 'codemie', host: { name: 'CodeMie Connect', version: '3.2.0', engine: '0.10.7' },
    codemie: { call: codemie.host },
    command: (name, fn) => { half.commands[name] = fn; },
    every: (seconds, fn) => { assert.ok(seconds >= 10, 'Connect’s shortest timer'); half.timers.push(fn); },
    settings: { get: key => values[key] ?? null, set: (key, value) => { assert.ok(Object.hasOwn(values, key)); values[key] = value; } },
    store: {
      read: name => store.get(name) ?? null, write: (name, text) => { store.set(name, text); return null; },
      remove: name => { store.delete(name); return null; },
      update: (name, f) => { const next = f(store.get(name) ?? null); if (next != null) store.set(name, next); return next; },
      path: name => (root.includes('\\') ? `${root}\\${name}` : `${root}/${name}`),
    },
    notify: (title, body) => { assert.ok(title.length <= 120 && body.length <= 400); half.notices.push([title, body]); },
    widgets: { provide: (id, fn) => { half.widgets[id] = fn; }, changed: id => half.changed.push(id) },
    echo: { read: (what, id, opts) => { half.reads.push([what, id, opts]); const s = sources[id]; if (!s) throw Object.assign(new Error('not_found: no call by that name'), { code: 'not_found' }); return s; } },
    log: () => {},
  };
  const source = readFileSync(`${PLUGIN}main.js`, 'utf8').replace(/^export function apply\(/m, 'function apply(');
  vm.runInContext(`Date.now = now;${source}\n;apply`, vm.createContext({ now }))(ctx);
  half.tick = async () => { for (const fn of half.timers) await fn(); await settle(); };
  half.widget = (more = {}) => half.widgets[manifest.widgets[0].id]({ size: 'M', height: 1, fits: { items: 5 }, params: {}, ...more });
  return half;
}
/** The widget once its first read is in. */
async function drawn(half, more) { half.widget(more); await settle(); return half.widget(more); }

test('the manifest asks for exactly what the plugin uses', () => {
  assert.deepEqual(manifest.uses, { codemie: { chat: true, files: true, skills: true, analytics: true }, echo: { read: ['calls'] } });
  assert.deepEqual(manifest.connect, { min: '3.2.0', features: [] });
  assert.equal(manifest.version, '1.0.0');
  assert.deepEqual(manifest.settings.map(s => [s.key, s.type, s.default]), [['assistant', 'string', ''], ['steps', 'string', 'summary'], ['notify', 'bool', true], ['budget', 'bool', true]]);
  assert.equal(manifest.widgets.length, 1);
});

test('the settings make sense as Connect’s own fields too, while the plugin is off', () => {
  const [assistant, steps] = manifest.settings;
  for (const word of ['hidden', 'summary', 'full']) assert.match(steps.help, new RegExp(`\\b${word}\\b`), 'the words it takes');
  assert.match(assistant.help, /while its card is shown here/);
  assert.doesNotMatch(assistant.help, /plugin is on/, 'on Windows it can be on without a card');
  for (const { key, help } of manifest.settings) assert.ok(help.length <= 120, `${key}: ${help.length} characters`);
});

test('the texts of the store name what the plugin is for, and fit', () => {
  for (const text of [manifest.summary, manifest.agent.summary, readFileSync(`${PLUGIN}README.md`, 'utf8').split('\n\n')[1], readFileSync(`${PLUGIN}agent/CLAUDE.md`, 'utf8')]) for (const word of [/\bchat/i, /assistants/, /skills/, /analytics/i, /budget/]) assert.match(text, word);
  for (const text of [manifest.summary, manifest.agent.summary]) assert.ok(text.length <= 240, `${text.length} characters`);
});

test('the page reads and sets the settings, and nothing else', async t => {
  const { commands, settings } = await load(t);
  assert.deepEqual({ ...await commands.settings({}) }, { assistant: '', steps: 'summary', notify: true, budget: true });
  await commands.set({ key: 'steps', value: 'full' });
  assert.equal(settings.steps, 'full');
  assert.throws(() => commands.set({ key: 'steps', value: 'everything' }));
  assert.throws(() => commands.set({ key: 'token', value: 'x' }));
  settings.steps = 'nonsense';
  assert.equal((await commands.settings({})).steps, 'summary', 'an unknown level is the usual one');
});

test('a meeting’s notes, by its folder', async t => {
  const { commands, reads } = await load(t, { sources: { 'call:2026-12-20 Tides': { id: 'call:2026-12-20 Tides', title: 'Tides', text: '# Tides\n\nLow at two.' } } });
  assert.deepEqual({ ...await commands.notes({ folder: '2026-12-20 Tides' }) }, { title: 'Tides', text: '# Tides\n\nLow at two.' });
  assert.deepEqual(reads.map(r => JSON.stringify(r)), [JSON.stringify(['source', 'call:2026-12-20 Tides', { transcript: false, chat: false }])], 'the notes and no more');
  assert.throws(() => commands.notes({ folder: 'gone' }), { code: 'not_found' });
});

test('an answer is told only when its chat is not on screen, and once', async t => {
  const codemie = fakeCodemie(t);
  const half = await load(t, { codemie, settings: { budget: false } });
  const ask = chat => codemie.call('chat.send', { chat, assistant: 'as-ledger', text: 'And now?' });
  const a = await ask('ch-1');
  const b = await ask('ch-2');
  await half.commands.showing({ chat: 'ch-1' });
  await half.tick();
  assert.deepEqual(half.notices, [], 'still working');
  codemie.end(a.stream);
  codemie.end(b.stream);
  await half.tick();
  await half.tick();
  assert.deepEqual(half.notices, [['CodeMie', '“Low tide on Friday” has its answer.']]);
  await half.commands.showing({ chat: null });
  await half.tick();
  assert.equal(half.notices.length, 1, 'the chat on screen was seen');
});

test('an answer seen just before the chat was left is not told', async t => {
  const codemie = fakeCodemie(t);
  const half = await load(t, { codemie, settings: { budget: false } });
  const { stream } = await codemie.call('chat.send', { chat: 'ch-1', assistant: 'as-ledger', text: 'And now?' });
  await half.commands.showing({ chat: 'ch-1' });
  codemie.end(stream);
  await half.commands.showing({ chat: null });
  await half.tick();
  assert.deepEqual(half.notices, []);
});

test('an answer that waits for the user, one that failed, and a stopped one', async t => {
  const codemie = fakeCodemie(t);
  const half = await load(t, { codemie, settings: { budget: false } });
  const a = await codemie.call('chat.send', { chat: 'ch-1', assistant: 'as-ledger', text: 'Change it' });
  codemie.end(a.stream, 'waiting');
  await half.tick();
  assert.deepEqual(half.notices.at(-1), ['CodeMie', '“Autumn figures” waits for your OK.']);
  codemie.end(a.stream, 'error', { code: 'server', message: 'x' });
  await half.tick();
  assert.deepEqual(half.notices.at(-1), ['CodeMie', '“Autumn figures” stopped with an error.']);
  const b = await codemie.call('chat.send', { chat: 'ch-2', assistant: 'as-tides', text: 'Stop' });
  codemie.end(b.stream, 'stopped');
  await half.tick();
  assert.equal(half.notices.length, 2, 'the user stopped it');
});

test('notices that are switched on tell what ends from then on, nothing older', async t => {
  // Connect's own switch only asks for the settings again; `set` is the plugin's.
  for (const on of [half => { half.settings.notify = true; return half.commands.settings({}); }, half => half.commands.set({ key: 'notify', value: true })]) {
    const codemie = fakeCodemie(t);
    const half = await load(t, { codemie, settings: { budget: false, notify: false } });
    const ask = chat => codemie.call('chat.send', { chat, assistant: 'as-ledger', text: 'x' });
    codemie.end((await ask('ch-1')).stream);
    const { stream } = await ask('ch-2');
    await half.tick();
    await on(half);
    await settle();
    codemie.end(stream);
    await half.tick();
    await half.tick();
    assert.deepEqual(half.notices, [['CodeMie', '“Low tide on Friday” has its answer.']]);
    assert.equal(half.settings.notify, true);
  }
});
test('notices that are switched on while CodeMie can’t be reached don’t tell the old answers later', async t => {
  const codemie = fakeCodemie(t);
  const half = await load(t, { codemie, settings: { budget: false, notify: false } });
  codemie.end((await codemie.call('chat.send', { chat: 'ch-1', assistant: 'as-ledger', text: 'x' })).stream);
  codemie.fail('chat.running', 'offline');
  await half.commands.set({ key: 'notify', value: true });
  await half.tick();
  codemie.heal('chat.running');
  await half.tick();
  assert.deepEqual(half.notices, []);
  codemie.end((await codemie.call('chat.send', { chat: 'ch-2', assistant: 'as-ledger', text: 'x' })).stream);
  await half.tick();
  assert.equal(half.notices.length, 1);
});

test('the running answer says its chat’s name; the list is asked only when it has none', async t => {
  const codemie = fakeCodemie(t);
  codemie.fail('chat.list', 'offline');
  const half = await load(t, { codemie, settings: { budget: false } });
  codemie.end((await codemie.call('chat.send', { chat: 'ch-1', assistant: 'as-ledger', text: 'x' })).stream);
  await half.tick();
  assert.deepEqual(half.notices, [['CodeMie', '“Autumn figures” has its answer.']]);
  assert.equal(codemie.asked('chat.list').length, 0);
});

test('a name can’t turn around what is said of it, in a notice or on Today; an emoji and a long name are fine', async t => {
  const codemie = fakeCodemie(t);
  const [autumn, tide] = codemie.data.chats;
  autumn.name = `Autumn \u202e${'\u2066'.repeat(200)}`;
  tide.name = '👩‍💻 Low tide';
  autumn.assistant.name = 'Ledger \u202ereader';
  codemie.data.account.projects = [{ name: 'harbor', title: 'Harbor \u202e' }];
  codemie.data.reports.budgets.data.rows = [budget('harbor', 90, 100), budget('mira.holt', 10, 100)];
  const half = await load(t, { codemie });
  for (const c of [autumn, tide]) codemie.end((await codemie.call('chat.send', { chat: c.id, assistant: 'as-ledger', text: 'x' })).stream);
  await half.tick();
  const said = half.notices.map(([, text]) => text);
  assert.equal(said.length, 3);
  assert.match(said[0], /^“Autumn \\u\{202e\}\\u\{2066\}.*…” has its answer\.$/);
  assert.equal(said[1], '“👩‍💻 Low tide” has its answer.');
  assert.match(said[2], /^Harbor \\u\{202e\} has used 90% of its budget\./);
  const today = JSON.stringify(await drawn(half));
  for (const text of [...said, today]) assert.doesNotMatch(text, /[\u202a-\u202e\u2066-\u2069]/);
  half.commands.showing({ chat: 'ch-1' });
  await settle();
  assert.match(JSON.stringify(half.widget()), /Ledger \\\\u\{202e\}reader/);
});
test('names are made safe here as on the pages', () => {
  const source = name => readFileSync(`${PLUGIN}${name}`, 'utf8');
  const [host, pages] = [source('main.js'), source('ui/parts.js')];
  for (const line of [/^const RUNS = .*$/m, /^const TURNS = .*$/m, /^const coded = .*$/m]) assert.equal(line.exec(host)[0], line.exec(pages)[0]);
  assert.equal(/^const named = name => String\(name(.*)$/m.exec(host)[1], /^export const prose = v => String\(v(.*)$/m.exec(pages)[1]);
});

test('chats by any id: no name of JavaScript’s own gets in', async t => {
  const codemie = fakeCodemie(t);
  for (const id of ['constructor', '__proto__']) codemie.data.chats.push({ ...codemie.data.chats[1], id, name: null });
  const half = await load(t, { codemie, settings: { budget: false } });
  const all = { fits: { items: 9 } };
  assert.deepEqual(Array.from((await drawn(half, all)).items.slice(-2), i => i.sub), ['Tide planner · 19 Dec', 'Tide planner · 19 Dec']);
  codemie.end((await codemie.call('chat.send', { chat: '__proto__', assistant: 'as-tides', text: 'x' })).stream, 'waiting');
  codemie.end((await codemie.call('chat.send', { chat: 'constructor', assistant: 'as-tides', text: 'x' })).stream);
  codemie.fail('chat.list', 'offline');
  await half.tick();
  assert.deepEqual(half.notices.map(n => n[1]), ['A chat waits for your OK.', 'A chat has its answer.']);
  assert.deepEqual(Array.from(half.widget(all).items.slice(0, 2), i => i.sub), ['Answer ready', 'Waits for your OK']);
});

test('a chat whose name can’t be read is told without one; with the setting off nothing is asked', async t => {
  const codemie = fakeCodemie(t);
  codemie.data.chats[0].name = null;
  const half = await load(t, { codemie, settings: { budget: false } });
  const { stream } = await codemie.call('chat.send', { chat: 'ch-1', assistant: 'as-ledger', text: 'x' });
  codemie.end(stream);
  codemie.fail('chat.list', 'offline');
  await half.tick();
  assert.deepEqual(half.notices, [['CodeMie', 'A chat has its answer.']]);
  const quiet = await load(t, { settings: { notify: false, budget: false } });
  await quiet.tick();
  assert.deepEqual(quiet.codemie.calls, []);
});

test('a budget passing 80% tells once per reset date', async t => {
  const codemie = fakeCodemie(t);
  const rows = codemie.data.reports.budgets.data.rows;
  const store = new Map();
  const half = await load(t, { codemie, store });
  await half.tick();
  assert.deepEqual(half.notices, []);
  rows[0] = budget('mira.holt', 121, 150);
  const again = await load(t, { codemie, store });
  await again.tick();
  assert.deepEqual(again.notices, [['CodeMie budget', 'You have used 81% of your budget. It starts again on 1 Jan 2027.']]);
  rows[0] = budget('mira.holt', 149, 150);
  const later = await load(t, { codemie, store });
  await later.tick();
  assert.deepEqual(later.notices, [], 'also after a restart');
  rows[0] = budget('mira.holt', 130, 150, { budget_reset_at: '2027-02-01T00:00:00Z' });
  const next = await load(t, { codemie, store });
  await next.tick();
  assert.equal(next.notices.length, 1, 'a new period tells again');
});

test('which budgets were told is kept for the one who is signed in, and for nobody after that', async t => {
  const rows = [budget('mira.holt', 121, 150)];
  const begin = async (store, change = () => {}) => {
    const codemie = fakeCodemie(t);
    codemie.data.reports.budgets.data.rows = rows;
    change(codemie.data.account);
    return { codemie, half: await load(t, { codemie, store }) };
  };
  const told = async () => { const store = new Map(); await (await begin(store)).half.tick(); assert.match([...store.values()].join(), /mira\.holt/); return store; };
  // Signed out while the pages are here: they say so.
  let store = await told();
  await (await begin(store, a => Object.assign(a, { state: 'out', name: null, username: null, origin: null }))).half.commands.account({});
  await settle();
  assert.deepEqual([...store], []);
  // Signed out before Connect started again: found when the budgets are looked at, or Today is drawn.
  for (const look of [half => half.tick(), half => drawn(half)]) {
    store = await told();
    await look((await begin(store, a => Object.assign(a, { state: 'out', name: null, username: null, origin: null }))).half);
    assert.deepEqual([...store], []);
  }
  // Somebody else, or the same name on another server.
  for (const other of [{ username: 'oskar.lind', name: 'Oskar Lind' }, { origin: 'https://tides.example.com' }]) {
    store = await told();
    const { half } = await begin(store, a => Object.assign(a, other));
    await half.commands.account({});
    await settle();
    assert.deepEqual([...store], [], JSON.stringify(other));
  }
  // Somebody the server gives no user name for may be anybody: nothing is kept for them, and nothing told.
  for (const name of ['Mira Holt', null]) {
    store = await told();
    const { half } = await begin(store, a => Object.assign(a, { username: null, name }));
    await half.commands.account({});
    await settle();
    assert.deepEqual([...store], [], String(name));
    rows.push(budget('harbor', 900, 1000));
    for (let i = 0; i < 3; i += 1) await half.tick();
    rows.pop();
    assert.deepEqual([[...store], half.notices], [[], []]);
  }
  // An ended session is still theirs, and so is an account that can't be read.
  store = await told();
  await (await begin(store, a => Object.assign(a, { state: 'expired' }))).half.tick();
  const { codemie, half } = await begin(store);
  codemie.fail('account.get', 'offline');
  await half.commands.account({});
  await settle();
  assert.equal(store.size, 1);
  codemie.heal('account.get');
  await half.tick();
  assert.deepEqual(half.notices, [], 'told once');
  // Without the notice there is nothing to keep.
  await (await load(t, { store, settings: { budget: false, notify: false } })).tick();
  assert.deepEqual([...store], []);
});

test('budgets: shared limits by their percent, unknown figures by silence, several in one notice', async t => {
  const codemie = fakeCodemie(t);
  codemie.data.reports.budgets.data.rows = [
    budget('mira.holt (cli)', 45, 50), budget('harbor', 5, 1000, { is_shared_limit: true, total: 88.2 }),
    budget('lantern', 990, 1000, { is_shared_limit: true, total: null }), budget('orchard', null, 100, { total: null, spend_unavailable: true }),
    budget('mira.holt (premium)', 9, 10, { total: null }),
  ];
  const half = await load(t, { codemie });
  await half.tick();
  assert.deepEqual(half.notices, [['CodeMie budgets', 'Past 80%: your CLI budget (90%), your premium budget (90%), Harbor (88%).']]);
  const off = await load(t, { codemie: fakeCodemie(t), settings: { budget: false, notify: false } });
  await off.tick();
  assert.deepEqual(off.codemie.calls, []);
});

test('a budget of which only a part is known: “at least”, in the notice and on Today; without any figure, silence', async t => {
  const part = { spend_unavailable: true, spend_partial: true, spend_missing_amount: null };
  const told = async rows => {
    const codemie = fakeCodemie(t);
    codemie.data.reports.budgets.data.rows = rows;
    const half = await load(t, { codemie });
    await half.tick();
    return [half.notices, (await drawn(half)).items.map(i => i.sub).find(sub => sub.includes('until'))];
  };
  assert.deepEqual(await told([budget('mira.holt', 130, 150, part)]), [
    [['CodeMie budget', 'You have used at least 86% of your budget. It starts again on 1 Jan 2027.']], 'At least $130.00 of $150.00 (86%) · until 1 Jan 2027',
  ], '86.67 is at least 86, not 87');
  assert.deepEqual((await told([budget('mira.holt', 130, 150, { ...part, total: null })]))[0].length, 1, 'its share is worked out when the server gives none');
  assert.deepEqual(await told([budget('mira.holt', 119.9, 150, part)]), [[], 'At least $119.90 of $150.00 (79%) · until 1 Jan 2027']);
  assert.deepEqual((await told([budget('mira.holt', 12, null, { ...part, total: null })]))[1], 'At least $12.00 used · until 1 Jan 2027');
  // “At least” nothing would say nothing.
  assert.deepEqual(await told([budget('mira.holt', 0, 150, part)]), [[], '$0.00 of $150.00 · 0% · until 1 Jan 2027']);
  assert.deepEqual((await told([budget('mira.holt', 0, null, { ...part, total: null })]))[1], '$0.00 used · until 1 Jan 2027');
  assert.deepEqual((await told([budget('harbor', 0, 1000, { ...part, total: 88, is_shared_limit: true })]))[0][0][1], 'Harbor has used 88% of its budget. It starts again on 1 Jan 2027.', 'what isn’t known is of the user’s own part');
  assert.deepEqual((await told([budget('mira.holt', 130, 150, { spend_partial: true })]))[0][0][1], 'You have used at least 86% of your budget. It starts again on 1 Jan 2027.');
  assert.deepEqual((await told([budget('mira.holt (cli)', 45, 50, part), budget('harbor', 5, 1000, { is_shared_limit: true, total: 88.2 })]))[0], [
    ['CodeMie budgets', 'Past 80%: your CLI budget (at least 90%), Harbor (88%).'],
  ]);
  assert.deepEqual(await told([budget('mira.holt', null, 150, { ...part, spend_partial: false, total: 0 })]), [[], 'until 1 Jan 2027'], 'no figure isn’t 0%');
});

test('how much of a budget is used: the notices, Today and the panel of Analytics say the same', async t => {
  const shared = (total, limit = 10, spent = 0) => budget('harbor', spent, limit, { is_shared_limit: true, total });
  const own = (spent, limit, total) => budget('mira.holt', spent, limit, { total });
  const rows = [
    own(3, 0, null), own(0, 0, null), own(null, 0, null), own(3, 0, 0), own(45, 50, 0), own(45, 50, null), own(45, 50, 91), own(null, 50, 0), own(null, 50, 90),
    own(45, null, 90), own(45, 'N/A', null), own(45, 'N/A', 90), own(45, 'N/A', 0), own(-4, 50, -8), own(20, 50, null), own(20, 50, 0), own(60, 50, null), own('45', 50, 90), own(0.04, 50, 0),
    shared(88.2), shared(null, 10, 9), shared(0, 10, 9), shared(0, 0, 9), shared(90, 0), shared(null, 0), shared(0, 10, null), shared(90, 10, null), shared(90, null), shared(90, 'N/A'), shared(100), shared(250),
  ];
  const seen = new Set();
  Object.assign(S, { account: { state: 'in', username: 'mira.holt', projects: [{ name: 'harbor', title: 'Harbor' }] }, analytics: { lists: new Map() } });
  for (const row of rows) {
    const codemie = fakeCodemie(t);
    codemie.data.reports.budgets.data.rows = [row];
    const half = await load(t, { codemie });
    await half.tick();
    const [notice = ''] = half.notices.map(n => n[1]);
    const line = (await drawn(half)).items.map(i => i.sub).find(sub => sub.includes('until')) ?? '';
    const panel = budgetPanel([row]);
    const said = JSON.stringify(row);
    const level = (/([\d.]+)%/.exec(panel.replace(/<[^>]*>/g, ' ')) ?? [])[1];
    const isOver = / an-over|over the limit|reached a limit/i.test(panel);
    seen.add(isOver ? 'over' : / an-near/.test(panel) ? 'near' : level ? 'some' : 'none');
    assert.equal(notice !== '', isOver || / an-near/.test(panel), said);
    if (notice.includes('%')) assert.equal(/(\d+)%/.exec(notice)[1], String(Math.round(Number(level))), said);
    if (notice && !notice.includes('%')) assert.match(notice, /^(You are|Harbor is) over the limit of (your|its) budget\. It starts again on 1 Jan 2027\.$/, said);
    if (row.project_name === 'mira.holt') assert.equal((/(\d+)%/.exec(line) ?? [])[1], level === undefined ? undefined : String(Math.round(Number(level))), said);
  }
  assert.deepEqual([...seen].sort(), ['near', 'none', 'over', 'some']);
});
test('a limit of $0 that was spent of: said in words, alone, beside others and on Today', async t => {
  const codemie = fakeCodemie(t);
  codemie.data.reports.budgets.data.rows = [budget('mira.holt', 3, 0, { total: null, spend_partial: true })];
  const half = await load(t, { codemie });
  await half.tick();
  assert.deepEqual(half.notices.map(n => n[1]), ['You are over the limit of your budget. It starts again on 1 Jan 2027.']);
  assert.equal((await drawn(half)).items.map(i => i.sub).find(sub => sub.includes('until')), 'At least $3.00 of $0.00 (over the limit) · until 1 Jan 2027');
  codemie.data.reports.budgets.data.rows = [budget('mira.holt (cli)', 45, 50), budget('harbor', 2, 0, { is_shared_limit: true, total: null })];
  await half.tick();
  assert.equal(half.notices.at(-1)[1], 'Past 80%: your CLI budget (90%), Harbor (over its limit).');
});
test('money on Today reads as on the pages', async t => {
  for (const n of [0, 0.004, 0.5, 12, 41.236, 999.999, 1234.5, 1_000_000]) {
    const codemie = fakeCodemie(t);
    codemie.data.reports.budgets.data.rows = [budget('mira.holt', n, null, { total: null, budget_reset_at: null })];
    assert.equal((await drawn(await load(t, { codemie }))).items[0].sub, `${say(fig(n, 'money')).replaceAll('\u00a0', ' ')} used`);
  }
});

test('a budget’s day that has passed is no news: it isn’t told; today’s is', async t => {
  for (const [at, says] of [['2026-12-20T00:00:00Z', false], ['2026-12-21T00:00:00Z', true]]) {
    const codemie = fakeCodemie(t);
    codemie.data.reports.budgets.data.rows = [budget('mira.holt', 130, 150, { budget_reset_at: at })];
    const half = await load(t, { codemie });
    await half.tick();
    assert.equal(half.notices[0][1], `You have used 87% of your budget.${says ? ' It starts again on 21 Dec.' : ''}`);
    assert.equal((await drawn(half)).items[0].sub, `$130.00 of $150.00 · 87%${says ? ' · until 21 Dec' : ''}`);
  }
});

test('nobody signed in, or no network: the timers stay quiet', async t => {
  for (const state of ['out', 'expired']) {
    const half = await load(t, { codemie: fakeCodemie(t, { state }) });
    await half.tick();
    assert.deepEqual(half.notices, []);
  }
  const codemie = fakeCodemie(t);
  for (const op of ['chat.running', 'analytics.get', 'chat.list', 'account.get']) codemie.fail(op, 'offline');
  const half = await load(t, { codemie });
  await half.tick();
  assert.deepEqual(half.notices, []);
});

test('Today: the budget and the last chats, those that wait first', async t => {
  const codemie = fakeCodemie(t);
  const half = await load(t, { codemie });
  const first = half.widget();
  assert.deepEqual([...first.items], [], 'it answers at once');
  assert.match(first.empty, /Getting/);
  await settle();
  assert.deepEqual(half.changed, [manifest.widgets[0].id], 'and says when the rest is in');
  const { items } = half.widget();
  assert.deepEqual(Array.from(items, i => ({ ...i })), [
    { title: 'Your budget', sub: '$41.20 of $150.00 · 27% · until 1 Jan 2027' },
    { title: 'Autumn figures', sub: 'Ledger reader · 20 Dec' },
    { title: 'Low tide on Friday', sub: 'Tide planner · 19 Dec' },
  ]);
  const { stream } = await codemie.call('chat.send', { chat: 'ch-2', assistant: 'as-tides', text: 'x' });
  codemie.end(stream, 'waiting');
  await half.tick();
  const now = Array.from(half.widget().items, i => i.title);
  assert.deepEqual(now, ['Low tide on Friday', 'Your budget', 'Autumn figures']);
  assert.equal(half.widget().items[0].sub, 'Waits for your OK');
  assert.equal(half.widget({ size: 'S', fits: { items: 2 } }).items.length, 2, 'no more than fit');
  const asked = codemie.asked('chat.list').length;
  half.widget();
  assert.equal(codemie.asked('chat.list').length, asked, 'a fresh answer is kept');
});

test('Today: signed out, ended, offline, and no budget', async t => {
  const out = await drawn(await load(t, { codemie: fakeCodemie(t, { state: 'out' }) }));
  assert.equal(out.items.length, 0);
  assert.match(out.empty, /Sign in on CodeMie’s Chat page/);
  const ended = await drawn(await load(t, { codemie: fakeCodemie(t, { state: 'expired' }) }));
  assert.match(ended.empty, /sign-in has ended/);
  const codemie = fakeCodemie(t);
  for (const op of ['analytics.get', 'chat.list', 'account.get']) codemie.fail(op, 'offline');
  assert.match((await drawn(await load(t, { codemie }))).empty, /Can’t reach CodeMie/);
  // Without a network Connect still says who was signed in last.
  const known = fakeCodemie(t);
  for (const op of ['analytics.get', 'chat.list']) known.fail(op, 'offline');
  const cut = await drawn(await load(t, { codemie: known }));
  assert.deepEqual([cut.items.length, cut.empty], [0, 'Can’t reach CodeMie. Check your network or VPN.']);
  const plain = fakeCodemie(t);
  plain.fail('analytics.get', 'unavailable');
  plain.data.chats[0].name = null;
  plain.data.chats[0].assistant = null;
  plain.data.chats[1].updated = null;
  assert.deepEqual(Array.from((await drawn(await load(t, { codemie: plain }))).items, i => ({ ...i })), [
    { title: 'Untitled chat', sub: '20 Dec' }, { title: 'Low tide on Friday', sub: 'Tide planner' },
  ]);
});

test('Today on Windows says where the pages open', async t => {
  const root = 'C:\\Users\\mira\\Connect\\plugins\\codemie\\store';
  const signedIn = await drawn(await load(t, { root }));
  assert.match(signedIn.items.at(-1).title, /open on a Mac/);
  assert.equal((await drawn(await load(t, { root }), { size: 'S', fits: { items: 2 } })).items.at(-1).title, signedIn.items.at(-1).title, 'also when little fits');
  const out = await drawn(await load(t, { root, codemie: fakeCodemie(t, { state: 'out' }) }));
  assert.match(out.empty, /open on a Mac/);
  const mac = await drawn(await load(t));
  assert.doesNotMatch(JSON.stringify(mac), /Mac/);
});

test('after signing in or out the widget is read again', async t => {
  const codemie = fakeCodemie(t);
  const half = await load(t, { codemie });
  await drawn(half);
  codemie.data.account = { ...codemie.data.account, state: 'out', name: null, username: null };
  await half.commands.account({});
  await settle();
  assert.match(half.widget().empty, /Sign in/);
  assert.doesNotMatch(JSON.stringify(half.widget()), /Autumn/, 'nothing of the old account stays');
});

test('after a sign-in nothing of the former account is on Today, not even until the new chats are read', async t => {
  const codemie = fakeCodemie(t);
  const half = await load(t, { codemie });
  assert.match(JSON.stringify(await drawn(half)), /Autumn/);
  const held = codemie.hold('chat.list');
  await half.commands.account({});
  await settle();
  assert.deepEqual(JSON.parse(JSON.stringify(half.widget())), { items: [], empty: 'Getting your chats…' });
  held.release();
  await settle();
  assert.match(JSON.stringify(half.widget()), /Autumn/);
});

test('Today: a session that ends between two calls is told as that', async t => {
  const codemie = fakeCodemie(t);
  const host = (op, args) => { if (op === 'chat.list') codemie.data.account.state = 'expired'; return codemie.host(op, args); };
  const half = await load(t, { codemie: { ...codemie, host } });
  assert.match((await drawn(half)).empty, /sign-in has ended/);
});

test('Today asked twice reads once', async t => {
  const codemie = fakeCodemie(t);
  const half = await load(t, { codemie });
  half.widget();
  half.widget({ size: 'S' });
  await settle();
  assert.equal(codemie.asked('chat.list').length, 1);
  assert.equal(half.changed.length, 1);
});

test('Today: a read that took over a minute is not started again at once', async t => {
  const codemie = fakeCodemie(t);
  let at = 1_000_000;
  const half = await load(t, { codemie, now: () => at });
  const held = codemie.hold('chat.list');
  half.widget();
  await settle();
  at += 90_000;
  held.release();
  await settle();
  half.widget();
  await settle();
  assert.equal(codemie.asked('chat.list').length, 1);
  at += 61_000;
  half.widget();
  await settle();
  assert.equal(codemie.asked('chat.list').length, 2, 'a minute later it is');
});
