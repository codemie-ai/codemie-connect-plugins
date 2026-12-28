// Analytics → Insights → Your budgets: the user's own side by side, the projects behind one line. The
// rows are as CodeMie sends them; the kind of a budget is only in brackets after its name.
import test from 'node:test';
import assert from 'node:assert/strict';
import { budget } from './helpers/fake-codemie.mjs';
import { settle } from './helpers/fake-frame.mjs';
import { analytics, part, plain, rowsOf, tilesOf, words } from './helpers/analytics-page.mjs';
import { metrics, reports } from './helpers/codemie-reports.mjs';

process.env.TZ = 'UTC';
const STAR = '* (not all known)';
const partial = { spend_partial: true };
/** A limit that a whole project shares: `total` is everybody's share of it, the spending the user's own. */
const shared = (name, total, limit = 1000, more = {}) => budget(name, 0, limit, { is_shared_limit: true, total, ...partial, ...more });
const three = (who, totals) => ['', ' (cli)', ' (premium)'].map((kind, i) => shared(who + kind, totals[i]));
const OWN = [budget('mira.holt', 1.5, 150), budget('mira.holt (cli)', 0, 50, partial), budget('mira.holt (premium)', 0.4, 20)];

const report = rows => ({ data: { columns: [], rows }, meta: {}, page: null });
async function open(t, rows) {
  const { frame, codemie } = await analytics(t, { more: { budgets: report(rows) } });
  const all = selector => frame.doc.querySelectorAll(`[data-w=budgets] ${selector}`);
  return {
    frame, codemie, all, text: () => part(frame, 'budgets'),
    own: () => all('.an-own section').map(el => plain(el.innerHTML)),
    /** The line the projects are folded into, '' without one. */
    line: () => all('[data-act=an-fold]').map(el => plain(el.innerHTML)).join(),
    isOpen: () => all('[data-act=an-fold]')[0].getAttribute('aria-expanded') === 'true',
    rows: () => rowsOf(frame, 'budgets'),
    sub: () => plain(frame.doc.querySelectorAll('.an-head p')[0].innerHTML),
    meters: () => all('[role=meter]').map(m => `${m.getAttribute('aria-label')}: ${m.getAttribute('aria-valuetext')} [${m.getAttribute('aria-valuenow')}]`.replaceAll('\u00a0', ' ')),
  };
}

// ---------------------------------------------------------------- the user's own
test('the user’s own budgets: what is spent of the limit, what is left, and each bar in words', async t => {
  const page = await open(t, [budget('mira.holt (premium)', 0.4, 20), budget('mira.holt', 41.2, 150), budget('mira.holt (cli)', 10, 50)]);
  assert.deepEqual(page.own(), ['Platform $41.20 of $150.00 $108.80 left 27.5%', 'CLI $10.00 of $50.00 $40.00 left 20%', 'Premium models $0.40 of $20.00 $19.60 left 2%']);
  assert.deepEqual(page.meters(), [
    'Your Platform budget: $41.20 of $150.00, 27.5% used [27]', 'Your CLI budget: $10.00 of $50.00, 20% used [20]', 'Your Premium models budget: $0.40 of $20.00, 2% used [2]',
  ]);
  assert.equal(page.line(), '', 'without a project there is no line for them');
  assert.equal(page.all('.an-near').length + page.all('.an-over').length + page.all('.an-star').length, 0);
});

test('a part of the spending has a quiet mark, told once under it: no “at least”, and no warning', async t => {
  const page = await open(t, [budget('mira.holt', 118, 150, partial), budget('mira.holt (cli)', 0, 50, partial), budget('mira.holt (premium)', 0, 20)]);
  assert.deepEqual(page.own(), [`Platform $118.00 ${STAR} of $150.00 $32.00 left 78.7%`, `CLI $0.00 ${STAR} of $50.00 $50.00 left 0%`, 'Premium models $0.00 of $20.00 $20.00 left 0%']);
  assert.doesNotMatch(page.text(), /at least|may be past|isn’t known/);
  assert.equal(page.text().match(/CodeMie doesn’t know all of this spending yet/g).length, 1);
  assert.equal(page.all('svg').length, 0);
  assert.match(page.meters()[0], /at least \$118\.00 of \$150\.00, 78\.7% used/, 'its bar says it in words');
  assert.doesNotMatch((await open(t, [budget('mira.holt', 0, 20)])).text(), /doesn’t know all/);
});

test('from 80% a budget says that it is near its limit, from 100% that it reached it or is over', async t => {
  const page = await open(t, [budget('mira.holt', 79.9, 100), budget('mira.holt (cli)', 80, 100), budget('mira.holt (premium)', 100, 100), budget('mira.holt (images)', 104.5, 100)]);
  assert.deepEqual(page.own(), [
    'Platform $79.90 of $100.00 $20.10 left 79.9%', 'CLI $80.00 of $100.00 Near the limit, $20.00 left 80%',
    'Premium models $100.00 of $100.00 Limit reached 100%', 'Images $104.50 of $100.00 Over the limit by $4.50 104.5%',
  ]);
  assert.deepEqual([page.all('.an-near').length, page.all('.an-over').length, page.all('.an-own svg').length], [1, 2, 3]);
  assert.match(page.meters()[1], /80% used, near the limit \[80\]/);
  assert.match(page.meters()[3], /104\.5% used, over the limit \[100\]/);
});

test('no limit, a limit of 0, and spending or a limit nobody knows', async t => {
  const page = await open(t, [
    budget('mira.holt', 12, null, { total: null }), budget('mira.holt (cli)', 0, 0, { total: null }), budget('mira.holt (premium)', null, 20, { total: null, spend_unavailable: true }),
    budget('mira.holt (images)', 3, 0, { total: null }), budget('mira.holt (video)', 4, 'N/A', { total: null }), budget('mira.holt (zeros)', null, 20, { total: 0, spend_unavailable: true }),
  ]);
  assert.deepEqual(page.own(), [
    'Platform $12.00 spent No limit', 'CLI $0.00 of $0.00 Nothing can be spent here', 'Premium models – No figure from CodeMie of $20.00 How much is used isn’t known',
    'Images $3.00 of $0.00 Over the limit by $3.00', 'Video $4.00 of – The limit isn’t known How much is left isn’t known', 'Zeros – No figure from CodeMie of $20.00 How much is used isn’t known',
  ]);
  assert.deepEqual(page.meters(), ['Your CLI budget: $0.00 of $0.00 [0]', 'Your Images budget: $3.00 of $0.00, over the limit [100]'], 'a bar needs a share');
});

// ---------------------------------------------------------------- the projects
test('the projects are one line until it is opened, and it stays open when the page is drawn again', async t => {
  const page = await open(t, [...OWN, ...three('harbor', [0, 0, 0]), ...three('lantern', [0, 0, 0]), ...three('orchard', [0, 0, 0])]);
  assert.equal(page.line(), '3 projects , nothing spent yet');
  assert.equal(page.all('.an-star').length, 1, 'only the user’s own CLI');
  const button = page.all('[data-act=an-fold]')[0];
  assert.deepEqual([button.tagName, button.getAttribute('type'), button.getAttribute('aria-expanded')], ['BUTTON', 'button', 'false']);
  assert.deepEqual(page.rows(), {});
  await page.frame.click('an-fold');
  assert.equal(page.isOpen(), true);
  const zero = { Platform: '0% of $1 000.00', CLI: '0% of $1 000.00', Premium: '0% of $1 000.00' };
  assert.deepEqual(page.rows(), { Harbor: zero, lantern: zero, orchard: zero });
  assert.equal(page.text().match(/A project’s limits are shared: each bar shows what everyone in it has used/g).length, 1);
  assert.doesNotMatch(page.text(), /at least|You \$/);
  assert.equal(page.meters().at(-1), 'orchard, Premium: 0% used by everyone [0]');
  await page.frame.click('an-refresh');
  await page.frame.change('an-period', 'last_year');
  await settle();
  assert.equal(page.isOpen(), true, 'after other figures came');
  await page.frame.show('analytics', 'cli');
  await page.frame.show('analytics', 'insights');
  assert.equal(page.isOpen(), true, 'and from another tab');
  await page.frame.click('an-fold');
  assert.equal(page.isOpen(), false);
  assert.deepEqual(page.rows(), {});
});

test('the line says the highest share that is known, and what isn’t known isn’t called nothing', async t => {
  const line = async rows => (await open(t, rows)).line().replace(' ,', ',');
  assert.equal(await line(three('harbor', [12, 42.04, 3])), '1 project, highest at 42% of CLI in Harbor');
  assert.equal(await line([...three('harbor', [12, 42, 3]), ...three('orchard', [null, 61, 0])]), '2 projects, highest known at 61% of CLI in orchard');
  assert.equal(await line([shared('harbor', 0), shared('orchard', null)]), '2 projects, nothing spent that CodeMie knows of');
  assert.equal(await line([shared('harbor', null)]), '1 project, how much is used isn’t known');
  assert.equal(await line([budget('harbor', 0, null, { total: null })]), '1 project, no limits');
  assert.equal(await line([shared('harbor', 0, 50_000, { current_spending: 1 })]), '1 project, highest at under 0.1% of Platform in Harbor', 'CodeMie rounds a little to 0');
});

test('a limit of $0 is no missing figure: nothing can be spent there', async t => {
  const line = async (...rows) => (await open(t, rows)).line();
  for (const total of [null, 0, undefined]) {
    const zero = shared('harbor (premium)', total, 0);
    assert.equal(await line(zero), '1 project , nothing can be spent', String(total));
    assert.equal(await line(shared('harbor', 0, 100, { spend_partial: false }), zero), '1 project , nothing spent yet');
    assert.equal(await line(shared('harbor', 42, 100), zero), '1 project , highest at 42% of Platform in Harbor');
    assert.equal(await line(shared('harbor', null, 100), zero), '1 project , how much is used isn’t known');
    assert.equal(await line(budget('harbor', 3, null, { total: null }), zero), '1 project , nothing spent of any limit');
    // What the user has spent of it is over it all the same.
    assert.equal(await line(shared('harbor (premium)', total, 0, { current_spending: 2 })), '1 project , 1 reached a limit');
  }
});
test('a project near or over a limit: open from the start, first in the table, and in words', async t => {
  const rows = [...OWN, ...three('harbor', [0, 0, 0]), ...three('lantern', [84.2, 1, 0]), ...three('orchard', [3, 104.3, 100])];
  const page = await open(t, rows);
  assert.equal(page.line().replace(' ,', ','), '3 projects, 1 reached a limit, 1 near one');
  assert.equal(page.isOpen(), true);
  assert.deepEqual(Object.keys(page.rows()), ['orchard', 'lantern', 'Harbor']);
  assert.equal(page.rows().orchard.CLI, '104.3% of $1 000.00 Over the limit');
  assert.equal(page.rows().orchard.Premium, '100% of $1 000.00 Limit reached');
  assert.equal(page.rows().lantern.Platform, '84.2% of $1 000.00 Near the limit');
  assert.deepEqual([page.all('td .an-over').length, page.all('td .an-near').length], [2, 1]);
  await page.frame.click('an-fold');
  await page.frame.click('an-refresh');
  assert.equal(page.isOpen(), false, 'who closed it keeps it closed');
  assert.equal((await open(t, three('harbor', [79.9, 0, 0]))).isOpen(), false);
  assert.equal((await open(t, three('harbor', [80, 0, 0]))).isOpen(), true);
  assert.equal((await open(t, [budget('mira.holt', 99, 100), ...three('harbor', [0, 0, 0])])).isOpen(), false, 'the user’s own don’t open it');
});

test('a cell: the user’s own part where there is one, a limit of their own, none, 0, and no budget at all', async t => {
  const page = await open(t, [
    shared('harbor', 64.2, 1000, { current_spending: 30, spend_partial: false }), shared('harbor (cli)', 10, 500, { current_spending: 2 }), budget('harbor (premium)', 4, 50),
    shared('lantern', null, 700, { current_spending: 5, spend_partial: false }), budget('lantern (cli)', 2, null, { total: null }), shared('lantern (premium)', null, 0),
    shared('orchard', 5, 100, { current_spending: null, spend_partial: false, spend_unavailable: true }),
  ]);
  await page.frame.click('an-fold');
  const none = '– No budget for this';
  assert.deepEqual(page.rows(), {
    Harbor: { Platform: '64.2% of $1 000.00 You $30.00', CLI: `10% of $500.00 You $2.00 ${STAR}`, Premium: '$4.00 of $50.00 Your own limit' },
    orchard: { Platform: '5% of $100.00', CLI: none, Premium: none },
    lantern: { Platform: '– No figure from CodeMie of $700.00 You $5.00', CLI: '$2.00 spent, no limit', Premium: '$0.00 limit' },
  }, 'the user’s own spending is never taken for a share of a common limit');
  assert.match(page.text(), /except where it says “Your own limit”/);
  assert.match(page.text(), /“You” is your own part/);
  assert.equal(page.text().match(/CodeMie doesn’t know all of this spending yet/g).length, 1);
  const mine = await open(t, [budget('harbor', 4, 50)]);
  await mine.frame.click('an-fold');
  assert.equal(mine.rows().Harbor.Platform, '$4.00 of $50.00');
  assert.match(mine.text(), /These limits are yours alone/);
  assert.doesNotMatch(mine.text(), /shared|everyone/);
});

test('sixty projects: the fullest first, eight at once, found by name and sorted by a column', async t => {
  const names = Array.from({ length: 60 }, (_, i) => `project-${String(i).padStart(2, '0')}`);
  const page = await open(t, names.flatMap((name, i) => three(name, [i, 0, i === 3 ? 70 : 0])));
  assert.equal(page.line().replace(' ,', ','), '60 projects, highest at 70% of Premium in project-03');
  await page.frame.click('an-fold');
  assert.deepEqual(Object.keys(page.rows()), ['project-03', ...names.slice(-7).reverse()]);
  assert.match(page.text(), /8 of 60/);
  await page.frame.click('an-more', { w: 'budgets' });
  assert.equal(Object.keys(page.rows()).length, 33);
  await page.frame.type('an-find', '-41', { w: 'budgets' });
  assert.deepEqual(Object.keys(page.rows()), ['project-41']);
  await page.frame.type('an-find', '', { w: 'budgets' });
  await page.frame.click('an-sort', { w: 'budgets', id: 'Platform' });
  assert.equal(Object.keys(page.rows())[0], 'project-59', 'the fullest first');
  await page.frame.click('an-sort', { w: 'budgets', id: 'Platform' });
  assert.equal(Object.keys(page.rows())[0], 'project-00', 'a known zero is the least');
  const few = await open(t, three('harbor', [1, 2, 3]));
  await few.frame.click('an-fold');
  assert.equal(few.all('[data-act=an-sort]').length + few.all('input').length, 0, 'nothing to sort or to find in a few');
});

// ---------------------------------------------------------------- the day they start again
test('the day they start again: once when it is the same, else beside what it is for', async t => {
  const at = day => ({ budget_reset_at: `${day}T00:00:00Z` });
  const now = 'As they stand now, whatever the filters.';
  const one = await open(t, [...OWN, ...three('harbor', [90, 0, 0])]);
  assert.equal(one.sub(), `${now} They start again on 1 Jan 2027.`);
  assert.doesNotMatch(one.text(), /Jan/);
  const two = await open(t, [...OWN, shared('harbor', 90, 10, at('2026-12-28')), shared('orchard', 0, 10, at('2026-12-28'))]);
  assert.equal(two.sub(), `${now} Yours start again on 1 Jan 2027.`);
  assert.equal(two.text().match(/start again on 28 Dec/g).length, 1, 'once for all projects');
  const more = await open(t, [
    budget('mira.holt', 1, 10, at('2026-12-25')), budget('mira.holt (cli)', 1, 10), budget('mira.holt (premium)', 1, 10, { budget_reset_at: null }),
    shared('harbor', 90, 10, at('2026-12-28')), shared('harbor (cli)', 0, 10, at('2026-12-28')), shared('orchard', 0, 10, at('2026-12-29')), shared('orchard (cli)', 0, 10, at('2026-12-30')),
  ]);
  assert.equal(more.sub(), now);
  assert.deepEqual(more.own(), ['Platform until 25 Dec $1.00 of $10.00 $9.00 left 10%', 'CLI until 1 Jan 2027 $1.00 of $10.00 $9.00 left 10%', 'Premium models $1.00 of $10.00 $9.00 left 10%']);
  assert.deepEqual(more.rows(), {
    'Harbor until 28 Dec': { Platform: '90% of $10.00 Near the limit', CLI: '0% of $10.00' },
    orchard: { Platform: '0% of $10.00 until 29 Dec', CLI: '0% of $10.00 until 30 Dec' },
  });
  const past = await open(t, [budget('mira.holt', 1, 10, at('2026-12-01')), budget('mira.holt (cli)', 1, 10, { budget_reset_at: 'soon' })]);
  assert.equal(past.sub(), now, 'not on a day that is over');
  assert.doesNotMatch(past.text(), /again|until/);
  assert.equal((await open(t, [budget('mira.holt', 1, 10)])).sub(), `${now} It starts again on 1 Jan 2027.`);
});

// ---------------------------------------------------------------- names
test('a kind that comes later has its own name; brackets in a project’s name stay in it', async t => {
  const page = await open(t, [
    budget('mira.holt (batch jobs)', 1, 10), shared('harbor', 1), shared('harbor (images)', 2), shared('Quay (old)', 3), shared('Quay (old) (cli)', 4),
    shared('Pier (new)', 5), shared('harbor (constructor)', 6), shared('mira.holt@example.com', 7),
  ]);
  assert.match(page.own()[0], /^Batch jobs \$1\.00/);
  await page.frame.click('an-fold');
  const none = '– No budget for this';
  const rows = page.rows();
  assert.deepEqual(Object.keys(rows), ['mira.holt@example.com Personal project', 'Harbor', 'Pier (new)', 'Quay (old)']);
  assert.deepEqual(rows.Harbor, { Platform: '1% of $1 000.00', CLI: none, Images: '2% of $1 000.00', Constructor: '6% of $1 000.00' });
  assert.equal(rows['Quay (old)'].CLI, '4% of $1 000.00');
  const twice = await open(t, [shared('harbor', 1), shared('harbor', 2)]);
  await twice.frame.click('an-fold');
  assert.equal(twice.rows().Harbor.Platform, '1% of $1 000.00 2% of $1 000.00', 'none is lost');
});

test('names in the budgets are text, wherever they stand', async t => {
  const bad = `<img src=x onerror="alert('1')">&`;
  const page = await open(t, [budget(`mira.holt (${bad})`, 1, 10), shared(`${bad} (cli)`, 90), shared('harbor', 1), shared(`harbor (${bad})`, 2)]);
  assert.equal(page.isOpen(), true);
  assert.equal(page.frame.doc.querySelectorAll('img').length, 0);
  assert.doesNotMatch(page.frame.html(), /<img|onerror="/);
  assert.match(page.line(), /1 near a limit/);
  assert.ok(page.all('tbody th').some(el => el.textContent.includes(bad)), 'the name as it is');
  assert.ok(page.all('.an-own h3')[0].textContent.includes(bad));
  const low = await open(t, [shared(`${bad} (cli)`, 9)]);
  assert.ok(low.all('[data-act=an-fold]')[0].textContent.endsWith(`highest at 9% of CLI in ${bad}`));
  assert.equal(low.frame.doc.querySelectorAll('img').length, 0);
});

test('rows in a shape nobody expects are left out or have no figure', async t => {
  const page = await open(t, [null, 'odd', { project_name: 7 }, { project_name: 'mira.holt' }, { project_name: 'mira.holt (cli)', current_spending: 'x', budget_limit: {}, total: [], budget_reset_at: 3 }]);
  assert.deepEqual(page.own(), ['Platform – No figure from CodeMie of – The limit isn’t known How much is used isn’t known', 'CLI – No figure from CodeMie of – The limit isn’t known How much is used isn’t known']);
  assert.match((await open(t, [])).text(), /CodeMie lists no budget for you/);
});

// ---------------------------------------------------------------- a partial zero elsewhere
test('a zero of which a part is missing is a zero with the quiet mark on every page', async t => {
  const zero = { spend_partial: true };
  const { frame } = await analytics(t, { more: { ...reports(), summary: metrics(['total_money_spent', 0, 'currency', zero], ['platform_cost', 0, 'currency'], ['cli_cost', 2, 'currency', zero]) } });
  const tiles = tilesOf(frame, 'summary');
  assert.deepEqual([tiles['Total money spent'], tiles['Platform cost'], tiles['CLI cost']], [`$0.00 ${STAR}`, '$0.00', 'at least $2.00']);
  const { fig, say } = await import('../plugins/codemie/ui/figures.js');
  assert.equal(say(fig(0, 'money', { partial: true })), 'so far $0.00');
  assert.doesNotMatch(words(frame.html()), /at least \$0\.00/);
});
