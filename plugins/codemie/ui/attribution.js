// Analytics → AI Attribution: what coding agents delivered, for whom, where and at what cost. The
// way down goes from projects to repositories, branches and sessions; `S.analytics.path` holds the
// names on it, null for “not attributed”.
import { data, esc, go, icon, on, pick, S } from './kit.js';
import { projectTitle } from './account.js';
import { addDays, dayAt, dayName, daysBetween, estimate, fig, isDay, isZero, lines, listOf, readList, say, share, show, today, tokensOf, when } from './figures.js';
import { columns, tiles, twin } from './charts.js';
import { daysShown, during, filters, narrowed, seesOthers, seesStray } from './filters.js';
import { findBox, grid, listState, pagesOf, rewind } from './grid.js';
import { empty, unknown, words as said } from './insights.js';
import { answerTo, update } from './reports.js';

const opens = (words, act, d) => `<button type="button" class="link name" data-act="${act}"${data(d)}>${esc(words)}</button>`;
export const NOWHERE = 'Not attributed';
/** What stands in place of a list without rows, when CodeMie searched it: `what` nothing was found of. */
const none = (t, what) => (what && t.known ? said(`${what} ${during(true)}${narrowed()}.`) : empty(t, true));

// ---------------------------------------------------------------- overview
export const success = (rate, calls) => fig(calls === 0 ? null : rate, 'percent', { why: calls === 0 ? 'No tool was called' : undefined });
function overview(a) {
  const k = a.data?.kpis ?? {};
  const money = id => estimate(k, id);
  const [sessions, turns, dead, calls] = [k.total_sessions, k.total_turns, k.dead_sessions, k.total_tool_calls].map(v => fig(v));
  const reread = share(money('cache_read_cost_usd'), money('total_cost_usd'));
  const gaps = listOf(a.data?.daily_buckets).some(b => lines(b.net_lines).value === null);
  return tiles([
    { label: 'Net lines', fig: lines(k.net_lines), note: `Added minus removed${gaps ? ', where it was reported' : ''}` }, { label: 'Files changed', fig: fig(k.total_files_changed) },
    { label: 'Turns', fig: turns, note: sessions.value > 0 && turns.value !== null ? `${(turns.value / sessions.value).toFixed(1).replace(/\.0$/, '')} per session` : '' },
    { label: 'Tool success', fig: success(k.tool_call_success_rate, k.total_tool_calls), note: calls.value ? `of ${say(calls)} calls` : '' },
    { label: 'API spend', fig: money('api_cost_usd'), note: 'Billed per token' }, { label: 'Subscription usage', fig: money('subscription_cost_usd'), note: 'At API prices, not billed' },
    { label: 'Cache re-read cost', fig: money('cache_read_cost_usd'), note: reread ? `${reread} of the cost, for text sent again` : 'For text sent again' },
    // Those that cost nothing aren't among them.
    { label: 'Sessions without changes', fig: dead, note: `They cost money and changed no file.${share(dead, sessions) && ` ${share(dead, sessions)} of all sessions`}` },
  ]);
}
/** Every day of the period, up to the day CodeMie was asked. The report leaves out the days without
 *  lines, so those are 0; a day with null has sessions whose lines nobody reported. */
function days(a) {
  const known = new Map(listOf(a.data?.daily_buckets).filter(b => isDay(b.day)).map(b => [b.day.slice(0, 10), b.net_lines]));
  const list = [...known.keys()].sort();
  const { from, to } = daysShown(today(a.at));
  const first = list[0] < from ? list[0] : from;
  const end = list.at(-1) > to ? list.at(-1) : to;
  return Array.from({ length: daysBetween(first, end) + 1 }, (_, i) => addDays(first, i)).map(day => ({ day, fig: lines(known.has(day) ? known.get(day) : 0) }));
}
/** What stands in place of the chart, '' when a day has lines to draw. */
function noLines(a) {
  if (!Array.isArray(a.data?.daily_buckets)) return unknown();
  const list = listOf(a.data.daily_buckets);
  if (!list.length) return said(`No changed lines were reported ${during(true)}${narrowed()}.`);
  return list.some(b => lines(b.net_lines).value !== null) ? '' : unknown();
}
const net = f => ({
  id: 'net', title: 'Net lines over time', sub: 'Lines added minus lines removed by agents, by day in UTC.', asks: [['ai.overview', f]],
  draw: a => {
    const list = days(a);
    const every = Math.max(1, Math.ceil(list.length / 8));
    return noLines(a) || columns({ label: 'Net lines by day', kind: 'lines', unit: 'lines', series: [{ name: 'Net lines' }], data: list.map((d, i) => ({ label: i % every ? '' : dayName(d.day), tip: dayName(d.day), parts: [d.fig] })) });
  },
  twin: a => noLines(a) || twin(['Day', 'Net lines'], days(a).map(d => [esc(dayName(d.day)), show(d.fig)])),
});
export const attributionOverview = () => {
  const f = { filters: filters() };
  return [{ parts: [{ id: 'overview', bare: true, wide: true, asks: [['ai.overview', f]], draw: overview }] }, { parts: [{ ...net(f), wide: true }] }];
};
export const noTraces = a => !!a?.at && isZero(fig(a.data?.kpis?.total_sessions));

// ---------------------------------------------------------------- people
/** An id that may stand in a page's address. An e-mail stays out of it: the page keeps a short
 *  name for such a person instead, for as long as it is loaded. */
const PLAIN = /^[A-Za-z0-9._-]{1,128}$/;
function openPerson(id, mail) {
  const { known } = S.analytics;
  const as = PLAIN.test(id) ? id : [...known].find(([, p]) => p.id === id)?.[0] ?? `~${known.size + 1}`;
  known.set(as, { id, mail });
  go(`analytics/ai/person/${as}`);
}
on('an-person', el => openPerson(el.dataset.key, el.dataset.mail));
const mailOf = r => r.developer_name || r.user_email || '';
const usable = v => typeof v === 'string' && v !== '' && !v.includes(',');
export function attributionPeople() {
  return [{ parts: [{
    id: 'people', wide: true, title: 'People', sub: 'Click a person for their repositories and sessions.', asks: pagesOf('people', 'ai.people', { filters: filters() }),
    draw(...answers) {
      const t = readList(answers);
      return t.rows.length ? grid('people', {
        label: 'People who used coding agents', rows: t.rows, sort: 'cost', cut: t.cut, count: t.count, size: 25, answers, find: 'Find a person',
        columns: [
          { id: 'name', head: 'Person', text: mailOf, html: r => { const key = r.user_id || r.user_email; return usable(key) ? opens(mailOf(r) || 'No name', 'an-person', { key, mail: mailOf(r) }) : esc(mailOf(r) || 'No name'); } },
          { id: 'sessions', head: 'Sessions', fig: r => fig(r.session_count) }, { id: 'cost', head: 'Est. cost', fig: r => estimate(r) },
          { id: 'success', head: 'Tool success', fig: r => success(r.tool_success_rate, r.tool_calls) }, { id: 'net', head: 'Net lines', fig: r => lines(r.net_lines) },
          { id: 'model', head: 'Top model', text: r => String(r.top_model ?? '') }, { id: 'last', head: 'Last active', text: r => dayAt(r.last_active), value: r => r.last_active },
        ],
      }) : empty(t, true);
    },
  }] }];
}

// ---------------------------------------------------------------- the way down
const LEVELS = {
  projects: { one: 'project', head: 'Project', key: 'project_name', title: 'Projects', sub: 'Click a project for its repositories, branches and sessions.', find: 'Find a project' },
  repositories: { one: 'repository', head: 'Repository', key: 'repository', title: 'Repositories', sub: 'Click a repository for its branches.', find: 'Find a repository' },
  branches: { one: 'branch', head: 'Branch', key: 'branch', title: 'Branches', sub: 'Click a branch for its sessions.' },
};
const label = (value, i) => (value === null ? NOWHERE : i ? value : projectTitle(value));
on('an-open', el => { S.analytics.path.push(el.dataset.none ? null : el.dataset.name); step(); });
on('an-up', el => { S.analytics.path.length = Number(el.dataset.n); step(); });
/** The button that led to another level goes with the old one: the keyboard goes on from the new
 *  level's name, once that is drawn. */
let stepped = false;
function step() { stepped = true; rewind('repositories', 'branches', 'sessions-in'); update(); }
export function afterStep(main) { if (stepped) { stepped = false; main.querySelector('.an-crumbs [aria-current]')?.focus({ preventScroll: true }); } }

export function crumbs() {
  const { path } = S.analytics;
  const crumb = (words, n) => (n === path.length ? `<b aria-current="page" tabindex="-1">${esc(words)}</b>` : `<button type="button" class="link" data-act="an-up" data-n="${n}">${esc(words)}</button>`);
  return `<nav class="an-crumbs" aria-label="Where you are">${crumb('All projects', 0)}${path.map((v, i) => icon('chevron-right') + crumb(label(v, i), i + 1)).join('')}</nav>`;
}
/** One level as a table. `opens(value)`: whether the server can be asked for what is in it. */
function level(id, report, args, canOpen) {
  const l = LEVELS[id];
  const server = id !== 'branches';
  const { asked } = listState(id);
  return {
    id, wide: true, title: l.title, sub: l.sub, actions: server ? findBox(id, l.find, true) : '',
    asks: pagesOf(id, report, { ...args, filters: filters(), ...(server && asked ? { search: asked } : {}) }),
    draw(...answers) {
      const t = readList(answers);
      const name = r => (typeof r[l.key] === 'string' ? r[l.key] : null);
      const words = r => label(name(r), id === 'projects' ? 0 : 1);
      return t.rows.length ? grid(id, {
        label: l.title, rows: t.rows, sort: id === 'projects' ? 'cost' : 'sessions', cut: t.cut, count: t.count, size: 25, answers, find: server ? undefined : 'Find a branch',
        columns: [
          { id: 'name', head: l.head, text: words, html: r => (canOpen(name(r)) ? opens(words(r), 'an-open', name(r) === null ? { none: l.one } : { name: name(r) }) : esc(words(r))) },
          ...(id === 'projects' ? [{ id: 'repos', head: 'Repositories', fig: r => fig(r.repository_count) }] : []),
          { id: 'sessions', head: 'Sessions', fig: r => fig(r.session_count) }, { id: 'turns', head: 'Turns', fig: r => fig(r.turns) }, { id: 'files', head: 'Files', fig: r => fig(r.files_changed) },
          { id: 'net', head: 'Net lines', fig: r => lines(r.net_lines) }, { id: 'success', head: 'Tool success', fig: r => success(r.tool_success_rate, r.tool_calls) },
          // The rows of branches don't know whether a price was missing; their report does.
          { id: 'cost', head: 'Est. cost', fig: r => estimate(r, 'cost_usd', id === 'branches' ? answers.some(a => a.meta?.cost_incomplete) : r.cost_incomplete) },
        ],
      }) : none(t, asked && 'Nothing by that name');
    },
  };
}
export function attributionPlaces() {
  const [project, repository, branch] = S.analytics.path;
  const { length } = S.analytics.path;
  if (!length) return [{ parts: [level('projects', 'ai.projects', {}, v => v === null || usable(v))] }];
  if (length === 1) return [{ parts: [level('repositories', 'ai.repositories', { project }, () => true)] }];
  // Without a repository's name there are no branches to ask for: its sessions come next.
  if (length === 2 && repository !== null) return [{ parts: [level('branches', 'ai.branches', { project, repository }, () => usable(repository))] }];
  return [{ parts: [sessionsPart('sessions-in', { project, repository, ...(length > 2 ? { branch } : {}) }, { alone: project === null && !seesStray() })] }];
}

// ---------------------------------------------------------------- sessions
const ORDERS = [['recent', 'Newest'], ['cost', 'Most expensive'], ['context', 'Re-read the most context']];
const SUBS = { recent: 'Click a session for its tokens, timeline and tools.', cost: 'By the estimated cost.', context: 'Each request sends the conversation again, so long sessions pay for the same text many times.' };
const FRAMEWORKS = ['ai.frameworks', {}];
on('an-order', el => { S.analytics.order.sort = el.value; rewind(); update(); });
on('an-framework', el => { S.analytics.order.framework = el.value; rewind(); update(); });
on('an-session', el => go(`analytics/ai/session/${el.dataset.id}`));

/** The beginning of text that may be long: a prompt can be a whole document. */
export const begin = (text, n) => { const line = String(text ?? '').trim().replace(/\s+/g, ' '); return line.length > n ? `${line.slice(0, n).trimEnd()}…` : line; };
const promptOf = r => begin(r.prompt, 200) || 'No prompt';

/** The sessions `args` name. CodeMie sorts and searches them itself, over all pages. */
export function sessionsPart(id, args, { people = seesOthers(), alone = false, more } = {}) {
  const { sort, framework } = S.analytics.order;
  const { asked } = listState(id);
  const names = (Array.isArray(answerTo(FRAMEWORKS)?.data) ? answerTo(FRAMEWORKS).data : []).filter(n => typeof n === 'string' && n);
  if (framework && !names.includes(framework)) names.push(framework);
  const pages = pagesOf(id, 'ai.sessions', { ...args, filters: filters(more), sort, ...(framework ? { framework } : {}), ...(asked ? { search: asked } : {}) });
  return {
    id, wide: true, title: 'Sessions', sub: SUBS[sort], asks: [...pages, FRAMEWORKS],
    actions: `${findBox(id, 'Prompt, repository or branch', true)}${pick('an-order', 'Order', ORDERS, sort)}${names.length ? pick('an-framework', 'Framework', [['', 'All frameworks'], ...names.map(n => [n, n])], framework) : ''}`,
    draw(...all) {
      const answers = all.slice(0, -1);
      const t = readList(answers, 'sessions');
      if (!t.rows.length && alone && t.known) return said('CodeMie shows sessions without a project only to admins and auditors.');
      if (!t.rows.length) return none(t, (framework || asked) && `No session${framework ? ` with ${framework}` : ''}${asked ? ' that fits your search' : ''}`);
      return grid(id, {
        label: 'Sessions', rows: t.rows, fixed: true, cut: t.cut, count: t.count, size: 25, answers,
        columns: [
          { id: 'start', head: 'Started', text: r => when(r.start_time) },
          { id: 'prompt', head: 'Prompt', text: promptOf, html: r => (/^[A-Za-z0-9_-]{1,128}$/.test(r.trace_id ?? '') ? `<button type="button" class="link name an-prompt" data-act="an-session" data-id="${esc(r.trace_id)}" title="${esc(promptOf(r))}">${esc(promptOf(r))}</button>` : esc(promptOf(r))) },
          ...(people ? [{ id: 'person', head: 'Person', text: mailOf }] : []),
          { id: 'repo', head: 'Repository', text: r => r.repository || NOWHERE, html: r => (r.repository ? `${esc(r.repository)}<small>${esc(r.branch || 'no branch')}</small>` : `<span class="faint">${NOWHERE}</span>`) },
          { id: 'cost', head: 'Est. cost', fig: r => estimate(r) },
          ...(sort === 'context' ? [{ id: 'context', head: 'Context per request', fig: r => fig(r.ctx_per_call, 'tokens') }, { id: 'reread', head: 'Re-read, of the cost', fig: r => fig(r.cost_available === false ? null : r.bloat_pct, 'percent') }]
            : [{ id: 'net', head: 'Net lines', fig: r => lines(r.net_lines) }]),
          { id: 'turns', head: 'Turns', fig: r => fig(r.turns, 'count', { why: 'Not reported' }) }, { id: 'tokens', head: 'Tokens', fig: tokensOf },
        ],
      });
    },
  };
}
export const attributionSessions = () => [{ parts: [sessionsPart('sessions', {})] }];
