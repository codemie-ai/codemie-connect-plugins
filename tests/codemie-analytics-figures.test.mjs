// The figures of the analytics pages, each asserted by value beside its own words, and what the
// pages say when CodeMie has no figure, a part of one, or a real zero.
import test from 'node:test';
import assert from 'node:assert/strict';
import { analytics, barsOf, besideOf, drawn, legendOf, marksOf, part, plain, printedOf, rowsOf, tilesOf, underOf, words } from './helpers/analytics-page.mjs';
import { ai, coder, flags, metrics, overview, place, places, reports, session, session1, sessions, spent, spentColumns, table, week } from './helpers/codemie-reports.mjs';

process.env.TZ = 'UTC';
const NONE = '– No figure from CodeMie';
const figures = () => import('../plugins/codemie/ui/figures.js');
const titled = (frame, id, title) => frame.doc.querySelectorAll(`[data-w=${id}] [title]`).some(el => el.getAttribute('title') === title);
const steps = (n, each) => Array.from({ length: n }, (_, i) => ({ time: new Date(Date.UTC(2026, 11, 21, i * 3)).toISOString(), assistants_spent: null, workflows_spent: null, datasources_spent: null, cli_spent: null, ...each(i) }));

// ---------------------------------------------------------------- each figure under its own name
test('Insights: each tile by value', async t => {
  const { frame } = await analytics(t);
  assert.deepEqual(tilesOf(frame, 'summary'), {
    'Total money spent': 'at least $1 412.38', 'Platform cost': '$112.30', 'CLI cost': NONE, 'Total tokens': '18.3M | 50% read from cache',
    'People with spending': '2', 'Assistants used': '12', 'Skills used': '5', 'MCP calls': '1 234 | on 3 servers',
  });
  assert.ok(titled(frame, 'summary', '18 250 344'), 'a short count says its whole number on hover');
  assert.deepEqual(tilesOf(frame, 'routing'), { 'Saved by Auto router': '$42.50 | An estimate, against the largest model for each request', 'Requests it routed': '300' });
  assert.deepEqual(tilesOf(frame, 'shortening'), { 'Tokens saved by shortening': '2.4M | 31.3% of the long chats it shortened', 'Requests shortened': '90' });
  assert.ok(titled(frame, 'shortening', '2 400 000'));

  const known = await analytics(t, { more: { summary: metrics(['total_money_spent', 100, 'currency'], ['platform_cost', 25, 'currency'], ['cli_cost', 75, 'currency']) } });
  const tiles = tilesOf(known.frame, 'summary');
  assert.equal(tiles['Platform cost'], '$25.00 | 25% of the total');
  assert.equal(tiles['CLI cost'], '$75.00 | 75% of the total');
});

test('Insights: each column and bar by value', async t => {
  const { frame } = await analytics(t);
  assert.deepEqual(rowsOf(frame, 'where'), {
    Harbor: { People: '4', Platform: '$50.00', CLI: '$50.00', Total: '$100.00' },
    lantern: { People: '7', Platform: 'at least $3.00', CLI: '$60.00', Total: 'at least $63.00' },
    orchard: { People: '4', Platform: NONE, CLI: NONE, Total: NONE },
  }, 'no share of a total that is itself a part');
  assert.deepEqual(rowsOf(frame, 'assistants'), {
    'Ledger reader': { Requests: '120', People: '6', 'Money spent': '$8.50' }, 'Tide planner': { Requests: '80', People: '2', 'Money spent': '$19.00' },
  });
  assert.deepEqual(barsOf(frame, 'models'), ['Plain model | $75.00', 'Deep model | $25.00', `Quiet model | ${NONE}`]);
  assert.deepEqual(marksOf(frame, 'week')[0], '21 Dec, 00:00–03:00: Assistants $1.25, Coding agents $4.80, Other $0.75, Total $6.80');
  await frame.click('an-pick-by', { id: 'people' });
  assert.deepEqual(rowsOf(frame, 'where'), {
    'mira.holt@example.com': { Projects: '3', Platform: '$4.00', CLI: '$5.00', Total: '$9.00', Share: '75%' },
    'dana@example.com': { Projects: '2', Platform: '$2.00', CLI: '$1.00', Total: '$3.00', Share: '25%' },
  });
});

test('CLI Insights: each tile, bar and hour by value', async t => {
  const { frame } = await analytics(t, { route: 'cli' });
  assert.deepEqual(tilesOf(frame, 'cli-summary'), {
    'People using agents': '9 | 3 in the last day', Sessions: '40 | 4.4 per person', Repositories: '11', 'Cost per session': '$2.50 | $11.11 per person',
  });
  assert.deepEqual(barsOf(frame, 'agents'), ['Shell helper | 900 | 90%', 'Pocket coder | 100 | 10%']);
  assert.deepEqual(barsOf(frame, 'tools').slice(0, 2), ['Tool 0 | 40', 'Tool 1 | 39']);
  assert.deepEqual(barsOf(frame, 'skills'), ['tide-check | 7']);
  assert.deepEqual(barsOf(frame, 'who'), ['First country | 12', 'No HR Data | 2']);
  assert.deepEqual(printedOf(frame, 'depth'), ['1: 0', '2-5: 2', '6-10: 4', '11-20: 6', '21-50: 8', '51-100: 10', '100+: 12']);

  const own = await analytics(t, { route: 'cli', role: 'member', features: { attribution: false } });
  assert.deepEqual(tilesOf(own.frame, 'cli-summary'), { Projects: '4', Sessions: '40', Repositories: '11', 'Cost per session': '$2.50' });
  assert.deepEqual(marksOf(own.frame, 'weekdays'), ['Monday: 5', 'Tuesday: 0', 'Wednesday: 8', 'Thursday: 0', 'Friday: 0', 'Saturday: 0', 'Sunday: 0']);
  const hours = marksOf(own.frame, 'hours');
  assert.deepEqual([hours[9], hours[10], hours[21], hours.length], ['09:00–10:00: 5', '10:00–11:00: 0', '21:00–22:00: 8', 24]);
});

test('AI Attribution: each tile and column by value', async t => {
  const { frame } = await analytics(t, { route: 'ai/overview' });
  assert.deepEqual(tilesOf(frame, 'overview'), {
    'Net lines': '+5 120 | Added minus removed', 'Files changed': '380', Turns: '610 | 14.5 per session', 'Tool success': '96.4% | of 4 100 calls',
    'API spend': '$60.10 | Billed per token', 'Subscription usage': '$36.30 | At API prices, not billed', 'Cache re-read cost': '$25.50 | 26.5% of the cost, for text sent again',
    'Sessions without changes': '6 | They cost money and changed no file. 14.3% of all sessions',
  });
  await frame.show('analytics', 'ai/people');
  assert.deepEqual(rowsOf(frame, 'people'), {
    'mira.holt@example.com': { Sessions: '18', 'Est. cost': '$40.20', 'Tool success': '97.1%', 'Net lines': '+2 100', 'Top model': 'Plain model', 'Last active': '20 Dec' },
    'dana@example.com': { Sessions: '30', 'Est. cost': 'at least $12.00', 'Tool success': '97.1%', 'Net lines': '– Not reported', 'Top model': 'Plain model', 'Last active': '20 Dec' },
  });
  await frame.show('analytics', 'ai/person/u-1');
  assert.deepEqual(tilesOf(frame, 'person'), { Sessions: '42', 'Est. cost': '$96.40', Turns: '610', 'Net lines': '+5 120', 'Tool success': '96.4%' });
  assert.deepEqual(barsOf(frame, 'repos-of'), ['harbor/api | 11 | Harbor', 'Not attributed | 3 | Harbor']);
  assert.deepEqual(barsOf(frame, 'models-of'), ['Plain model | 30', 'Deep model | 12']);
  await frame.show('analytics', 'ai/sessions');
  const Started = '20 Dec, 15:58';
  assert.deepEqual(rowsOf(frame, 'sessions', 'Prompt'), {
    'Prompt of tr-1': { Started, Person: 'mira.holt@example.com', Repository: 'harbor/api main', 'Est. cost': '$3.42', 'Net lines': '+212', Turns: '14', Tokens: '4.5M' },
    'Prompt of tr-2': { Started, Person: 'mira.holt@example.com', Repository: 'Not attributed', 'Est. cost': NONE, 'Net lines': '– Not reported', Turns: '– Not reported', Tokens: '4.5M' },
  });
  assert.ok(titled(frame, 'sessions', '4 459 000'), 'all four kinds of tokens');
  await frame.change('an-order', 'context');
  const { 'Prompt of tr-1': first, 'Prompt of tr-2': second } = rowsOf(frame, 'sessions', 'Prompt');
  assert.deepEqual([first['Context per request'], first['Re-read, of the cost'], second['Re-read, of the cost']], ['61K', '37.7%', NONE]);
});

test('the way down: each column by value, and a missing price makes a cost a part', async t => {
  const main = { Sessions: '11', Turns: '160', Files: '120', 'Net lines': '+1 700', 'Tool success': '97%' };
  const { frame } = await analytics(t, {
    route: 'ai/repositories',
    more: {
      'ai.projects': places([place({ project_name: 'harbor', repository_count: 2 }), place({ project_name: 'lantern', repository_count: 3 }, { cost_incomplete: true }), place({ project_name: 'orchard', repository_count: 1 }, { cost_unknown: true })]),
      // Of branches only the report knows about missing prices; the flags of its rows are defaults.
      'ai.branches': places([place({ branch: 'main' })], {}, { cost_incomplete: true }),
    },
  });
  assert.deepEqual(rowsOf(frame, 'projects'), {
    Harbor: { Repositories: '2', ...main, 'Est. cost': '$22.90' }, lantern: { Repositories: '3', ...main, 'Est. cost': 'at least $22.90' }, orchard: { Repositories: '1', ...main, 'Est. cost': NONE },
  });
  await frame.click('an-open', { name: 'harbor' });
  assert.deepEqual(rowsOf(frame, 'repositories'), {
    'harbor/api': { ...main, 'Est. cost': '$22.90' }, 'Not attributed': { ...main, Sessions: '3', 'Net lines': '– Not reported', 'Est. cost': '$22.90' },
  });
  await frame.click('an-open', { name: 'harbor/api' });
  assert.deepEqual(rowsOf(frame, 'branches'), { main: { ...main, 'Est. cost': 'at least $22.90' } });
});

test('one session: each tile, fact and step by value', async t => {
  const { frame } = await analytics(t, { route: 'ai/session/tr-1' });
  assert.deepEqual(tilesOf(frame, 'session'), {
    'Est. cost': '$3.42', 'Cache re-read cost': '$1.29 | 37.7% of the cost', Duration: '42 min | 25 min of it active', Tokens: '4.5M', Turns: '14',
    'Requests to the model': '2', 'Tool calls': '96 | 2 of them failed', 'Net lines': '+212',
  });
  assert.ok(titled(frame, 'session', '4 459 000'));
  assert.match(part(frame, 'session'), /Started 20 Dec, 15:58 Person mira\.holt@example\.com Repository harbor\/api Branch main Agent Shell helper Model Plain model Framework Tide charts Agents it started 1 agent/);
  assert.deepEqual(marksOf(frame, 'tokens'), ['Request 1, 15:58: 1K', 'Request 2, 15:59: 3K']);
  assert.deepEqual(marksOf(frame, 'cost'), ['Request 1, 15:58: $0.50', 'Request 2, 15:59: $1.50']);
  assert.deepEqual(barsOf(frame, 'session-tools'), ['Read | 60 | 2 failed', 'Edit | 36']);
  assert.match(part(frame, 'timeline'), /Session 42 min · \$3\.42 Explore 21 min/);

  // A price is missing somewhere: every sum of money of this session is a part, wherever it stands.
  const some = await analytics(t, { route: 'ai/session/tr-1', more: { 'ai.session': ai({ ...session1, cost_incomplete: true, skill_count: 2, tool_calls_total: null, tool_call_count: 90, tool_calls_success: 90 }) } });
  const tiles = tilesOf(some.frame, 'session');
  assert.deepEqual([tiles['Est. cost'], tiles['Cache re-read cost'], tiles['Tool calls']], ['at least $3.42', 'at least $1.29', '90']);
  assert.match(part(some.frame, 'session'), /Skills it loaded 2 skills/);
  assert.equal(marksOf(some.frame, 'cost')[1], 'Request 2, 15:59: at least $1.50');
  assert.match(part(some.frame, 'timeline'), /at least \$3\.42/);
});

test('one session: what ran when, by place, length and words', async t => {
  const rowsAt = async more => {
    const { frame } = await analytics(t, { route: 'ai/session/tr-1', more: { 'ai.session': ai({ ...session1, ...more }) } });
    const list = frame.doc.querySelectorAll('[data-w=timeline] .an-span').map(s => [plain(s.querySelector('.an-name').innerHTML), / sub/.test(s.getAttribute('class')), s.querySelector('i').getAttribute('style'), plain(s.querySelector('small').innerHTML)]);
    return { list, ends: frame.doc.querySelectorAll('[data-w=timeline] .an-ends em').map(e => plain(e.innerHTML)), text: part(frame, 'timeline') };
  };
  const { list, ends, text } = await rowsAt({});
  assert.deepEqual(list, [
    ['Session', false, 'left:0%;width:100%', '42 min · $3.42'], ['Explore', true, 'left:25%;width:50%', '21 min'], ['/review', true, 'left:0%;width:0.5%', 'time not reported'],
  ]);
  assert.deepEqual(ends, ['15:58', '16:40']);
  assert.doesNotMatch(text, /The first/);
  const [, explore] = session1.dispatches;
  const loose = await rowsAt({ duration_ms: null, dispatches: [{ ...explore, start_offset_ms: 0, duration_ms: 600_000 }, { ...explore, start_offset_ms: 600_000, duration_ms: 600_000 }] });
  assert.deepEqual(loose.list.map(r => r[2]), ['left:0%;width:50%', 'left:50%;width:50%'], 'without the session’s own time the last end is the whole');
  // The session's own row is the whole, when it says something else than the session's figures.
  const longer = await rowsAt({ duration_ms: 1000, dispatches: [{ ...session1.dispatches[0], duration_ms: 5_040_000 }, { ...explore, label: null }] });
  assert.deepEqual(longer.list.map(r => [r[0], r[2]]), [['Session', 'left:0%;width:100%'], ['agent', 'left:12.5%;width:25%']]);
  const shorter = await rowsAt({ dispatches: [explore, { ...explore, label: 'Second' }] });
  assert.equal(shorter.list[0][2], 'left:25%;width:50%', 'without such a row, the session’s figures');
  assert.match((await rowsAt({ dispatches: Array(70).fill(explore) })).text, /The first 60 of 70\./);
  const huge = await rowsAt({ duration_ms: null, dispatches: Array(200_000).fill(explore) });
  assert.equal(huge.list.length, 60, 'more of them than a call takes arguments');
});

test('one session: its curves count every kind of token, in the unit of their axis', async t => {
  const [first, , second] = session1.events;
  const of = more => analytics(t, { route: 'ai/session/tr-1', more: { 'ai.session': ai({ ...session1, ...more }) } });
  const { frame } = await of({ events: [first, { ...second, cache_creation_tokens: 4000 }] });
  assert.deepEqual(marksOf(frame, 'tokens'), ['Request 1, 15:58: 1K', 'Request 2, 15:59: 7K']);
  assert.deepEqual(besideOf(frame, 'cost'), ['$0.00', '$0.50', '$1.00', '$1.50']);
  const priceless = await of({ cost_available: false });
  assert.equal(drawn(priceless.frame, 'cost'), false, 'no prices, no curve of money');
  assert.equal(tilesOf(priceless.frame, 'session')['Est. cost'], NONE);
  assert.ok(drawn(priceless.frame, 'tokens'));
});

test('who it was: the name CodeMie gives, else the e-mail; a person opened by address too', async t => {
  const more = {
    'ai.people': ai({ rows: [coder('mira.holt', { developer_name: 'Mira Holt', last_active: '2026-12-01T10:00:00Z' }), coder('dana', { developer_name: null })], total_count: 2 }),
    'ai.sessions': sessions([session('tr-1', { developer_name: 'Mira Holt' }), session('tr-2', { developer_name: null, user_email: 'dana@example.com' })]),
    'ai.session': ai({ ...session1, developer_name: null, user_email: 'dana@example.com' }),
  };
  const { frame } = await analytics(t, { route: 'ai/people', more });
  assert.deepEqual(Object.keys(rowsOf(frame, 'people')).sort(), ['Mira Holt', 'dana@example.com']);
  await frame.click('an-sort', { w: 'people', id: 'last' });
  await frame.click('an-sort', { w: 'people', id: 'last' });
  const order = Object.values(rowsOf(frame, 'people')).map(r => r['Last active']);
  await frame.click('an-sort', { w: 'people', id: 'last' });
  assert.deepEqual([order, Object.values(rowsOf(frame, 'people')).map(r => r['Last active'])].sort(), [['1 Dec', '20 Dec'], ['20 Dec', '1 Dec']].sort(), 'by the moment, not by its words');
  await frame.show('analytics', 'ai/sessions');
  assert.deepEqual(Object.values(rowsOf(frame, 'sessions', 'Prompt')).map(r => r.Person), ['Mira Holt', 'dana@example.com']);
  assert.match(words(await frame.show('analytics', 'ai/person/u-1')), /Mira Holt What coding agents did/);
  assert.match(words(await frame.show('analytics', 'ai/session/tr-2')), /Person dana@example\.com/);
  const named = await analytics(t, { route: 'ai/session/tr-1', more: { 'ai.session': ai({ ...session1, developer_name: 'Mira Holt' }) } });
  assert.match(part(named.frame, 'session'), /Person Mira Holt/);
});

test('no tool was called: a dash that says so, not 0% and not a missing figure', async t => {
  const none = '– No tool was called';
  const more = {
    'ai.overview': overview({ kpis: { ...overview().data.kpis, total_tool_calls: 0, tool_call_success_rate: 0 } }),
    'ai.people': ai({ rows: [coder('mira.holt', { tool_calls: 0, tool_success_rate: 0 })], total_count: 1 }), 'ai.projects': places([place({ project_name: 'harbor' }, { tool_calls: 0, tool_success_rate: 0 })]),
  };
  const { frame } = await analytics(t, { route: 'ai/overview', more });
  assert.equal(tilesOf(frame, 'overview')['Tool success'], none);
  await frame.show('analytics', 'ai/people');
  assert.equal(Object.values(rowsOf(frame, 'people'))[0]['Tool success'], none);
  await frame.show('analytics', 'ai/repositories');
  assert.equal(rowsOf(frame, 'projects').Harbor['Tool success'], none);
  await frame.show('analytics', 'ai/person/u-1');
  assert.equal(tilesOf(frame, 'person')['Tool success'], none);
});

test('a session without an id can’t be opened', async t => {
  const { frame } = await analytics(t, { route: 'ai/sessions', more: { 'ai.sessions': sessions([session('tr-1'), session('tr-2', { trace_id: undefined })]) } });
  assert.equal(frame.doc.querySelectorAll('[data-act=an-session]').length, 1);
});

test('the days under and beside the charts, and the table of net lines', async t => {
  const list = Array.from({ length: 12 }, (_, i) => ({ time: new Date(Date.UTC(2026, 11, 20, 15 + i * 3)).toISOString(), assistants_spent: 1, workflows_spent: 0, datasources_spent: 0, cli_spent: 0 }));
  const { frame } = await analytics(t, { more: { 'spend.week': week(list) } });
  assert.deepEqual(underOf(frame, 'week'), ['21 Dec', '22 Dec'], 'three steps are too narrow for the first day’s name');
  await frame.show('analytics', 'ai/overview');
  assert.deepEqual(underOf(frame, 'net').slice(0, 2), ['22 Nov', '26 Nov']);
  await frame.click('an-view', { id: 'net' });
  assert.deepEqual([rowsOf(frame, 'net')['18 Dec'], rowsOf(frame, 'net')['20 Dec']], [{ 'Net lines': '+310' }, { 'Net lines': '−40' }]);
  assert.deepEqual(underOf((await analytics(t)).frame, 'week'), ['21 Dec'], 'a whole first day has its name');
  assert.deepEqual(underOf((await analytics(t, { more: { 'spend.week': week(list.slice(0, 3)) } })).frame, 'week'), ['20 Dec'], 'so has the only one');
});

test('shares of a total that is known, and how deep sessions were counted', async t => {
  const models = [['Plain model', 75], ['Deep model', 25]].map(([model_name, total_cost_usd]) => ({ model_name, total_cost_usd }));
  const { frame } = await analytics(t, { more: { 'spend.models': table([['model_name'], ['total_cost_usd', 'currency']], models, { totals: { total_cost_usd: 200 } }) } });
  assert.deepEqual(barsOf(frame, 'models'), ['Plain model | $75.00 | 37.5%', 'Deep model | $25.00 | 12.5%'], 'of the report’s total, not of the rows here');
  const depth = most => analytics(t, { route: 'cli', more: { 'cli.depth': table([['range'], ['count']], [{ range: '1', count: most }, { range: '2-5', count: 1 }]) } });
  assert.match(part((await depth(9999)).frame, 'depth'), /counts 10 000 sessions at most/);
  assert.doesNotMatch(part((await depth(9998)).frame, 'depth'), /at most/);
});

test('each list that is cut says of how many', async t => {
  const cut = (report, total_count = 500) => ({ ...report, page: { ...report.page, total_count, has_more: true } });
  const inside = (report, paging) => ({ ...report, data: { ...report.data, pagination: { ...report.data.pagination, ...paging } } });
  const r = reports();
  const more = {
    'spend.projects': cut(r['spend.projects']), 'spend.models': cut(r['spend.models']), 'assistants.top': cut(r['assistants.top']), 'cli.agents': cut(r['cli.agents']), 'cli.tools': cut(table([['tool_name'], ['session_count']], [{ tool_name: 'Read', session_count: 4 }])),
    'cli.people': cut(r['cli.people']({ by: 'country' })), 'ai.people': ai({ ...r['ai.people'].data, total_count: 500 }), 'ai.projects': inside(r['ai.projects'], { total_count: null, has_more: true }), 'ai.repositories': inside(r['ai.repositories'], { total_count: 500, has_more: true }),
    'ai.branches': inside(r['ai.branches'], { total_count: 500, has_more: true }), 'ai.sessions': sessions([session('tr-1'), session('tr-2')], { total: 500 }),
  };
  const { frame } = await analytics(t, { more });
  const foot = id => plain(frame.doc.querySelector(`[data-w=${id}] .an-foot span`).innerHTML);
  for (const [id, n] of [['where', 3], ['models', 3], ['assistants', 2]]) assert.ok(foot(id).startsWith(`${n} of about 500`), id);
  await frame.show('analytics', 'cli');
  for (const [id, n] of [['agents', 2], ['tools', 1], ['who', 2]]) assert.ok(foot(id).startsWith(`${n} of about 500`), id);
  await frame.show('analytics', 'ai/people');
  assert.ok(foot('people').startsWith('2 of about 500'));
  await frame.show('analytics', 'ai/person/u-1');
  assert.ok(foot('repos-of').startsWith('2 of about 500'));
  await frame.show('analytics', 'ai/repositories');
  assert.ok(foot('projects').startsWith('2, and there are more'), 'has_more alone says it too');
  await frame.click('an-open', { name: 'harbor' });
  assert.ok(foot('repositories').startsWith('2 of about 500'));
  await frame.click('an-open', { name: 'harbor/api' });
  assert.ok(foot('branches').startsWith('2 of about 500'));
  await frame.show('analytics', 'ai/sessions');
  assert.ok(foot('sessions').startsWith('2 of about 500'));
});

test('who uses agents: the report has one page, the most expensive first', async t => {
  const rows = Array.from({ length: 12 }, (_, i) => ({ country: `Country ${i}`, user_count: i + 1, total_cost: 100 - i }));
  const { frame } = await analytics(t, { route: 'cli', more: { 'cli.people': table([['country'], ['user_count'], ['total_cost', 'currency']], rows, { page: { total_count: 60, has_more: true } }) } });
  assert.match(part(frame, 'who'), /Among the 12 that cost the most/);
  await frame.click('an-more', { w: 'who' });
  assert.equal(barsOf(frame, 'who').length, 12);
  assert.equal(frame.doc.querySelectorAll('[data-w=who] .an-foot button').length, 0, 'there is no more to ask for');
  assert.match(part(frame, 'who'), /12 of about 60/);
  await frame.click('an-measure', { id: 'cost' });
  assert.doesNotMatch(part(frame, 'who'), /Among the/);
});

test('“No use of CodeMie” needs zero money and zero tokens, both known', async t => {
  const said = async (money, tokens) => /No use of CodeMie in the last 30 days\./.test((await analytics(t, { more: { summary: metrics(['total_money_spent', money, 'currency'], ['total_tokens', tokens, 'number']) } })).text);
  assert.deepEqual([await said(0, 0), await said(0, 5), await said(3, 0), await said(null, 0), await said(0, null)], [true, false, false, false, false]);
});

// ---------------------------------------------------------------- a value that is a part
test('a value that comes with “unavailable” is shown as a part, not as none', async t => {
  const { fig, metric, readTable, say } = await figures();
  const { data } = metrics(['x', 12, 'currency', { spend_unavailable: true, spend_partial: true }], ['y', 12, 'currency', { spend_unavailable: true }], ['z', null, 'currency', { spend_unavailable: true, spend_partial: true }]);
  assert.deepEqual(['x', 'y', 'z'].map(id => say(metric({ data }, id))), ['at least $12.00', 'at least $12.00', 'no figure']);
  const read = readTable([table([['n', 'currency']], [{ n: 40, ...flags('n', { lower: true }) }, { n: 5, n_spend_unavailable: true }, { n: null, ...flags('n', { none: true }) }], { totals: { n: 45, ...flags('n', { lower: true }) } })]);
  assert.deepEqual(read.rows.map(r => say(read.cell(r, 'n'))), ['at least $40.00', 'at least $5.00', 'no figure']);
  assert.equal(say(read.total('n')), 'at least $45.00');
  assert.equal(say(readTable([table([['n', 'currency']], [{ n: 40 }, { n: null }], { totals: { n: 40 } })]).total('n')), 'at least $40.00', 'a total over a gap is a part, whatever its own flags say');
  assert.equal(say(fig(3, 'money', { partial: true })), 'at least $3.00');

  const people = [['mira.holt@example.com', 40], ['dana@example.com', 12]].map(([name, total]) => spent('user_email', name, [null, null, null, total, total], { ...flags('total_cost', { lower: true }), ...flags('cli_cost', { lower: true }) }));
  const { frame } = await analytics(t, { more: { 'spend.people': table(spentColumns('user_email', 'unique_projects'), people, { totals: { total_cost: 52, ...flags('total_cost', { lower: true }) } }) } });
  assert.equal(tilesOf(frame, 'summary')['People with spending'], '2');
  await frame.click('an-pick-by', { id: 'people' });
  assert.deepEqual(Object.values(rowsOf(frame, 'where')).map(r => [r.CLI, r.Total]), [['at least $40.00', 'at least $40.00'], ['at least $12.00', 'at least $12.00']]);
});

test('people with spending: a cut list, unknown costs and none known', async t => {
  const tile = async (rows, page) => {
    const { frame } = await analytics(t, { more: { 'spend.people': table(spentColumns('user_email', 'unique_projects'), rows.map((total, i) => spent('user_email', `p${i}@example.com`, [0, 0, 0, total, total])), { page }) } });
    return tilesOf(frame, 'summary')['People with spending'];
  };
  assert.equal(await tile(Array(1000).fill(3), { per_page: 1000, total_count: 9000, has_more: true }), 'more than 1 000', 'the server counts those who spent nothing too');
  assert.equal(await tile([...Array(10).fill(3), 0], { per_page: 11, total_count: 9000, has_more: true }), '10', 'the most expensive come first');
  assert.equal(await tile([3, 0, null], {}), 'at least 1');
  assert.equal(await tile([null, null], {}), NONE, 'not “at least 0”');
  assert.equal(await tile([0, 0], {}), '0');
});

test('a budget whose spending is a part: its share is one too, and 80% isn’t missed silently', async t => {
  const rows = [
    { project_name: 'mira.holt', current_spending: 118, budget_limit: 150, total: 78.67, spend_partial: true }, { project_name: 'mira.holt (cli)', current_spending: 45, budget_limit: 50, total: null, spend_unavailable: true, spend_partial: true },
    { project_name: 'mira.holt (premium)', current_spending: 1, budget_limit: 10, total: 10 }, { project_name: 'harbor', current_spending: 30, budget_limit: 1000, total: 64.2, is_shared_limit: true, spend_partial: true },
  ].map(r => ({ is_shared_limit: false, spend_unavailable: false, spend_partial: false, budget_reset_at: '2027-01-01T00:00:00Z', ...r }));
  const { frame } = await analytics(t, { more: { budgets: { data: { columns: [], rows }, meta: {}, page: null } } });
  const [plainOne, cli, premium, shared] = frame.doc.querySelectorAll('[data-w=budgets] .an-budget').map(b => plain(b.innerHTML));
  assert.match(plainOne, /^Your budget at least \$118\.00 of \$150\.00 at least 78\.7% used, starts again on 1 Jan 2027\. Some spending isn’t known, so it may be past 80% already\.$/);
  assert.match(cli, /^Your CLI budget at least \$45\.00 of \$50\.00 at least 90% used, starts again on 1 Jan 2027$/);
  assert.match(premium, /10% used/);
  assert.doesNotMatch(premium + shared, /isn’t known/);
  assert.match(shared, /^Harbor 64\.2% of \$1 000\.00, used by everyone in the project Starts again on 1 Jan 2027\. You spent at least \$30\.00$/, 'the project’s share isn’t measured on the user’s own spending');
  assert.deepEqual(frame.doc.querySelectorAll('[data-w=budgets] [role=meter]').map(m => m.getAttribute('aria-valuetext')), ['at least 78.7% used', 'at least 90% used', '10% used', '64.2% used']);
  // The user's own part of a shared budget isn't what is used of it.
  const unknown = await analytics(t, { more: { budgets: { data: { columns: [], rows: [{ ...rows[3], total: null }] }, meta: {}, page: null } } });
  assert.match(part(unknown.frame, 'budgets'), /Harbor \$1 000\.00 for everyone in the project How much is used isn’t known, starts again on 1 Jan 2027\. You spent at least \$30\.00/);
  const past = await analytics(t, { more: { budgets: { data: { columns: [], rows: [{ ...rows[2], budget_reset_at: '2026-12-01T00:00:00Z' }] }, meta: {}, page: null } } });
  assert.doesNotMatch(part(past.frame, 'budgets'), /starts again/, 'not on a day that is over');
});

// ---------------------------------------------------------------- no figure is not nothing
test('“nothing” needs a known zero: a week, a grid and a depth without figures say that', async t => {
  const said = async (id, more, route = 'cli', opts = {}) => part((await analytics(t, { route, more, ...opts })).frame, id);
  assert.match(await said('week', { 'spend.week': week(steps(8, () => ({}))) }, 'insights'), /CodeMie has no figures for this/);
  assert.match(await said('week', { 'spend.week': week([]) }, 'insights'), /CodeMie has no figures for this/);
  const { frame } = await analytics(t, { more: { 'spend.week': week([]) } });
  await frame.click('an-view', { id: 'week' });
  assert.match(part(frame, 'week'), /CodeMie has no figures for this/, 'as a table too');
  assert.match(await said('week', { 'spend.week': week(steps(8, () => ({ assistants_spent: 0, workflows_spent: 0, datasources_spent: 0, cli_spent: 0 }))) }, 'insights'), /Nothing in the last 7 days/);
  assert.match(await said('week', { 'spend.week': week(steps(8, () => ({ cli_spent: 0 }))) }, 'insights'), /Nothing that CodeMie knows of, but some of its figures are missing/);
  const heat = v => ({ 'ai.activity': ai({ heat: Array.from({ length: 7 }, () => Array(24).fill(v)) }) });
  assert.match(await said('heat', heat(null)), /CodeMie has no figures for this/);
  assert.match(await said('heat', { 'ai.activity': ai({}) }), /CodeMie has no figures for this/);
  assert.match(await said('heat', heat(0)), /Nothing in the last 30 days/);
  const depth = v => ({ 'cli.depth': table([['range'], ['count']], ['1', '2-5'].map(range => ({ range, count: v }))) });
  assert.match(await said('depth', depth(null)), /CodeMie has no figures for this/);
  assert.match(await said('depth', depth(0)), /Nothing in the last 30 days/);
});

test('a list that is known to be empty adds up to zero, one that isn’t there to nothing known', async t => {
  const calls = async mcp => tilesOf((await analytics(t, { more: { mcp } })).frame, 'summary')['MCP calls'];
  const columns = [['mcp_name'], ['total_requests', 'number']];
  assert.match(await calls(table(columns, [])), /^0/);
  assert.match(await calls(table(columns, [], { page: { per_page: 100, total_count: 9, has_more: true } })), /^– No figure/);
  assert.match(await calls({ data: null, meta: null, page: null }), /^– No figure/);
});

test('a report without its rows is no answer, an empty list is “nothing”', async t => {
  const none = { data: null, meta: null, page: null };
  const without = await analytics(t, { more: { budgets: none, 'spend.projects': none, 'spend.models': none, 'assistants.top': none } });
  for (const id of ['budgets', 'where', 'models', 'assistants']) assert.match(part(without.frame, id), /CodeMie has no figures for this/, id);
  const empty = await analytics(t, { more: { budgets: table([], []), 'spend.models': table([['model_name'], ['total_cost_usd', 'currency']], []) } });
  assert.match(part(empty.frame, 'models'), /Nothing in the last 30 days\./);
  assert.match(part(empty.frame, 'budgets'), /CodeMie lists no budget for you/);
  const cli = await analytics(t, { route: 'cli', more: { 'ai.tools': none, 'cli.tools': none } });
  for (const id of ['skills', 'tools']) assert.match(part(cli.frame, id), /CodeMie has no figures for this/, id);
  for (const [route, id, report] of [['ai/people', 'people', 'ai.people'], ['ai/repositories', 'projects', 'ai.projects'], ['ai/sessions', 'sessions', 'ai.sessions'], ['ai/overview', 'net', 'ai.overview']]) {
    const { frame } = await analytics(t, { route, more: { [report]: none } });
    assert.match(part(frame, id), /CodeMie has no figures for this/, route);
  }
});

test('the week’s chart names the series it has no figures for', async t => {
  const { frame } = await analytics(t);
  assert.deepEqual(legendOf(frame, 'week'), ['Assistants', 'Coding agents partly known', 'Other partly known']);
  const gone = await analytics(t, { more: { 'spend.week': week(steps(8, i => ({ assistants_spent: 1, workflows_spent: i ? 1 : 0, datasources_spent: 0 }))) } });
  assert.deepEqual(legendOf(gone.frame, 'week'), ['Assistants', 'Coding agents no figures', 'Other']);
});

test('an hour of the grid without a figure doesn’t look like zero, nor an empty cell of a table', async t => {
  const heat = Array.from({ length: 7 }, (_, y) => Array.from({ length: 24 }, (__, x) => (y ? 1 : x ? 0 : null)));
  const { frame } = await analytics(t, { route: 'cli', more: { 'ai.activity': ai({ heat }) } });
  const cells = frame.doc.querySelectorAll('[data-w=heat] [data-tip]');
  assert.match(cells[0].getAttribute('class'), /none/);
  assert.doesNotMatch(cells[1].getAttribute('class'), /none/);
  assert.match(cells[0].getAttribute('aria-label'), /no figure/);
  const people = await analytics(t, { route: 'ai/people', more: { 'ai.people': ai({ rows: [coder('mira.holt', { top_model: null, last_active: null })], total_count: 1 }) } });
  const [row] = Object.values(rowsOf(people.frame, 'people'));
  assert.deepEqual([row['Top model'], row['Last active']], ['– Not reported', '– Not reported']);
});

test('weekdays or hours the page doesn’t know are an unknown shape, not zeros', async t => {
  t.mock.method(console, 'error', () => {});
  const { frame } = await analytics(t, { route: 'insights', features: { attribution: false }, more: { 'cli.weekdays': table([['weekday'], ['activity_count']], [{ weekday: 'Monday', activity_count: 5 }]), 'cli.hours': table([['hour'], ['activity_count']], [{ hour: 24, activity_count: 5 }]) } });
  await frame.show('analytics', 'cli');
  for (const id of ['weekdays', 'hours']) {
    assert.match(part(frame, id), /in a shape the plugin doesn’t know/, id);
    assert.equal(marksOf(frame, id).length, 0);
  }
});

test('net lines: to the end of the period, whatever “data_as_of” says; no list of days is no zero', async t => {
  const buckets = list => ({ 'ai.overview': overview({ daily_buckets: list }, { data_as_of: '2026-12-18' }) });
  const { frame, text } = await analytics(t, { route: 'ai/overview', more: buckets([{ day: '2026-12-18', net_lines: 310 }]) });
  assert.deepEqual(marksOf(frame, 'net').slice(-5), ['18 Dec: +310 lines', '19 Dec: 0 lines', '20 Dec: 0 lines', '21 Dec: 0 lines', '22 Dec: 0 lines']);
  assert.equal(marksOf(frame, 'net').length, 31);
  assert.doesNotMatch(text, /go up to|18 Dec\./);
  assert.match(part((await analytics(t, { route: 'ai/overview', more: buckets([]) })).frame, 'net'), /No changed lines were reported in the last 30 days/);
  assert.match(part((await analytics(t, { route: 'ai/overview', more: buckets([{ day: '2026-12-18', net_lines: null }]) })).frame, 'net'), /CodeMie has no figures for this/);
  const gap = await analytics(t, { route: 'ai/overview', more: buckets([{ day: '2026-12-18', net_lines: null }, { day: '2026-12-19', net_lines: 4 }]) });
  assert.equal(tilesOf(gap.frame, 'overview')['Net lines'], '+5 120 | Added minus removed, where it was reported');
  // The page stays open over midnight: the new day isn't in this answer.
  t.mock.timers.setTime(Date.UTC(2026, 11, 23, 1));
  await gap.frame.click('an-view', { id: 'net' });
  assert.doesNotMatch(part(gap.frame, 'net'), /23 Dec/);
});

test('a curve of requests that is less than the whole session says so', async t => {
  const { frame } = await analytics(t, { route: 'ai/session/tr-1' });
  assert.match(part(frame, 'tokens'), /less than the whole session/);
  const of = more => analytics(t, { route: 'ai/session/tr-1', more: { 'ai.session': ai({ ...session1, ...more }) } });
  const whole = await of({ input_tokens: 1300, output_tokens: 1200, cache_read_tokens: 500, cache_creation_tokens: 0, cost_usd: 1.5 });
  assert.doesNotMatch(part(whole.frame, 'tokens') + part(whole.frame, 'cost'), /less than/);
  const agents = await of({ events: [...session1.events, { timestamp: '2026-12-20T16:20:00Z', event_type: 'subagent_totals', input_tokens: 5 }] });
  assert.match(part(agents.frame, 'tokens'), /What its agents used is not in here/);
  assert.match(tilesOf(agents.frame, 'session')['Requests to the model'], /^2 \| Without those of its agents$/);
});

// ---------------------------------------------------------------- how they are written
test('tokens are short whatever unit the server names, and percentages don’t round to all or nothing', async () => {
  const { fig, metric, say, show } = await figures();
  const { data } = metrics(['n', 18_250_344, 'number'], ['m', 5, 'currency']);
  assert.equal(say(metric({ data }, 'n', 'tokens')), '18.3M');
  assert.equal(say(metric({ data }, 'n')), '18 250 344'.replaceAll(' ', '\u00a0'));
  assert.equal(say(metric({ data }, 'm', 'tokens')), '$5.00', 'money is money');
  assert.match(show(fig(18_250_344, 'tokens')), /title="18 250 344"/);
  assert.doesNotMatch(show(fig(950, 'tokens')), /title/);
  const percent = (n, partial) => plain(show(fig(n, 'percent', { partial })));
  assert.deepEqual([99.94, 99.96, 100, 0.04, 0].map(n => percent(n)), ['99.9%', 'over 99.9%', '100%', 'under 0.1%', '0%']);
  assert.deepEqual([99.96, 0.04].map(n => percent(n, true)), ['over 99.9%', 'more than 0%']);
  assert.equal(plain(show(fig(0.004, 'money', { partial: true }))), 'more than $0.00');
});

test('an axis of very small money has a different label at each step', async () => {
  const { columns } = await import('../plugins/codemie/ui/charts.js');
  const { fig } = await figures();
  const labels = most => [...columns({ label: 'Money', kind: 'money', series: [{ name: 'Money' }], data: [{ tip: 'Mon', parts: [fig(most, 'money')] }] }).matchAll(/<span style="bottom:[^"]*">([^<]*)</g)].map(m => m[1]);
  assert.deepEqual(labels(0.004), ['$0.000', '$0.001', '$0.002', '$0.003', '$0.004']);
  assert.deepEqual(labels(0.8), ['$0.00', '$0.20', '$0.40', '$0.60', '$0.80']);
  assert.deepEqual(labels(8), ['$0', '$2', '$4', '$6', '$8']);
});

test('text a person reads is never “undefined” or a number’s insides', async t => {
  for (const route of ['insights', 'cli', 'ai/overview', 'ai/people', 'ai/repositories', 'ai/sessions', 'ai/session/tr-1', 'ai/person/u-1']) {
    const { html } = await analytics(t, { route });
    assert.doesNotMatch(words(html), /null|undefined|NaN|\[object/, route);
  }
});
