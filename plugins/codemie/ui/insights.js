// Analytics → Insights: the budgets, what CodeMie costs, and what the money goes on.
import { clock, count as counted, esc, icon, link, on, S } from './kit.js';
import { projectTitle } from './account.js';
import { addUp, dash, dayAt, dayName, fig, isPart, isZero, listOf, metric, readTable, say, share, show, today } from './figures.js';
import { columns, tiles, twin } from './charts.js';
import { during, filters, narrowed, only, seesOthers } from './filters.js';
import { grid, pagesOf, ranking, rewind } from './grid.js';
import { update } from './reports.js';

/** A sentence in place of a chart or a list. */
export const words = text => `<p class="an-empty">${esc(text)}</p>`;
/** Nothing at all, which needs a known zero or an empty list. */
export const nothing = ai => words(`Nothing ${during(ai)}${narrowed()}.`);
/** CodeMie answered without a figure: that isn't nothing. */
export const unknown = () => words('CodeMie has no figures for this.');
/** What stands in place of a list without rows. */
export const empty = (list, ai) => (list.known ? nothing(ai) : unknown());
/** What stands in place of a chart whose figures are these, '' when there is something to draw.
 *  `none`: the words for zeros only. */
export function without(figs, none) {
  if (figs.some(f => f.value)) return '';
  if (!figs.some(f => f.value !== null)) return unknown();
  return figs.every(isZero) ? none : words('Nothing that CodeMie knows of, but some of its figures are missing.');
}
/** A figure of a second report beside those of the first: it may still be on its way, or missing. */
const late = (answer, draw) => (answer?.at ? draw() : answer?.fault && answer.state === 'done' ? dash('This couldn’t be read. Refresh asks again') : '<span class="an-late" title="Loading">…</span>');
/** Two or three choices side by side. */
export const seg = (act, label, list, value) => `<div class="seg" role="group" aria-label="${esc(label)}">`
  + `${list.map(([id, words]) => `<button type="button" aria-pressed="${id === value}" data-act="${act}" data-id="${esc(id)}">${esc(words)}</button>`).join('')}</div>`;

// ---------------------------------------------------------------- budgets
const KINDS = { cli: 'CLI ', premium: 'premium ' };
/** A row as a budget. Its kind is in its name only: `<who>`, `<who> (cli)`, `<who> (premium)`,
 *  where `who` is the user or a project. */
function budgetOf(r) {
  const [, who, kind = ''] = /^(.*?)(?: \((cli|premium)\))?$/s.exec(r.project_name);
  const mine = !!S.account.username && who === S.account.username;
  const spent = fig(r.current_spending, 'money', { partial: isPart(r) });
  const limit = fig(r.budget_limit, 'money');
  // A shared limit is measured on everybody's spending, which only the server knows.
  const own = !r.is_shared_limit && spent.value !== null && limit.value > 0 ? spent.value / limit.value * 100 : null;
  const used = fig(fig(r.total).value ?? own, 'percent', { partial: !r.is_shared_limit && spent.partial });
  const name = mine ? `Your ${KINDS[kind] ?? ''}budget` : `${projectTitle(who)}${kind ? ` ${KINDS[kind].trim()}` : ''}`;
  return { mine, name, spent, limit, used, shared: r.is_shared_limit === true, reset: typeof r.budget_reset_at === 'string' && r.budget_reset_at.slice(0, 10) >= today() ? dayName(r.budget_reset_at.slice(0, 10)) : '' };
}
function budgetCard({ name, spent, limit, used, shared, reset }) {
  const known = used.value !== null;
  const tone = used.value >= 100 ? ' an-over' : used.value >= 80 ? ' an-near' : '';
  // Below the warning by what is known, and perhaps past it by what isn't.
  const unsure = known && !tone && used.partial;
  const about = [shared && known ? '' : known ? `${show(used)} used` : 'How much is used isn’t known', reset && `starts again on ${esc(reset)}`].filter(Boolean).join(', ');
  return `<div class="an-budget${tone}"><span class="an-label">${esc(name)}</span>`
    + `<p>${shared && !known ? `<b>${show(limit)}</b> for everyone in the project` : `<b>${show(shared ? used : spent)}</b> ${limit.value === null ? 'with no limit told' : `of ${show(limit)}`}${shared ? ', used by everyone in the project' : ''}`}</p>
    ${known ? `<div class="an-meter" role="meter" aria-label="${esc(name)}" aria-valuemin="0" aria-valuemax="100"`
      + ` aria-valuenow="${Math.round(Math.min(Math.max(used.value, 0), 100))}" aria-valuetext="${esc(say(used))} used">`
      + `<i style="width:${Math.min(Math.max(used.value, 0), 100)}%"></i></div>` : ''}
    <p class="an-sub">${tone || unsure ? icon('alert') : ''}<span>${about.replace(/^s/, 'S')}${shared ? `${about ? '. ' : ''}You spent ${show(spent)}` : ''}${unsure ? '. Some spending isn’t known, so it may be past 80% already.' : ''}</span></p></div>`;
}
function budgets(answer) {
  if (!Array.isArray(answer.data?.rows)) return unknown();
  const list = listOf(answer.data.rows).filter(r => typeof r.project_name === 'string').map(budgetOf);
  return list.length ? `<div class="an-budgets">${[...list.filter(b => b.mine), ...list.filter(b => !b.mine)].map(budgetCard).join('')}</div>` : words('CodeMie lists no budget for you.');
}

// ---------------------------------------------------------------- figures
/** How many people spent something: the rows come by cost. How long a cut list is says nothing: it
 *  counts those who were active and spent nothing too. */
function spenders(t) {
  const costs = t.rows.map(r => t.cell(r, 'total_cost'));
  const n = costs.filter(c => c.value > 0).length;
  if (!t.known || (costs.length && costs.every(c => c.value === null))) return show(fig(null));
  if (t.cut && n === costs.length) return `more than ${show(fig(n))}`;
  return show(fig(n, 'count', { partial: costs.some(c => !c.value && !isZero(c)) }));
}
function summary(a, mcp, people) {
  const m = id => metric(a, id);
  const [total, tokens] = [m('total_money_spent'), metric(a, 'total_tokens', 'tokens')];
  const of = part => { const s = share(part, total); return s && `${s} of the total`; };
  const [platform, cli] = [m('platform_cost'), m('cli_cost')];
  const cached = share(metric(a, 'total_cached_input_tokens', 'tokens'), tokens);
  const servers = m('mcps_invoked').value;
  return tiles([
    { label: 'Total money spent', fig: total }, { label: 'Platform cost', fig: platform, note: of(platform) }, { label: 'CLI cost', fig: cli, note: of(cli) },
    { label: 'Total tokens', fig: tokens, note: cached && `${cached} read from cache` },
    ...(people ? [{ label: 'People with spending', html: late(people, () => spenders(readTable([people]))) }] : []),
    { label: 'Assistants used', fig: m('unique_assistants_invoked') }, { label: 'Skills used', fig: m('skills_invoked') },
    { label: 'MCP calls', html: late(mcp, () => show(readTable([mcp]).total('total_requests'))), note: servers === null ? '' : `on ${counted(servers, 'server')}` },
  ]);
}

const SERIES = ['Assistants', 'Coding agents', 'Other'];
/** The series, each with what the chart can't show of it: a missing part looks like zero there. */
const series = data => SERIES.map((name, n) => {
  const figs = data.map(d => d.parts[n]);
  return { name, note: figs.every(f => f.value === null) ? 'no figures' : figs.some(f => f.value === null || f.partial) ? 'partly known' : '' };
});
/** The week's steps with their three parts. A step without a figure stays without one: here null is
 *  a gap in what CodeMie knows, not a time when nothing was spent. */
function steps(answer) {
  const t = readTable([answer]);
  const list = t.rows.filter(r => clock(r.time));
  const long = list.length > 1 ? Date.parse(list[1].time) - Date.parse(list[0].time) : 3 * 3_600_000;
  return list.map((r, i) => {
    const day = dayAt(r.time);
    const begins = i ? day !== dayAt(list[i - 1].time) : day === dayAt(list[5]?.time ?? r.time);
    return { label: begins ? day : '', tip: `${day}, ${clock(r.time)}–${clock(Date.parse(r.time) + long)}`, parts: [t.cell(r, 'assistants_spent'), t.cell(r, 'cli_spent'), addUp([t.cell(r, 'workflows_spent'), t.cell(r, 'datasources_spent')])] };
  });
}
const week = {
  id: 'week', wide: true, title: 'Money spent, last 7 days', sub: 'Always the last 7 days, whatever the period. Other is everything else CodeMie runs, such as indexing data sources.',
  draw: a => { const data = steps(a); return without(data.flatMap(d => d.parts), words(`Nothing in the last 7 days${narrowed()}.`)) || columns({ label: 'Money spent in the last 7 days', kind: 'money', series: series(data), data }); },
  twin: a => { const data = steps(a); return data.length ? twin(['Time', ...SERIES, 'Total'], data.map(d => [esc(d.tip), ...d.parts.map(show), show(addUp(d.parts))])) : unknown(); },
};

// ---------------------------------------------------------------- what it goes on
const by = () => (seesOthers() ? S.analytics.by : 'projects');
on('an-pick-by', el => { S.analytics.by = el.dataset.id; rewind('where'); update(); });
on('an-only', el => {
  const { name, kind } = el.dataset;
  only(kind, kind === 'people' ? { id: name, name, email: name } : { id: name, name: projectTitle(name) });
});
/** A name that narrows the page to itself, when the server can be asked for it. */
const narrows = (kind, name, words) => (name && name !== 'unknown' && !name.includes(',') ? link(words, 'an-only', { kind, name }, 'name') : esc(words || 'No name'));

function where(kind, answers) {
  const t = readTable(answers);
  if (!t.rows.length) return empty(t);
  const [id, others] = kind === 'people' ? ['user_email', 'unique_projects'] : ['project_name', 'unique_users'];
  const text = r => (typeof r[id] === 'string' ? r[id] : '');
  const name = r => (kind === 'people' ? text(r) : projectTitle(text(r)));
  const platform = ['assistant_cost', 'workflow_cost', 'datasource_cost'].filter(t.has);
  const total = t.total('total_cost');
  const whole = total.value > 0 && !total.partial;
  return grid('where', {
    label: 'Money by project or person', rows: t.rows, sort: 'total', cut: t.cut, count: t.count, answers, find: kind === 'people' ? 'Find a person' : 'Find a project',
    columns: [
      { id: 'name', head: kind === 'people' ? 'Person' : 'Project', text: name, html: r => narrows(kind, text(r), name(r)) + (kind === 'projects' && text(r).includes('@') ? '<small>Personal project</small>' : '') },
      ...(seesOthers() && t.has(others) ? [{ id: 'n', head: kind === 'people' ? 'Projects' : 'People', fig: r => t.cell(r, others) }] : []),
      ...(platform.length ? [{ id: 'platform', head: 'Platform', fig: r => addUp(platform.map(c => t.cell(r, c))) }] : []),
      ...(t.has('cli_cost') ? [{ id: 'cli', head: 'CLI', fig: r => t.cell(r, 'cli_cost') }] : []),
      { id: 'total', head: 'Total', fig: r => t.cell(r, 'total_cost') },
      ...(whole ? [{ id: 'share', head: 'Share', fig: r => { const c = t.cell(r, 'total_cost'); return fig(c.partial || c.value === null ? null : c.value / total.value * 100, 'percent', { why: 'Not known while a figure is missing' }); } }] : []),
    ],
  });
}
function models(answers) {
  const t = readTable(answers);
  const total = t.total('total_cost_usd');
  return t.rows.length ? ranking('models', { rows: t.rows.map(r => ({ label: String(r.model_name ?? 'No name'), fig: t.cell(r, 'total_cost_usd'), note: share(t.cell(r, 'total_cost_usd'), total) })), cut: t.cut, count: t.count, answers }) : empty(t);
}
function assistants(answers) {
  const t = readTable(answers);
  return t.rows.length ? grid('assistants', {
    label: 'Top assistants', rows: t.rows, sort: 'n', size: 6, cut: t.cut, count: t.count, answers, find: 'Find an assistant',
    columns: [{ id: 'name', head: 'Assistant', text: r => String(r.assistant_name ?? 'No name') }, { id: 'n', head: 'Requests', fig: r => t.cell(r, 'invocations') },
      ...(seesOthers() && t.has('unique_users') ? [{ id: 'people', head: 'People', fig: r => t.cell(r, 'unique_users') }] : []), { id: 'money', head: 'Money spent', fig: r => t.cell(r, 'money_spent') }],
  }) : empty(t);
}

// ---------------------------------------------------------------- savings
const routing = a => tiles([
  { label: 'Saved by Auto router', fig: metric(a, 'total_potential_savings', 'money'), note: 'An estimate, against the largest model for each request' },
  { label: 'Requests it routed', fig: metric(a, 'request_count') },
]);
function shortening(a) {
  const part = metric(a, 'saved_percent', 'percent');
  return tiles([
    { label: 'Tokens saved by shortening', fig: metric(a, 'tokens_saved', 'tokens'), note: part.value === null ? 'In long chats, before they go to the model' : `${say(part)} of the long chats it shortened` },
    { label: 'Requests shortened', fig: metric(a, 'request_count') },
  ]);
}

/** The page as sections of parts. */
export function insights() {
  const f = { filters: filters() };
  const kind = by();
  const { features } = S.account;
  const saved = [
    ...(features?.routing === false ? [] : [{ id: 'routing', bare: true, asks: [['savings.routing', f]], draw: routing }]),
    ...(features?.headroom === false ? [] : [{ id: 'shortening', bare: true, asks: [['savings.tokens', f]], draw: shortening }]),
  ];
  return [
    { title: 'Your budgets', sub: 'As they stand now, whatever the filters.', parts: [{ id: 'budgets', bare: true, asks: [['budgets', {}]], draw: budgets }] },
    { title: 'Summary', sub: `What CodeMie was used for ${during()}${narrowed()}.`, parts: [{ id: 'summary', bare: true, asks: [['summary', f], ['mcp', f], ...(seesOthers() ? [['spend.people', f]] : [])], draw: summary }] },
    { parts: [
      { ...week, asks: [['spend.week', f]] },
      {
        id: 'where', wide: true, title: 'Where the money goes', sub: `Click a name to see only that ${kind === 'people' ? 'person' : 'project'}.`,
        actions: seesOthers() ? seg('an-pick-by', 'Group by', [['projects', 'By project'], ['people', 'By person']], kind) : '',
        asks: pagesOf('where', `spend.${kind}`, f), draw: (...answers) => where(kind, answers),
      },
      { id: 'models', title: 'Money spent by model', sub: 'Chats, assistants and coding agents.', asks: pagesOf('models', 'spend.models', f), draw: (...answers) => models(answers) },
      { id: 'assistants', title: 'Top assistants', sub: 'By the requests they answered.', asks: pagesOf('assistants', 'assistants.top', f), draw: (...answers) => assistants(answers) },
    ] },
    ...(saved.length ? [{ title: 'Saved by CodeMie', parts: saved }] : []),
  ];
}
/** Whether the first answer says that there is nothing at all. */
export const noUse = a => !!a?.at && ['total_money_spent', 'total_tokens'].every(id => isZero(metric(a, id)));
