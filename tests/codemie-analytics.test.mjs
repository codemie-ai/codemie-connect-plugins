// The analytics pages over canned reports in the server's shapes (helpers/codemie-reports.mjs):
// what a figure may claim, who sees which filter, what is asked and when, and the way from a
// project down to one session.
import test from 'node:test';
import assert from 'node:assert/strict';
import { S } from '../plugins/codemie/ui/kit.js';
import { fakeCodemie } from './helpers/fake-codemie.mjs';
import { openFrame, settle } from './helpers/fake-frame.mjs';
import { ai, coder, kpis, metrics, overview, place, places, refuse, reports, session, session1, sessions, table } from './helpers/codemie-reports.mjs';

process.env.TZ = 'UTC';
const figures = () => import('../plugins/codemie/ui/figures.js');
const charts = () => import('../plugins/codemie/ui/charts.js');
const plain = text => words(text).trim();
const wait = ms => new Promise(r => setTimeout(r, ms));

/** The page's words: tags out, white space folded. */
const words = html => html.replace(/<[^>]*>/g, ' ').replace(/&#39;/g, '’').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&amp;/g, '&').replace(/\s+/g, ' ');
/** The words of one part of the page: the card, tiles or table with this id. */
const part = (frame, id) => {
  const el = frame.doc.querySelector(`[data-w=${id}]`);
  assert.ok(el, `no part “${id}” on screen`);
  return words(el.innerHTML);
};
const drawn = (frame, id) => !!frame.doc.querySelector(`[data-w=${id}]`);
const asked = (codemie, report) => codemie.asked('analytics.get').filter(a => a.report === report);
const last = (codemie, report) => asked(codemie, report).at(-1);

/** A frame on a page of Analytics; `more` changes the canned reports. */
async function analytics(t, { role = 'admin', route = 'insights', features, more = {} } = {}) {
  t.mock.timers.reset();
  t.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 11, 22, 14) });
  const codemie = fakeCodemie(t, { role, features });
  codemie.data.reports = { ...reports(), ...more };
  const frame = await openFrame(t, { codemie });
  let html = await frame.show('analytics', route);
  await settle();
  html = frame.html();
  assert.doesNotMatch(html, /in a shape/, 'every report could be drawn');
  return { frame, codemie, html, text: words(html) };
}

// ---------------------------------------------------------------- figures
test('a figure: null is a dash with words, a partial one says so, one format for each unit', async () => {
  const { fig, show, say, addUp, share } = await figures();
  assert.match(show(fig(null, 'money')), /–[\s\S]*No figure/);
  assert.equal(say(fig(null, 'money')), 'no figure');
  assert.doesNotMatch(show(fig(null, 'money')), /0/);
  for (const [value, kind, text] of [
    [1412.375, 'money', '$1 412.38'], [0, 'money', '$0.00'], [0.004, 'money', 'under $0.01'], [-3.1, 'money', '−$3.10'],
    [18_250_344, 'tokens', '18.3M'], [27.47, 'percent', '27.5%'], [90, 'percent', '90%'], [0.02, 'percent', 'under 0.1%'],
    [12_400, 'count', '12 400'], [5120, 'lines', '+5 120'], [-40, 'lines', '−40'], [0, 'lines', '0'],
  ]) assert.equal(plain(show(fig(value, kind))), text);
  for (const odd of [undefined, 'N/A', NaN, Infinity, {}, true]) assert.equal(say(fig(odd, 'money')), 'no figure');
  assert.equal(plain(show(fig(3, 'money', { partial: true }))), 'at least $3.00');
  assert.equal(say(fig(3, 'money', { partial: true })), 'at least $3.00');
  // A sum with a gap in it is a part of the whole; of gaps alone there is no sum.
  assert.equal(say(addUp([fig(1, 'money'), fig(null, 'money')])), 'at least $1.00');
  assert.equal(say(addUp([fig(null, 'money'), fig(null, 'money')])), 'no figure');
  assert.equal(share(fig(1, 'money'), fig(4, 'money')), '25%');
  for (const whole of [fig(null, 'money'), fig(0, 'money'), fig(4, 'money', { partial: true })]) assert.equal(share(fig(1, 'money'), whole), '');
});

test('a table is read by column id, and the server’s unit decides', async () => {
  const { readTable, say } = await figures();
  const rows = [{ b: 2, a: 'Harbor', extra: 1, b_spend_partial: true }, { b: 5, a: 'Lantern', b_spend_unavailable: true }, null, 'odd'];
  const read = columns => readTable([{ data: { columns, rows }, page: { has_more: false } }]);
  const money = read([{ id: 'zzz' }, { id: 'b', format: 'currency' }, { id: 'a' }]);
  assert.equal(money.rows.length, 2);
  assert.deepEqual(money.rows.map(r => say(money.cell(r, 'b'))), ['at least $2.00', 'no figure']);
  assert.equal(say(read([{ id: 'b', format: 'percentage' }]).cell(rows[0], 'b')), 'at least 2%');
  assert.equal(say(read([{ id: 'b' }]).cell(rows[0], 'b')), 'at least 2', 'a column named like money without its unit is a number');
  assert.equal(say(money.cell(money.rows[0], 'gone')), 'no figure');
  for (const odd of [undefined, null, {}, { data: null }, { data: { rows: 'x', columns: 3 } }]) assert.deepEqual(readTable([odd]).rows, []);
  // No total is made up from a cut list.
  const cut = readTable([{ data: { columns: [{ id: 'n' }], rows: [{ n: 1 }] }, page: { has_more: true, total_count: 900 } }]);
  assert.equal(say(cut.total('n')), 'no figure');
  assert.equal(say(readTable([{ data: { columns: [{ id: 'n' }], rows: [{ n: 1 }, { n: 2 }] }, page: { has_more: false } }]).total('n')), '3');
});

// ---------------------------------------------------------------- Insights
test('Insights: a dash for money nobody knows, “at least” for a part, no share of a part', async t => {
  const { frame, html } = await analytics(t);
  const summary = part(frame, 'summary');
  assert.match(summary, /Total money spent at least \$1 412\.38/);
  assert.match(summary, /CLI cost – No figure/);
  assert.match(summary, /Platform cost \$112\.30/);
  assert.doesNotMatch(summary, /\$112\.30 [\d.]+% of/, 'the whole isn’t known');
  assert.match(summary, /Total tokens 18\.3M 50% read from cache/);
  assert.match(summary, /MCP calls 1 234/, 'the total of the report, not of its rows');
  assert.match(summary, /Skills used 5/);
  assert.doesNotMatch(html, /null|undefined|NaN|\[object/);
});

test('Insights: a budget’s kind comes from its row’s name, and a shared one is told as everyone’s', async t => {
  const { frame } = await analytics(t);
  const text = part(frame, 'budgets');
  assert.match(text, /Your budget \$41\.20 of \$150\.00 27\.5% used, starts again on 1 Jan/);
  assert.match(text, /Your CLI budget \$45\.00 of \$50\.00 90% used/);
  assert.match(text, /Your premium budget – No figure[^$]*of \$20\.00/);
  assert.match(text, /Harbor CLI/);
  assert.match(text, /64\.2% of \$1 000\.00, used by everyone in the project Starts again on 1 Jan/);
  assert.match(text, /You spent \$30\.00/);
  assert.equal(frame.doc.querySelectorAll('[data-w=budgets] [role=meter]').length, 3, 'no meter without a percentage');
  assert.equal(frame.doc.querySelector('[data-w=budgets] .warn [role=meter]').getAttribute('aria-valuenow'), '90');
});

test('money over time is the last 7 days whatever the period, and a gap is not zero', async t => {
  const { frame, codemie } = await analytics(t);
  await frame.change('an-period', 'last_year');
  assert.match(part(frame, 'week'), /last 7 days/);
  assert.equal(last(codemie, 'spend.week').filters.period, 'last_year');
  const marks = frame.doc.querySelectorAll('[data-w=week] [data-tip]').map(m => m.getAttribute('aria-label'));
  assert.equal(marks.length, 8);
  assert.match(marks[0], /21 Dec, 00:00–03:00: Assistants \$1\.25, Coding agents \$4\.80, Other \$0\.50, Total \$6\.55/);
  assert.match(marks[7], /Assistants \$1\.25, Coding agents no figure, Other at least \$0\.50, Total at least \$1\.75/);
  await frame.click('an-view', { id: 'week' });
  assert.match(part(frame, 'week'), /21 Dec, 21:00–00:00 \$1\.25 – No figure from CodeMie at least \$0\.50/, 'the same as a table');
});

test('where the money goes: found by column id, sorted in the page, one row filters the rest', async t => {
  const { frame, codemie } = await analytics(t);
  const names = () => frame.doc.querySelectorAll('[data-w=where] tbody tr').map(r => words(r.innerHTML).trim().split(' ')[0].toLowerCase());
  assert.deepEqual(names(), ['harbor', 'lantern', 'orchard']);
  let text = part(frame, 'where');
  assert.match(text, /Harbor 4 \$50\.00 \$50\.00 \$100\.00 50%/);
  assert.match(text, /lantern 4 at least \$3\.00 \$60\.00 at least \$63\.00/, 'a sum over a null says it is a part');
  assert.match(text, /orchard 4 – No figure[^$]*– No figure[^$]*– No figure/);
  assert.doesNotMatch(text, /brand_new_column|Label of/);
  const before = asked(codemie, 'spend.projects').length;
  await frame.click('an-sort', { w: 'where', id: 'cli' });
  assert.deepEqual(names(), ['lantern', 'harbor', 'orchard'], 'the unknown one stays last');
  await frame.click('an-sort', { w: 'where', id: 'cli' });
  assert.deepEqual(names(), ['harbor', 'lantern', 'orchard']);
  assert.equal(frame.doc.querySelector('[data-w=where] th[aria-sort=ascending]').textContent.trim().slice(0, 3), 'CLI');
  assert.equal(asked(codemie, 'spend.projects').length, before, 'sorting asks for nothing');
  await frame.type('an-find', 'lan', { w: 'where' });
  assert.deepEqual(names(), ['lantern']);
  await frame.click('an-only', { name: 'lantern' });
  assert.deepEqual(last(codemie, 'summary').filters, { period: 'last_30_days', projects: ['lantern'] });
  await frame.click('an-clear');
  await frame.click('an-pick-by', { id: 'people' });
  text = part(frame, 'where');
  assert.match(text, /mira\.holt@example\.com 2 \$4\.00 \$5\.00 \$9\.00 75%/);
  await frame.click('an-only', { name: 'mira.holt@example.com' });
  assert.deepEqual(last(codemie, 'spend.models').filters, { period: 'last_30_days', people: ['mira.holt@example.com'] });
});

test('a missing column, columns in another order, a report without columns: the page stays whole', async t => {
  const full = reports();
  const { columns, rows } = full['spend.projects'].data;
  const { frame } = await analytics(t, {
    more: {
      'spend.projects': { data: { columns: columns.filter(c => c.id !== 'cli_cost').reverse(), rows: rows.map(({ cli_cost: _, ...r }) => r) }, meta: {}, page: null },
      'spend.models': { data: { rows: [{ model_name: 'Plain model', total_cost_usd: 3 }] }, meta: null, page: null },
      'assistants.top': { data: null, meta: null, page: null },
      summary: { data: { metrics: [null, { id: 'platform_cost' }] }, meta: null, page: null },
    },
  });
  assert.match(part(frame, 'where'), /Harbor 4 \$50\.00 \$100\.00/);
  assert.doesNotMatch(part(frame, 'where'), /CLI/);
  assert.match(part(frame, 'models'), /Plain model/);
  assert.match(part(frame, 'assistants'), /Nothing in the last 30 days/);
  assert.match(part(frame, 'summary'), /Platform cost – No figure/);
});

test('a cut list: it says how much is there, more is asked for, no share is worked out', async t => {
  const row = i => ({ model_name: `Model ${i}`, total_cost_usd: 1000 - i });
  const columns = [['model_name', null, 'string'], ['total_cost_usd', 'currency']];
  const { frame, codemie } = await analytics(t, {
    more: {
      'spend.models': ({ page = 0 }) => table(columns, Array.from({ length: page ? 3 : 10 }, (_, i) => row(page * 10 + i)), { page: { page, per_page: 10, total_count: 13, has_more: !page } }),
    },
  });
  assert.match(part(frame, 'models'), /8 of the first 10/);
  assert.doesNotMatch(part(frame, 'models'), /%/, 'shares need all rows');
  await frame.click('an-more', { w: 'models' });
  assert.match(part(frame, 'models'), /10 of about 13/);
  await frame.click('an-more', { w: 'models' });
  assert.equal(last(codemie, 'spend.models').page, 1);
  assert.match(part(frame, 'models'), /Model 12/);
  assert.match(part(frame, 'models'), /13 of 13/);
});

// ---------------------------------------------------------------- filters
test('filters follow the account: a member sees own projects and no people', async t => {
  const { frame, codemie, html, text } = await analytics(t, { role: 'member' });
  assert.doesNotMatch(html, /data-kind="people"/);
  assert.match(text, /your own usage/i);
  assert.doesNotMatch(html, /an-pick-by|data-id="people"/, 'no table of people either');
  await frame.click('an-choose', { kind: 'projects' });
  assert.match(frame.menu(), /Harbor[\s\S]*Lantern/);
  assert.doesNotMatch(frame.menu(), /Orchard/);
  await frame.click('an-toggle', { id: 'harbor' });
  await frame.click('an-toggle', { id: 'lantern' });
  assert.deepEqual(last(codemie, 'summary').filters.projects, ['harbor', 'lantern']);
  assert.match(frame.html(), /2 projects/);
  await frame.key('Escape');
  assert.equal(codemie.asked('projects.search').length + codemie.asked('analytics.people').length, 0);
  assert.doesNotMatch(await frame.show('analytics', 'ai/people'), /data-id="people"/, 'the address alone opens no list of people');
  assert.equal(asked(codemie, 'ai.people').length, 0);
});

test('filters follow the account: a project admin has their people, an admin searches both', async t => {
  const one = await analytics(t, { role: 'project_admin' });
  await one.frame.click('an-choose', { kind: 'people' });
  assert.match(one.frame.menu(), /Dana Ruiz/);
  await one.frame.click('an-toggle', { id: 'user-2' });
  assert.deepEqual(last(one.codemie, 'summary').filters, { period: 'last_30_days', people: ['user-2'] });
  assert.match(one.frame.html(), /<span>Dana Ruiz<\/span>/);
  await one.frame.key('Escape');
  await one.frame.click('an-choose', { kind: 'projects' });
  assert.doesNotMatch(one.frame.menu(), /Orchard/);
  await one.frame.key('Escape');
  assert.equal(one.codemie.asked('projects.search').length, 0);

  const all = await analytics(t);
  await all.frame.click('an-choose', { kind: 'projects' });
  await all.frame.type('an-look', 'orch');
  await wait(300);
  await settle();
  assert.match(all.frame.menu(), /Orchard/);
  await all.frame.click('an-toggle', { id: 'orchard' });
  assert.deepEqual(last(all.codemie, 'summary').filters.projects, ['orchard']);
  assert.match(all.frame.html(), /<span>Orchard<\/span>/, 'a project found by a search keeps its title');
  await all.frame.key('Escape');
  all.codemie.fail('analytics.people', 'offline');
  await all.frame.click('an-choose', { kind: 'people' });
  assert.match(all.frame.menu(), /couldn’t be read/);
  all.codemie.heal('analytics.people');
  await all.frame.click('an-look-again');
  assert.match(all.frame.menu(), /Dana Ruiz/);
});

test('own dates: from and to instead of a period, and nothing asked while they make no sense', async t => {
  const { frame, codemie } = await analytics(t);
  await frame.change('an-period', 'own');
  assert.deepEqual(Object.keys(last(codemie, 'summary').filters), ['from']);
  await frame.change('an-date', '2026-11-01', { id: 'from' });
  await frame.change('an-date', '2026-11-20', { id: 'to' });
  assert.deepEqual(last(codemie, 'summary').filters, { from: '2026-11-01', to: '2026-11-20' });
  const before = codemie.asked('analytics.get').length;
  const html = await frame.change('an-date', '2026-10-01', { id: 'to' });
  assert.match(html, /end date is before the start date/);
  assert.equal(codemie.asked('analytics.get').length, before);
  await frame.change('an-period', 'last_7_days');
  assert.deepEqual(last(codemie, 'summary').filters, { period: 'last_7_days' });
});

test('a changed filter drops the late answer of the old one', async t => {
  const { frame, codemie } = await analytics(t, { route: 'cli', more: { 'cli.summary': ({ filters }) => metrics(['unique_sessions', filters.period === 'last_7_days' ? 7 : 60]) } });
  const held = codemie.hold('analytics.get');
  await frame.change('an-period', 'last_60_days');
  await frame.change('an-period', 'last_7_days');
  assert.match(part(frame, 'cli-summary'), /Sessions 7/);
  held.release();
  await settle();
  assert.match(part(frame, 'cli-summary'), /Sessions 7/);
  assert.doesNotMatch(part(frame, 'cli-summary'), /Sessions 60/);
});

// ---------------------------------------------------------------- asking
test('four at once, what is in view first, and nothing while the page is hidden', async t => {
  const codemie = fakeCodemie(t, { role: 'admin' });
  const gates = [];
  const order = [];
  codemie.data.reports = Object.fromEntries(Object.entries(reports()).map(([name, r]) => [name, args => { order.push(name); return typeof r === 'function' ? r(args) : r; }]));
  const frame = await openFrame(t, { codemie });
  for (let i = 0; i < 4; i += 1) gates.push(codemie.hold('analytics.get'));
  await frame.show('analytics', 'cli');
  assert.equal(codemie.asked('analytics.get').length, 4, 'the rest waits');
  // The user scrolled: only the tools are in view now.
  for (const el of frame.doc.querySelectorAll('[data-w]')) el.getBoundingClientRect = () => (el.dataset.w === 'tools' ? { top: 10, bottom: 300 } : { top: -900, bottom: -600 });
  frame.doc.hidden = true;
  gates[0].release();
  await settle();
  assert.equal(codemie.asked('analytics.get').length, 4, 'nothing while hidden');
  frame.doc.hidden = false;
  frame.doc.fire('visibilitychange', frame.doc.body);
  await settle();
  assert.equal(codemie.asked('analytics.get')[4].report, 'cli.tools');
  await frame.hide();
  const before = codemie.asked('analytics.get').length;
  for (const g of gates.slice(1)) g.release();
  await settle();
  assert.equal(codemie.asked('analytics.get').length, before, 'the page is gone: what waited is not asked');
});

test('one part fails alone, with words; “turned off” and “not allowed” are different', async t => {
  let down = true;
  const { frame, codemie } = await analytics(t, {
    more: {
      'spend.models': () => (down ? refuse('server') : reports()['spend.models']),
      'assistants.top': () => refuse('permission'), 'savings.routing': () => refuse('unavailable'), 'spend.week': () => refuse('slow'),
    },
  });
  assert.match(part(frame, 'models'), /CodeMie had a problem[\s\S]*Try again/);
  assert.match(part(frame, 'assistants'), /can’t open this/);
  assert.match(part(frame, 'routing'), /turned off/);
  assert.match(part(frame, 'week'), /too long/);
  assert.match(part(frame, 'summary'), /at least \$1 412\.38/);
  assert.match(part(frame, 'where'), /Harbor/);
  down = false;
  const others = asked(codemie, 'summary').length;
  await frame.click('an-again', { w: 'models' });
  assert.match(part(frame, 'models'), /Plain model/);
  assert.equal(asked(codemie, 'summary').length, others, 'only the failed one is asked again');
});

test('refresh asks past the kept answers, the old figures stay meanwhile and when it fails', async t => {
  const { frame, codemie } = await analytics(t, { route: 'cli' });
  const held = codemie.hold('analytics.get');
  await frame.click('an-refresh');
  assert.ok(asked(codemie, 'cli.agents').at(-1).refresh);
  assert.match(part(frame, 'cli-summary'), /Sessions 40/);
  assert.equal(frame.doc.querySelector('[data-w=cli-summary]').getAttribute('aria-busy'), 'true');
  held.release();
  await settle();
  assert.equal(frame.doc.querySelector('[data-w=cli-summary]').getAttribute('aria-busy'), null);
  codemie.fail('analytics.get', 'offline');
  await frame.click('an-refresh');
  assert.match(part(frame, 'cli-summary'), /Sessions 40/);
  assert.match(part(frame, 'cli-summary'), /couldn’t be read again/);
});

test('a slow report says that CodeMie still works on it', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const codemie = fakeCodemie(t, { role: 'admin' });
  codemie.data.reports = reports();
  const frame = await openFrame(t, { codemie });
  const held = codemie.hold('analytics.get');
  await frame.show('analytics', 'cli');
  assert.match(part(frame, 'cli-summary'), /Loading/);
  t.mock.timers.tick(10_000);
  await settle();
  assert.match(part(frame, 'cli-summary'), /still working on this/);
  held.release();
  await settle();
  assert.match(part(frame, 'cli-summary'), /Sessions 40/);
});

test('coming back: figures of the last minutes stay, older ones are asked for again', async t => {
  const { frame, codemie } = await analytics(t, { route: 'cli' });
  await frame.hide();
  const before = asked(codemie, 'cli.summary').length;
  t.mock.timers.setTime(Date.UTC(2026, 11, 22, 14, 2));
  await frame.show('analytics', 'cli');
  assert.equal(asked(codemie, 'cli.summary').length, before);
  await frame.hide();
  t.mock.timers.setTime(Date.UTC(2026, 11, 22, 14, 6));
  await frame.show('analytics', 'cli');
  await settle();
  assert.equal(asked(codemie, 'cli.summary').length, before + 1);
  assert.match(part(frame, 'cli-summary'), /Sessions 40/);
});

test('an empty period says so and offers a longer one', async t => {
  const none = metrics(['unique_sessions', 0], ['unique_users', 0], ['cli_cost', 0, 'currency'], ['unique_repos', 0]);
  const { frame, codemie } = await analytics(t, {
    route: 'cli', more: { 'cli.summary': ({ filters }) => (filters.period === 'last_60_days' ? reports()['cli.summary'] : none), 'cli.agents': table([['client_name'], ['total_usage']], []) },
  });
  assert.match(words(frame.html()), /No coding sessions in the last 30 days/);
  assert.match(part(frame, 'cli-summary'), /Cost per session – No figure/, 'nothing is divided by zero');
  assert.match(part(frame, 'agents'), /Nothing in the last 30 days/);
  await frame.click('an-longer');
  assert.equal(last(codemie, 'cli.summary').filters.period, 'last_60_days');
  assert.doesNotMatch(words(frame.html()), /No coding sessions in/);
});

// ---------------------------------------------------------------- CLI Insights
test('CLI Insights: each figure under its own name, and days without activity count as zero', async t => {
  const { frame, codemie, text } = await analytics(t, { route: 'cli' });
  const tiles = part(frame, 'cli-summary');
  assert.match(tiles, /People using agents 9 3 in the last day/);
  assert.match(tiles, /Sessions 40 4\.4 per person/);
  assert.match(tiles, /Cost per session \$2\.50/);
  assert.match(part(frame, 'agents'), /Shell helper 900 90%/);
  assert.match(part(frame, 'depth'), /51-100 10/);
  assert.match(part(frame, 'skills'), /tide-check 7/);
  assert.match(part(frame, 'who'), /First country 12 No HR Data 2/, 'by people');
  await frame.click('an-measure', { id: 'cost' });
  assert.match(part(frame, 'who'), /No HR Data \$400\.00 First country \$318\.40/);
  await frame.click('an-by-what', { id: 'job-title' });
  assert.equal(last(codemie, 'cli.people').by, 'job-title');
  assert.match(part(frame, 'who'), /First job-title/);
  assert.equal(last(codemie, 'ai.activity').zone, 'UTC');
  const cells = frame.doc.querySelectorAll('[data-w=heat] [data-tip]');
  assert.equal(cells.length, 168);
  assert.equal(cells[9].getAttribute('aria-label'), 'Monday, 09:00–10:00: 14 sessions');
  assert.doesNotMatch(text, /events, UTC/);

  const plain = await analytics(t, { route: 'cli', features: { attribution: false, people: false } });
  for (const id of ['heat', 'skills', 'who']) assert.ok(!drawn(plain.frame, id), id);
  assert.equal(asked(plain.codemie, 'ai.activity').length + asked(plain.codemie, 'ai.tools').length, 0);
  const days = plain.frame.doc.querySelectorAll('[data-w=weekdays] [data-tip]').map(c => c.getAttribute('aria-label'));
  assert.deepEqual(days.slice(0, 3), ['Monday: 5', 'Tuesday: 0', 'Wednesday: 8']);
  assert.equal(plain.frame.doc.querySelectorAll('[data-w=hours] [data-tip]').length, 24);
  assert.doesNotMatch(plain.html, /AI Attribution/);
});

test('a feature that is off: its tab is not offered, and its address says why', async t => {
  const { frame, codemie, html } = await analytics(t, { features: { cliInsights: false, routing: false, headroom: false } });
  assert.doesNotMatch(html, /CLI Insights/);
  assert.doesNotMatch(html, /Saved by CodeMie/);
  assert.match(await frame.show('analytics', 'cli'), /turned off/);
  assert.equal(asked(codemie, 'cli.summary').length, 0);
});

// ---------------------------------------------------------------- AI Attribution
test('AI Attribution: estimates are named so, days without lines are filled, a null day is a gap', async t => {
  const { frame } = await analytics(t, {
    route: 'ai/overview',
    more: { 'ai.overview': overview({ kpis: kpis({ cost_incomplete: true }), daily_buckets: [{ day: '2026-12-18', net_lines: 310 }, { day: '2026-12-19', net_lines: null }, { day: '2026-12-21', net_lines: -40 }] }) },
  });
  const tiles = part(frame, 'overview');
  assert.match(tiles, /Net lines \+5 120/);
  assert.match(tiles, /API spend at least \$60\.10/);
  assert.match(tiles, /Subscription usage at least \$36\.30 At API prices, not billed/);
  assert.match(tiles, /Sessions without changes 6 14\.3% of all sessions/);
  const days = frame.doc.querySelectorAll('[data-w=net] [data-tip]').map(m => m.getAttribute('aria-label'));
  assert.deepEqual(days.slice(-4), ['18 Dec: +310 lines', '19 Dec: not reported', '20 Dec: 0 lines', '21 Dec: −40 lines'], 'not past the day the data ends');
  assert.ok(days.length > 25);
  assert.match(words(frame.html()), /up to 21 Dec/);
});

test('AI Attribution: a period over 90 days says that it shows 90', async t => {
  const { frame, text } = await analytics(t, { route: 'ai/overview' });
  assert.doesNotMatch(text, /90 days/);
  assert.match(words(await frame.change('an-period', 'last_year')), /90 days at most/);
  assert.equal(frame.doc.querySelectorAll('[data-w=net] [data-tip]').length <= 91, true);
  assert.match(words(await frame.show('analytics', 'ai/sessions')), /90 days at most/);
  await frame.show('analytics', 'cli');
  assert.match(part(frame, 'skills'), /last 90 days/);
  assert.doesNotMatch(part(frame, 'agents'), /90 days/);
  await frame.change('an-period', 'own');
  await frame.change('an-date', '2026-01-05', { id: 'from' });
  assert.match(words(await frame.show('analytics', 'ai/overview')), /90 days at most/);
});

test('people: sorted in the page, a person’s page, and back with the filter as it was', async t => {
  const { frame, codemie } = await analytics(t, { route: 'ai/people' });
  await frame.click('an-choose', { kind: 'projects' });
  await frame.click('an-toggle', { id: 'harbor' });
  await frame.key('Escape');
  const first = () => frame.doc.querySelector('[data-w=people] tbody tr').textContent;
  assert.match(first(), /mira\.holt@example\.com/);
  await frame.click('an-sort', { w: 'people', id: 'sessions' });
  assert.match(first(), /dana@example\.com/);
  assert.match(part(frame, 'people'), /dana@example\.com 30 at least \$12\.00 97\.1% – Not reported/);
  await frame.click('an-person', { key: 'u-mira.holt' });
  await settle();
  assert.equal(frame.went.at(-1).startsWith('analytics/ai/person/'), true);
  assert.doesNotMatch(frame.went.at(-1), /@/, 'no e-mail in an address');
  assert.deepEqual(last(codemie, 'ai.overview').filters, { period: 'last_30_days', projects: ['harbor'], people: ['u-mira.holt'] });
  assert.deepEqual(last(codemie, 'ai.sessions').filters.people, ['u-mira.holt']);
  const text = words(frame.html());
  assert.match(text, /mira\.holt@example\.com/);
  assert.match(text, /Est\. cost \$96\.40/);
  assert.match(part(frame, 'models-of'), /Plain model 30/);
  assert.match(part(frame, 'repos-of'), /harbor\/api 11/);
  await frame.click('an-session', { id: 'tr-1' });
  await settle();
  await frame.click('go', { to: frame.find('go').dataset.to });
  await settle();
  assert.match(words(frame.html()), /Est\. cost \$96\.40/, 'back from the session: the person');
  await frame.click('go', { to: 'analytics/ai/people' });
  await settle();
  assert.deepEqual(last(codemie, 'ai.people').filters, { period: 'last_30_days', projects: ['harbor'] });
  assert.match(frame.html(), /<span>Harbor<\/span>/);
  // Somebody without an id is found by e-mail, which stays out of the address.
  await frame.click('an-person', { key: 'dana@example.com' });
  await settle();
  assert.doesNotMatch(frame.went.at(-1), /@/);
  assert.deepEqual(last(codemie, 'ai.overview').filters.people, ['dana@example.com']);
});

test('project → repository → branch → sessions → one session, and back', async t => {
  const { frame, codemie } = await analytics(t, { route: 'ai/repositories' });
  assert.match(part(frame, 'projects'), /harbor 2 11 160 120 \+1 700 97% \$22\.90/i);
  await frame.click('an-open', { name: 'harbor' });
  assert.equal(last(codemie, 'ai.repositories').project, 'harbor');
  await frame.click('an-open', { name: 'harbor/api' });
  assert.deepEqual([last(codemie, 'ai.branches').project, last(codemie, 'ai.branches').repository], ['harbor', 'harbor/api']);
  await frame.click('an-open', { name: 'main' });
  const { project, repository, branch } = last(codemie, 'ai.sessions');
  assert.deepEqual([project, repository, branch], ['harbor', 'harbor/api', 'main']);
  await frame.click('an-session', { id: 'tr-1' });
  await settle();
  assert.equal(last(codemie, 'ai.session').session, 'tr-1');
  assert.match(words(frame.html()), /Prompt of tr-1/);
  await frame.click('go', { to: 'analytics/ai/repositories' });
  await settle();
  assert.match(words(frame.html()), /All projects Harbor harbor\/api main/i, 'the way down is still there');
  await frame.click('an-up', { n: 1 });
  assert.match(part(frame, 'repositories'), /harbor\/api/);
  await frame.click('an-up', { n: 0 });
  assert.match(part(frame, 'projects'), /Not attributed/);
});

test('“not attributed” opens what can be opened and no more, at each step', async t => {
  const codes = { 'ai.repositories': places([place({ repository: 'harbor,api', project_name: 'harbor' }), place({ repository: 'harbor/api', project_name: 'harbor' }), place({ repository: null, project_name: 'harbor' })]) };
  const { frame, codemie } = await analytics(t, { route: 'ai/repositories', more: codes });
  await frame.click('an-open', { none: 'project' });
  assert.equal(last(codemie, 'ai.repositories').project, null);
  await frame.click('an-up', { n: 0 });
  await frame.click('an-open', { name: 'harbor' });
  await frame.click('an-open', { none: 'repository' });
  assert.equal(asked(codemie, 'ai.branches').length, 0, 'no name, no branches');
  assert.equal(last(codemie, 'ai.sessions').repository, null);
  assert.equal('branch' in last(codemie, 'ai.sessions'), false);
  assert.match(words(frame.html()), /All projects Harbor Not attributed/i);
  await frame.click('an-up', { n: 1 });
  await frame.click('an-open', { name: 'harbor/api' });
  await frame.click('an-open', { none: 'branch' });
  assert.equal(last(codemie, 'ai.sessions').branch, null);
  // Its branches can be read; the sessions can't, since the server parts names at commas.
  await frame.click('an-up', { n: 1 });
  await frame.click('an-open', { name: 'harbor,api' });
  assert.equal(last(codemie, 'ai.branches').repository, 'harbor,api');
  assert.equal(frame.doc.querySelectorAll('[data-w=branches] [data-act=an-open]').length, 0);

  const member = await analytics(t, { role: 'member', route: 'ai/repositories', more: { 'ai.sessions': ({ project }) => sessions(project === null ? [] : [session('tr-1')]) } });
  await member.frame.click('an-open', { none: 'project' });
  await member.frame.click('an-open', { none: 'repository' });
  assert.match(words(member.frame.html()), /only to admins/);
});

test('on the way down the keyboard goes along: to the name of the level that opened', async t => {
  const { frame } = await analytics(t, { route: 'ai/repositories' });
  await frame.click('an-open', { name: 'harbor' });
  assert.equal(frame.doc.activeElement.getAttribute('aria-current'), 'page');
  assert.equal(frame.doc.activeElement.textContent, 'Harbor');
  await frame.click('an-up', { n: 0 });
  assert.equal(frame.doc.activeElement.textContent, 'All projects');
  await frame.change('an-period', 'last_7_days');
  assert.equal(frame.doc.activeElement.dataset.act, 'an-period', 'and stays where it is otherwise');
  await frame.click('an-clear');
  assert.equal(frame.doc.activeElement.dataset.act, 'an-period', 'the link went with the filters');
});

test('sessions: CodeMie sorts, searches and filters them; a cost that isn’t there is a dash', async t => {
  const { frame, codemie } = await analytics(t, { route: 'ai/sessions' });
  assert.match(part(frame, 'sessions'), /Prompt of tr-1 mira\.holt@example\.com harbor\/api main \$3\.42 \+212 14 4\.5M/);
  assert.match(part(frame, 'sessions'), /Prompt of tr-2 mira\.holt@example\.com Not attributed – No figure[^$]*– Not reported/);
  await frame.change('an-order', 'context');
  assert.equal(last(codemie, 'ai.sessions').sort, 'context');
  assert.match(part(frame, 'sessions'), /37\.7%/);
  await frame.change('an-framework', 'Tide charts');
  assert.equal(last(codemie, 'ai.sessions').framework, 'Tide charts');
  const before = asked(codemie, 'ai.sessions').length;
  await frame.type('an-find', 'ti', { w: 'sessions' });
  await frame.type('an-find', 'tide', { w: 'sessions' });
  await wait(350);
  await settle();
  assert.equal(asked(codemie, 'ai.sessions').length, before + 1, 'one question for a word');
  assert.equal(last(codemie, 'ai.sessions').search, 'tide');
});

test('one session: its figures, what grew, its timeline and its tools', async t => {
  const { frame, text } = await analytics(t, { route: 'ai/session/tr-1' });
  assert.match(text, /Prompt of tr-1/);
  assert.match(text, /Est\. cost \$3\.42/);
  assert.match(text, /Requests to the model 2/, 'counted from the events: the report’s own is always 0');
  assert.match(text, /Tool calls 96 2 of them failed/);
  assert.match(text, /Duration 42 min/);
  const steps = frame.doc.querySelectorAll('[data-w=tokens] [data-tip]').map(m => m.getAttribute('aria-label'));
  assert.deepEqual(steps, ['Request 1, 15:58: 1K', 'Request 2, 15:59: 3K']);
  const bars = frame.doc.querySelectorAll('[data-w=timeline] .an-span i').map(b => b.getAttribute('style'));
  assert.deepEqual(bars.slice(0, 2), ['left:0%;width:100%', 'left:25%;width:50%']);
  assert.match(bars[2], /^left:0%/, 'a start before the session is held at its edge');
  assert.match(part(frame, 'timeline'), /\/review[^/]*time not reported/);
  assert.match(part(frame, 'session-tools'), /Read 60/);
  assert.equal(frame.find('go', { to: 'analytics/ai/sessions' }).textContent, 'Back to sessions');

  const long = await analytics(t, { route: 'ai/session/tr-1', more: { 'ai.session': ai({ ...session1, prompt: `First line ${'and more '.repeat(60)}`, tools: Array.from({ length: 20 }, (_, i) => ({ tool_name: `Tool ${i}`, call_count: 30 - i, success_count: 30 - i })) }) } });
  assert.ok(long.frame.doc.querySelector('h1').textContent.length <= 141, 'a prompt can be long: its beginning is the title');
  assert.match(part(long.frame, 'session'), /Prompt First line/);
  assert.match(part(long.frame, 'session-tools'), /top 20/);
  const gone = await analytics(t, { route: 'ai/session/tr-9', more: { 'ai.session': () => refuse('not_found') } });
  assert.match(gone.text, /isn’t there any more/);
  const bare = await analytics(t, { route: 'ai/session/tr-1', more: { 'ai.session': ai({ ...session1, events: [], dispatches: null, tools: [], cost_available: false, prompt: null, duration_ms: null }) } });
  assert.match(bare.text, /Est\. cost – No figure/);
  assert.ok(!drawn(bare.frame, 'tokens') && !drawn(bare.frame, 'timeline'));
});

// ---------------------------------------------------------------- charts
test('a chart has text for each value, by mouse, by keyboard and as a table, and hovering draws nothing', async t => {
  const { frame } = await analytics(t);
  const marks = frame.doc.querySelectorAll('[data-w=week] [data-tip]');
  assert.deepEqual(marks.map(m => m.getAttribute('tabindex')).filter(i => i === '0').length, 1, 'one stop for the Tab key');
  assert.ok(marks.every(m => m.getAttribute('role') === 'img' && m.getAttribute('aria-label')));
  const { draws } = frame;
  frame.doc.fire('mouseover', marks[2]);
  assert.match(words(frame.doc.querySelector('.an-tip').innerHTML), /\$1\.25 Assistants \$4\.80 Coding agents/);
  frame.doc.fire('mouseout', marks[2]);
  assert.equal(frame.doc.querySelector('.an-tip'), null);
  marks[0].focus();
  frame.doc.fire('focusin', marks[0]);
  frame.doc.fire('keydown', marks[0], { key: 'ArrowRight' });
  assert.equal(frame.doc.activeElement, marks[1]);
  frame.doc.fire('keydown', marks[1], { key: 'End' });
  assert.equal(frame.doc.activeElement, marks[7]);
  await settle();
  assert.equal(frame.draws, draws);
  assert.match(frame.html(), /Assistants[\s\S]*Coding agents[\s\S]*Other/, 'a legend for more than one series');
});

test('charts: an axis has round steps through zero, a bar starts at it, and no figure is no bar', async () => {
  const { steps, columns, bars } = await charts();
  assert.deepEqual(steps(0, 6.55), [0, 2, 4, 6, 8]);
  assert.deepEqual(steps(-40, 310), [-100, 0, 100, 200, 300, 400]);
  assert.deepEqual(steps(0, 2, true), [0, 1, 2]);
  assert.deepEqual(steps(0, 0), [0, 1]);
  const { fig } = await figures();
  const html = columns({ label: 'Lines', kind: 'lines', series: [{ name: 'Net lines' }], data: [{ tip: 'Mon', parts: [fig(-100, 'lines')] }, { tip: 'Tue', parts: [fig(null, 'lines')] }, { tip: 'Wed', parts: [fig(100, 'lines')] }] });
  assert.equal([...html.matchAll(/<i class="an-seg/g)].length, 2);
  const list = bars([{ label: 'A <b>', fig: fig(4, 'count') }, { label: 'B', fig: fig(null, 'count') }]);
  assert.match(list, /A &lt;b&gt;/);
  assert.match(list, /width:100%/);
  assert.match(words(list), /B – No figure/);
});

// ---------------------------------------------------------------- other people's text, other accounts
test('text from CodeMie is text in every part of every page', async t => {
  const bad = `<img src=x onerror="alert('1')">&`;
  const spoil = (v, key) => (Array.isArray(v) ? v.map(x => spoil(x, key)) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, spoil(x, k)]))
    : typeof v === 'string' && !['id', 'format', 'type', 'day', 'time', 'weekday', 'range', 'start_time', 'timestamp', 'last_active', 'data_as_of', 'budget_reset_at', 'event_type', 'trace_id', 'user_id'].includes(key) ? `${v}${bad}` : v);
  const more = Object.fromEntries(Object.entries(reports()).map(([name, r]) => [name, args => spoil(typeof r === 'function' ? r(args) : r)]));
  const { frame, codemie } = await analytics(t, { more });
  codemie.data.people = [{ id: 'user-2', name: bad, email: bad }];
  for (const route of ['insights', 'cli', 'ai/overview', 'ai/people', 'ai/repositories', 'ai/sessions', 'ai/session/tr-1', 'ai/person/u-1']) {
    await frame.show('analytics', route);
    await settle();
    const html = frame.html();
    assert.equal(frame.doc.querySelectorAll('img').length, 0, route);
    assert.doesNotMatch(html, /<img|onerror="/, route);
    assert.doesNotMatch(html, /in a shape/, route);
  }
  await frame.show('analytics', 'insights');
  await frame.click('an-choose', { kind: 'people' });
  assert.equal(frame.doc.querySelectorAll('img').length, 0);
  for (const id of ['week']) {
    frame.doc.fire('mouseover', frame.doc.querySelector(`[data-w=${id}] [data-tip]`));
    assert.equal(frame.doc.querySelectorAll('img').length, 0);
  }
});

test('another account: filters and figures of the first are gone', async t => {
  const { frame, codemie } = await analytics(t);
  await frame.click('an-only', { name: 'lantern' });
  await frame.hide();
  codemie.fail('account.get', 'expired');
  await frame.section();
  codemie.heal('account.get');
  Object.assign(codemie.data.account, { username: 'oskar.lind', name: 'Oskar Lind', role: 'member' });
  S.account.state = 'expired';
  await frame.show('analytics', 'insights');
  await settle();
  assert.deepEqual(last(codemie, 'summary').filters, { period: 'last_30_days' });
  assert.doesNotMatch(frame.html(), /data-kind="people"/);
});
