// What the analytics pages ask for and when, who may filter by what, and what stands on screen while
// an answer is on its way, late, failed or empty.
import test from 'node:test';
import assert from 'node:assert/strict';
import { S } from '../plugins/codemie/ui/kit.js';
import { fakeCodemie } from './helpers/fake-codemie.mjs';
import { openFrame, settle } from './helpers/fake-frame.mjs';
import { analytics, asked, calm, last, marksOf, part, tilesOf, wait, words } from './helpers/analytics-page.mjs';
import { ai, coder, kpis, metrics, overview, refuse, reports, sessions, table } from './helpers/codemie-reports.mjs';

process.env.TZ = 'UTC';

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
  await all.frame.type('an-look', 'da');
  await wait(300);
  await settle();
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
  await frame.show('analytics', 'insights');
  assert.equal(codemie.asked('analytics.get').length, 4, 'the rest waits');
  assert.ok(!order.includes('savings.routing'));
  // The user scrolled: only the routing is in view now.
  for (const el of frame.doc.querySelectorAll('[data-w]')) el.getBoundingClientRect = () => (el.dataset.w === 'routing' ? { top: 10, bottom: 300 } : { top: -900, bottom: -600 });
  frame.doc.hidden = true;
  gates[0].release();
  await settle();
  assert.equal(codemie.asked('analytics.get').length, 4, 'nothing while hidden');
  frame.doc.hidden = false;
  frame.doc.fire('visibilitychange', frame.doc.body);
  await settle();
  assert.equal(codemie.asked('analytics.get')[4].report, 'savings.routing');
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
      'spend.models': () => (down ? refuse('server', 'the ledger is being counted') : reports()['spend.models']),
      'assistants.top': () => refuse('permission'), 'savings.routing': () => refuse('unavailable'), 'spend.week': () => refuse('slow'),
    },
  });
  assert.match(part(frame, 'models'), /CodeMie had a problem[\s\S]*Try again/);
  assert.match(part(frame, 'models'), /the ledger is being counted\./, 'why, in the words that came with it');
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
  assert.match(part(frame, 'cli-summary'), /This is what was read before/);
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
  assert.match(part(frame, 'cli-summary'), /still working on this\. A long period can take a minute or two\./);
  held.release();
  await settle();
  assert.match(part(frame, 'cli-summary'), /Sessions 40/);
});

// ---------------------------------------------------------------- AI Attribution, which can take minutes
const QUICKER = /A shorter period or one project is quicker\./;
/** The frame with AI Attribution's figures on their way, for as long as `release()` isn't called; `first()` lets only
 *  the one go that was asked for first. */
async function long(t, role = 'admin') {
  const { frame, codemie } = await analytics(t, { role, route: 'insights', isStill: true });
  const { call } = codemie;
  const waits = [];
  let isOver = false;
  codemie.call = async (op, args) => { const got = await call(op, args); if (!isOver && /^ai\.(?!session$|frameworks$)/.test(args?.report)) await new Promise(done => { waits.push(done); }); return got; };
  await frame.show('analytics', 'ai/overview');
  await settle();
  return { frame, codemie, first: async () => { waits.shift()(); await settle(); }, release: async () => { isOver = true; for (const done of waits.splice(0)) done(); await settle(); }, count: () => asked(codemie, 'ai.overview').length };
}
test('a report of AI Attribution takes long: it says for how long, that one may leave, and what is quicker', async t => {
  const { frame, release } = await long(t);
  // The page was left before it had said so. The time goes on meanwhile.
  await frame.show('assistants');
  t.mock.timers.tick(6000);
  await frame.show('analytics', 'ai/overview');
  t.mock.timers.tick(3900);
  await settle();
  assert.match(part(frame, 'overview'), /Loading/);
  t.mock.timers.tick(100);
  await settle();
  assert.match(part(frame, 'overview'), /still working on this\. It can take several minutes, and you can go to another page meanwhile\. A shorter/);
  assert.match(part(frame, 'overview'), QUICKER);
  await release();
  assert.doesNotMatch(part(frame, 'overview'), /still working|Loading/);
});
test('it took too long: the same hint, also beside older figures; other reports keep their words', async t => {
  let down = true;
  const slow = () => refuse('slow');
  const { frame, codemie } = await analytics(t, { route: 'ai/overview', more: { 'ai.overview': () => (down ? slow() : reports()['ai.overview']), 'cli.agents': slow, 'ai.session': slow } });
  assert.match(part(frame, 'overview'), /CodeMie takes too long to answer.*A shorter period or one project is quicker\. Try again/);
  codemie.fail('analytics.get', 'offline');
  await frame.click('an-again', { w: 'overview' });
  assert.match(part(frame, 'overview'), /Can’t reach.*Check your network or VPN/, 'for another reason it says that one');
  codemie.heal('analytics.get');
  down = false;
  await frame.click('an-again', { w: 'overview' });
  down = true;
  await frame.click('an-refresh');
  assert.match(part(frame, 'overview'), /CodeMie takes too long to answer\. A shorter period or one project is quicker\. This is what was read before\./);
  await frame.show('analytics', 'cli');
  await settle();
  assert.match(part(frame, 'agents'), /CodeMie takes too long to answer It may be busy\. Try again in a moment\./);
  await frame.show('analytics', 'ai/session/tr-1');
  await settle();
  assert.match(words(frame.html()), /CodeMie takes too long to answer It may be busy\./, 'one session has no period');
  assert.doesNotMatch(words(frame.html()), QUICKER);
});
test('it comes while the user is on another page or tab: it is there when they are back, and nothing is asked twice', async t => {
  for (const away of [['assistants'], ['analytics', 'cli'], null]) {
    const { frame, codemie, release, count } = await long(t);
    assert.equal(count(), 1);
    const leave = async () => { if (away) await frame.show(...away); else await frame.hide(); await settle(); };
    // Away and back while it is on its way, ...
    await leave();
    await frame.show('analytics', 'ai/overview');
    await settle();
    assert.equal(count(), 1, `${away}, while it runs`);
    // ... and it comes while they are away.
    await leave();
    await release();
    const before = codemie.asked('analytics.get').length;
    await frame.show('analytics', 'ai/overview');
    assert.doesNotMatch(part(frame, 'overview'), /Loading/, `${away}`);
    await settle();
    assert.deepEqual([count(), codemie.asked('analytics.get').length], [1, before], `${away}, after it came`);
  }
});
test('it came while the filter was another one: it is there with the filter before', async t => {
  const { frame, release, count } = await long(t);
  await frame.change('an-period', 'last_7_days');
  await calm(t);
  await release();
  assert.equal(count(), 2);
  await frame.change('an-period', 'last_30_days');
  await settle();
  assert.equal(count(), 2);
  assert.doesNotMatch(part(frame, 'overview'), /Loading/);
});
test('it failed while the filter was another one: with the filter before it is asked for again, by itself', async t => {
  const { frame, codemie } = await analytics(t, { route: 'ai/overview', isStill: true });
  const held = codemie.hold('analytics.get');
  await frame.change('an-period', 'last_60_days');
  await calm(t);
  await frame.change('an-period', 'last_30_days');
  codemie.fail('analytics.get', 'slow');
  held.release();
  await settle();
  codemie.heal('analytics.get');
  await frame.change('an-period', 'last_60_days');
  await calm(t);
  assert.equal(asked(codemie, 'ai.overview').filter(a => a.filters.period === 'last_60_days').length, 2);
  assert.doesNotMatch(part(frame, 'overview'), /too long/);
});
test('a shorter period doesn’t wait for the reports that were asked for before; the seventh does, and says so', async t => {
  const { frame, codemie, first, release } = await long(t);
  for (const tab of ['people', 'repositories', 'sessions']) await frame.show('analytics', `ai/${tab}`);
  const choose = async period => { await frame.change('an-period', period); await calm(t); };
  const open = () => asked(codemie, 'ai.sessions').map(a => a.filters.period);
  await choose('last_7_days');
  await choose('last_60_days');
  assert.deepEqual(open(), ['last_30_days', 'last_7_days', 'last_60_days']);
  assert.match(part(frame, 'sessions'), /Loading/, 'the sixth');
  await choose('last_24_hours');
  const WAITS = /Waiting for the reports you asked for before\. CodeMie is still working on them\./;
  assert.match(part(frame, 'sessions'), WAITS);
  // One session is quick, and everything else goes on.
  await frame.show('analytics', 'ai/session/tr-1');
  await settle();
  assert.doesNotMatch(words(frame.html()), /Loading|Waiting/);
  await frame.show('chat', 'ch-1');
  await frame.write('And winter?');
  await frame.key('Enter');
  assert.equal(codemie.asked('chat.send').length, 1);
  await frame.show('analytics', 'ai/sessions');
  assert.match(part(frame, 'sessions'), WAITS);
  // The next place is for what is wanted now.
  await choose('last_year');
  assert.match(part(frame, 'sessions'), WAITS);
  assert.equal(open().length, 3);
  await first();
  assert.deepEqual(open().slice(3), ['last_year']);
  assert.match(part(frame, 'sessions'), /Loading/);
  await release();
  assert.doesNotMatch(part(frame, 'sessions'), /Loading|Waiting/);
});
test('ten quick ticks in a list ask for the long reports once: a second after the last one, or when the list closes', async t => {
  const { frame, codemie, release } = await long(t, 'project_admin');
  await frame.show('analytics', 'cli');
  const count = report => asked(codemie, report).length;
  await frame.click('an-choose', { kind: 'projects' });
  for (let i = 0; i < 10; i += 1) {
    await frame.click('an-toggle', { id: ['harbor', 'lantern'][i % 2] });
    t.mock.timers.tick(900);
    await settle();
  }
  assert.deepEqual([count('ai.activity'), count('ai.tools')], [1, 1]);
  assert.equal(count('cli.agents'), 4, 'the others go on as before: once for each choice');
  t.mock.timers.tick(100);
  await settle();
  assert.deepEqual([count('ai.activity'), count('ai.tools')], [2, 2]);
  assert.deepEqual(last(codemie, 'ai.activity').filters.projects, ['harbor', 'lantern'], 'what is chosen now');
  await frame.click('an-toggle', { id: 'harbor' });
  assert.equal(count('ai.activity'), 2);
  await frame.key('Escape');
  await settle();
  assert.equal(count('ai.activity'), 3);
  await release();
  // Another page doesn't wait.
  await frame.change('an-period', 'last_7_days');
  await frame.show('analytics', 'ai/people');
  assert.equal(last(codemie, 'ai.people').filters.period, 'last_7_days');
  // Who leaves before the second is over asks for nothing any more.
  const { length } = codemie.asked('analytics.get');
  await frame.change('an-period', 'last_60_days');
  await frame.hide();
  await calm(t);
  assert.equal(codemie.asked('analytics.get').length, length);
});
test('six long reports at once, also when the page needs more', async t => {
  const rows = page => Array.from({ length: 100 }, (_, i) => coder(`p${page}-${i}`));
  const { frame, codemie } = await analytics(t, { route: 'ai/people', more: { 'ai.people': ({ page = 0 }) => ai({ rows: rows(page), total_count: 900 }) } });
  for (let i = 0; i < 28; i += 1) await frame.click('an-more', { w: 'people' });
  const before = asked(codemie, 'ai.people').length;
  assert.ok(before > 6);
  const gates = Array.from({ length: 6 }, () => codemie.hold('analytics.get'));
  await frame.click('an-refresh');
  assert.equal(asked(codemie, 'ai.people').length, before + 6);
  for (const g of gates) g.release();
  await settle();
  assert.equal(asked(codemie, 'ai.people').length, before * 2);
});
test('the figures of the other tabs don’t wait for those that take minutes', async t => {
  const { frame, codemie, release, count } = await long(t);
  for (const period of ['last_7_days', 'last_60_days', 'last_24_hours', 'last_year']) { await frame.change('an-period', period); await calm(t); }
  assert.equal(count(), 5);
  const before = codemie.asked('analytics.get').length;
  const gates = Array.from({ length: 5 }, () => codemie.hold('analytics.get'));
  await frame.show('analytics', 'cli');
  assert.equal(codemie.asked('analytics.get').length - before, 5, 'four, and the sixth long one beside them');
  for (const id of ['heat', 'who']) assert.match(part(frame, id), /Loading/, id);
  assert.match(part(frame, 'skills'), /Waiting for the reports/);
  for (const g of gates) g.release();
  await settle();
  assert.match(part(frame, 'cli-summary'), /Sessions 40/);
  assert.ok(asked(codemie, 'cli.agents').length > 0);
  await release();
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

test('“Try again” shows that it works and keeps the keyboard’s place, also when the page opens again', async t => {
  let down = true;
  const { frame, codemie } = await analytics(t, { route: 'cli', more: { 'cli.agents': () => (down ? refuse('slow') : reports()['cli.agents']) } });
  assert.match(part(frame, 'agents'), /too long[\s\S]*Try again/);
  let held = codemie.hold('analytics.get');
  await frame.click('an-again', { w: 'agents' });
  assert.match(part(frame, 'agents'), /Loading/);
  assert.doesNotMatch(part(frame, 'agents'), /too long|Try again/);
  const { activeElement } = frame.doc;
  assert.equal(activeElement.dataset.w, 'agents');
  assert.ok(activeElement.matches('.an-part'), 'the part itself, not the link that went');
  held.release();
  await settle();
  assert.match(part(frame, 'agents'), /Try again/);
  await frame.hide();
  down = false;
  held = codemie.hold('analytics.get');
  await frame.show('analytics', 'cli');
  assert.match(part(frame, 'agents'), /Loading/, 'asked again by itself');
  held.release();
  await settle();
  assert.match(part(frame, 'agents'), /Shell helper/);
});

test('old figures whose new reading failed: “Try again” takes the note away while it reads', async t => {
  const { frame, codemie } = await analytics(t, { route: 'cli' });
  codemie.fail('analytics.get', 'offline');
  await frame.click('an-refresh');
  assert.match(part(frame, 'agents'), /This is what was read before/);
  codemie.heal('analytics.get');
  const held = codemie.hold('analytics.get');
  await frame.click('an-again', { w: 'agents' });
  assert.doesNotMatch(part(frame, 'agents'), /This is what was read before/);
  assert.match(part(frame, 'agents'), /Shell helper/);
  held.release();
  await settle();
});

test('a second report of a part: on its way, failed, and on its way again', async t => {
  let down = true;
  const { frame, codemie } = await analytics(t, { more: { mcp: () => (down ? refuse('server') : reports().mcp) } });
  assert.match(tilesOf(frame, 'summary')['MCP calls'], /couldn’t be read/);
  down = false;
  const gates = [1, 2, 3, 4].map(() => codemie.hold('analytics.get'));
  await frame.click('an-refresh');
  assert.doesNotMatch(tilesOf(frame, 'summary')['MCP calls'], /couldn’t be read/);
  for (const g of gates) g.release();
  await settle();
  assert.match(tilesOf(frame, 'summary')['MCP calls'], /^1 234/);
});

test('a second report or a later page that couldn’t be read again is told too', async t => {
  let down = false;
  const { frame } = await analytics(t, { more: { mcp: () => (down ? refuse('server') : reports().mcp) } });
  assert.doesNotMatch(part(frame, 'summary'), /couldn’t be read/);
  down = true;
  await frame.click('an-refresh');
  await settle();
  assert.match(part(frame, 'summary'), /Some of this is what was read before[\s\S]*Try again/);
  assert.match(tilesOf(frame, 'summary')['MCP calls'], /^1 234/);
  down = false;
  await frame.click('an-again', { w: 'summary' });
  await settle();
  assert.doesNotMatch(part(frame, 'summary'), /couldn’t be read/);
});

test('another question: no old figures under its words, and the one before comes back at once', async t => {
  const { frame, codemie } = await analytics(t, { route: 'ai/overview', isStill: true });
  assert.equal(marksOf(frame, 'net').length, 31);
  const held = codemie.hold('analytics.get');
  await frame.change('an-period', 'last_60_days');
  for (const id of ['overview', 'net']) assert.match(part(frame, id), /Loading/, id);
  await calm(t);
  for (const id of ['overview', 'net']) assert.match(part(frame, id), /Loading/, id);
  assert.equal(marksOf(frame, 'net').length, 0, 'no days are made up');
  held.release();
  await settle();
  assert.equal(marksOf(frame, 'net').length, 61);
  const before = asked(codemie, 'ai.overview').length;
  await frame.change('an-period', 'last_30_days');
  assert.equal(marksOf(frame, 'net').length, 31);
  assert.equal(asked(codemie, 'ai.overview').length, before, 'it was asked a moment ago');
  codemie.hold('analytics.get');
  await frame.click('an-choose', { kind: 'projects' });
  await frame.click('an-toggle', { id: 'harbor' });
  assert.match(part(frame, 'overview'), /Loading/);
});

test('answers nobody needs are kept for a while only: thirty of them', async t => {
  const { frame } = await analytics(t, { route: 'ai/overview', isStill: true });
  for (let i = 1; i <= 28; i += 1) {
    await frame.change('an-period', 'own');
    await frame.change('an-date', `2026-11-${String(i).padStart(2, '0')}`, { id: 'from' });
    await calm(t);
  }
  assert.ok(S.analytics.reports.answers.size <= 34, `${S.analytics.reports.answers.size} answers`);
  assert.match(part(frame, 'overview'), /Net lines/);
});

// ---------------------------------------------------------------- the keyboard's place
test('the last “Show more” and a name that filters: the focus goes somewhere sensible', async t => {
  const { frame } = await analytics(t, { route: 'cli' });
  await frame.click('an-more', { w: 'tools' });
  assert.equal(frame.doc.querySelectorAll('[data-w=tools] .an-bars li').length, 12);
  assert.ok(frame.doc.activeElement.matches('.an-part'));
  assert.equal(frame.doc.activeElement.dataset.w, 'tools');
  await frame.click('an-refresh');
  assert.equal(frame.doc.activeElement.dataset.act, 'an-refresh', 'only once');
  await frame.show('analytics', 'insights');
  await frame.click('an-only', { name: 'lantern' });
  assert.equal(frame.doc.activeElement.dataset.kind, 'projects');
  await frame.click('an-pick-by', { id: 'people' });
  await frame.click('an-only', { name: 'dana@example.com' });
  assert.equal(frame.doc.activeElement.dataset.kind, 'people');
});

// ---------------------------------------------------------------- who sees what, and in which period
test('an auditor sees what an admin sees; for a role the page doesn’t know it claims nothing', async t => {
  const { frame, codemie, text } = await analytics(t, { role: 'auditor' });
  assert.match(text, /You see everyone’s usage/);
  assert.match(text, /People with spending/);
  await frame.click('an-choose', { kind: 'projects' });
  await frame.type('an-look', 'orch');
  await wait(300);
  await settle();
  assert.match(frame.menu(), /Orchard/);
  await frame.key('Escape');
  await frame.click('an-choose', { kind: 'people' });
  assert.equal(codemie.asked('analytics.people').length, 0);
  assert.match(frame.menu(), /two letters/);
  await frame.key('Escape');

  const odd = await analytics(t, { role: 'steward' });
  assert.doesNotMatch(odd.text, /You see |your own usage|everyone’s/i);
  assert.equal(odd.frame.doc.querySelectorAll('.an-sees').length, 0);
});

test('sessions without a project: an admin and an auditor are told there are none, others that they can’t see them', async t => {
  const stray = async role => {
    const { frame, codemie } = await analytics(t, { role, route: 'ai/repositories', more: { 'ai.sessions': sessions([]) } });
    await frame.click('an-open', { none: 'project' });
    await frame.click('an-open', { none: 'repository' });
    const { project, repository } = last(codemie, 'ai.sessions');
    assert.deepEqual([project, repository], [null, null], role);
    return part(frame, 'sessions-in');
  };
  for (const role of ['admin', 'auditor']) assert.match(await stray(role), /Nothing in the last 30 days\./, role);
  for (const role of ['member', 'project_admin']) assert.match(await stray(role), /only to admins and auditors/, role);
});

test('the people menu: an admin types two letters first, and an old answer isn’t one to a new search', async t => {
  const { frame, codemie } = await analytics(t);
  codemie.data.people = Array.from({ length: 50 }, (_, i) => ({ id: `u-${i}`, name: `Dana ${i}`, email: null }));
  await frame.click('an-choose', { kind: 'people' });
  assert.match(frame.menu(), /Type two letters or more/);
  assert.doesNotMatch(frame.menu(), /Nobody/);
  await frame.type('an-look', 'd');
  await wait(300);
  await settle();
  assert.equal(codemie.asked('analytics.people').length, 0, 'an empty or one-letter search can be the whole company');
  await frame.type('an-look', 'da');
  await wait(300);
  await settle();
  assert.equal(codemie.asked('analytics.people').length, 1);
  assert.match(frame.menu(), /Dana 7/);
  assert.match(words(frame.menu()), /The first 50\. Type more of the name/, 'the list may go on');
  await frame.type('an-look', 'mira');
  assert.doesNotMatch(frame.menu(), /Dana 7/, 'found by the search before');
  await wait(300);
  await settle();
  assert.match(frame.menu(), /No person matches\./);
  await frame.type('an-look', 'm');
  assert.match(frame.menu(), /two letters/);
  await frame.key('Escape');
  await frame.click('an-choose', { kind: 'projects' });
  await frame.click('an-toggle', { id: 'harbor' });
  await frame.key('Escape');
  await frame.click('an-choose', { kind: 'people' });
  await frame.type('an-look', 'zz');
  await wait(300);
  await settle();
  assert.match(frame.menu(), /No person matches in the projects you chose\./);
});

test('the people menu with own dates says which days its list covers', async t => {
  const { frame, codemie } = await analytics(t, { role: 'project_admin' });
  await frame.click('an-choose', { kind: 'people' });
  assert.equal(codemie.asked('analytics.people').at(-1).period, 'last_30_days');
  assert.match(words(frame.menu()), /Active in the last 30 days/);
  await frame.key('Escape');
  await frame.change('an-period', 'own');
  await frame.change('an-date', '2026-11-01', { id: 'from' });
  await frame.change('an-date', '2026-11-20', { id: 'to' });
  codemie.data.people = [];
  await frame.click('an-choose', { kind: 'people' });
  assert.equal(codemie.asked('analytics.people').at(-1).period, 'last_60_days', 'the shortest period that holds the chosen days');
  assert.match(words(frame.menu()), /Nobody was active in the last 60 days/);
  assert.doesNotMatch(frame.menu(), /in this period/);
});

test('the people menu with projects chosen says so, whether it is empty or not', async t => {
  const { frame, codemie } = await analytics(t, { role: 'project_admin' });
  await frame.click('an-choose', { kind: 'projects' });
  await frame.click('an-toggle', { id: 'harbor' });
  await frame.key('Escape');
  await frame.click('an-choose', { kind: 'people' });
  assert.deepEqual(codemie.asked('analytics.people').at(-1).projects, ['harbor']);
  assert.match(words(frame.menu()), /Active in the projects you chose in the last 30 days\./);
  await frame.key('Escape');
  codemie.data.people = [];
  await frame.click('an-choose', { kind: 'people' });
  assert.match(words(frame.menu()), /Nobody was active in the projects you chose in the last 30 days\./);
});

test('own dates over 90 days: AI Attribution names the days it covers, everywhere', async t => {
  const none = { 'ai.tools': ai({ skills_invoked: [] }), 'ai.sessions': sessions([]), 'ai.overview': overview({ kpis: kpis({ total_sessions: 0 }), daily_buckets: [] }) };
  const { frame } = await analytics(t, { route: 'cli', more: none, isStill: true });
  await frame.change('an-period', 'own');
  await frame.change('an-date', '2026-01-05', { id: 'from' });
  await frame.change('an-date', '2026-11-30', { id: 'to' });
  await calm(t);
  // Ninety days that end with 30 Nov.
  assert.match(part(frame, 'heat'), /from 2 Sep to 30 Nov/);
  assert.match(part(frame, 'skills'), /ten at most, from 2 Sep to 30 Nov[\s\S]*Nothing from 2 Sep to 30 Nov/);
  assert.match(part(frame, 'agents'), /Shell helper/);
  const text = words(await frame.show('analytics', 'ai/overview'));
  assert.match(text, /You see 2 Sep to 30 Nov/);
  assert.match(text, /No coding sessions from 2 Sep to 30 Nov/);
  assert.doesNotMatch(text, /5 Jan/);
  assert.match(words(await frame.show('analytics', 'ai/sessions')), /Nothing from 2 Sep to 30 Nov/);
  await frame.change('an-date', '', { id: 'to' });
  await calm(t);
  assert.match(words(frame.html()), /Nothing since 23 Sep/);
  await frame.change('an-period', 'last_year');
  await calm(t);
  assert.match(words(frame.html()), /Nothing in the last 90 days/);
});

test('“Own dates” begins with the days that were on screen, a year too', async t => {
  const { frame, codemie } = await analytics(t);
  await frame.change('an-period', 'last_year');
  await frame.change('an-period', 'own');
  assert.deepEqual(last(codemie, 'summary').filters, { from: '2025-12-22' });
});

test('an end that is still to come isn’t told as covered', async t => {
  const empty = metrics(['unique_sessions', 0]);
  const { frame } = await analytics(t, { route: 'cli', more: { 'cli.summary': empty } });
  await frame.change('an-period', 'own');
  await frame.change('an-date', '2026-12-01', { id: 'from' });
  await frame.change('an-date', '2027-01-15', { id: 'to' });
  assert.match(words(frame.html()), /No coding sessions since 1 Dec/);
});

test('“nothing” says when filters, a framework or a search narrowed it', async t => {
  const { frame } = await analytics(t, { route: 'cli', more: { 'cli.agents': table([['client_name'], ['total_usage']], []), 'cli.summary': metrics(['unique_sessions', 0]), 'ai.sessions': sessions([]) } });
  assert.match(part(frame, 'agents'), /Nothing in the last 30 days\. /);
  await frame.click('an-choose', { kind: 'projects' });
  await frame.click('an-toggle', { id: 'harbor' });
  await frame.key('Escape');
  assert.match(part(frame, 'agents'), /Nothing in the last 30 days with these filters\./);
  assert.match(words(frame.html()), /No coding sessions in the last 30 days with these filters\./);
  await frame.click('an-clear');
  await frame.show('analytics', 'ai/sessions');
  await frame.change('an-framework', 'Tide charts');
  assert.match(part(frame, 'sessions'), /No session with Tide charts in the last 30 days/);
  await frame.type('an-find', 'gull', { w: 'sessions' });
  await wait(350);
  await settle();
  assert.match(part(frame, 'sessions'), /No session with Tide charts matches in the last 30 days/);
});

test('people without a count: a full page may not be the last', async t => {
  const rows = (page, n) => Array.from({ length: n }, (_, i) => coder(`p${page}-${i}`));
  const { frame, codemie } = await analytics(t, { route: 'ai/people', more: { 'ai.people': ({ page = 0 }) => ai({ rows: page ? rows(page, 3) : rows(0, 100), total_count: null }) } });
  assert.match(part(frame, 'people'), /25 of the first 100/);
  await frame.type('an-find', 'nobody', { w: 'people' });
  assert.match(part(frame, 'people'), /No person matches\.[\s\S]*None of the first 100/);
  await frame.type('an-find', '', { w: 'people' });
  for (let i = 0; i < 3; i += 1) await frame.click('an-more', { w: 'people' });
  assert.match(part(frame, 'people'), /100, and there may be more/, 'nobody knows yet');
  await frame.click('an-more', { w: 'people' });
  assert.equal(last(codemie, 'ai.people').page, 1);
  assert.match(part(frame, 'people'), /103 of 103/);

  const whole = await analytics(t, { route: 'ai/people', more: { 'ai.people': ({ page = 0 }) => ai({ rows: page ? [] : rows(0, 100), total_count: null }) } });
  for (let i = 0; i < 4; i += 1) await whole.frame.click('an-more', { w: 'people' });
  assert.match(part(whole.frame, 'people'), /100 of 100/, 'there were no more');
  assert.equal(whole.frame.doc.querySelectorAll('[data-w=people] .an-foot button').length, 0);
});

test('only the Insights feature is off: what hangs on it in CLI Insights says so and isn’t asked for', async t => {
  const { frame, codemie, text } = await analytics(t, { route: 'cli', features: { insights: false } });
  for (const id of ['cli-summary', 'agents', 'tools']) {
    assert.match(part(frame, id), /This is turned off/, id);
    assert.doesNotMatch(part(frame, id), /Try again|account can’t open/, id);
  }
  for (const report of ['cli.summary', 'cli.agents', 'cli.tools']) assert.equal(asked(codemie, report).length, 0, report);
  assert.ok(marksOf(frame, 'heat').length);
  assert.ok(part(frame, 'depth').includes('51-100'));
  assert.doesNotMatch(text, /No coding sessions/);
  await frame.click('an-refresh');
  assert.equal(asked(codemie, 'cli.summary').length, 0);
  await frame.show('analytics', 'ai/overview');
  await frame.click('an-choose', { kind: 'people' });
  assert.match(frame.menu(), /turned off/);
  assert.equal(codemie.asked('analytics.people').length, 0);
});
