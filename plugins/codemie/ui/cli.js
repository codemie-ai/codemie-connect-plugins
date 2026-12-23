// Analytics → CLI Insights: who uses coding agents, how much and what for.
import { num, on, redraw, S } from './kit.js';
import { fig, isZero, listOf, metric, readTable, say, share, show } from './figures.js';
import { columns, heat, hourName, tiles, twin } from './charts.js';
import { during, filters, overMost, seesOthers } from './filters.js';
import { pagesOf, ranking, rewind } from './grid.js';
import { empty, nothing, seg, unknown, without } from './insights.js';
import { update } from './reports.js';

const per = (whole, n, kind) => fig(whole.value !== null && n.value > 0 ? whole.value / n.value : null, kind, { partial: whole.partial });
function summary(a) {
  const m = id => metric(a, id);
  const [people, sessions, cost, today] = [m('unique_users'), m('unique_sessions'), metric(a, 'cli_cost', 'money'), m('dau')];
  const many = seesOthers();
  const each = per(sessions, people);
  const [one, person] = [per(cost, sessions, 'money'), per(cost, people, 'money')];
  return tiles([
    many ? { label: 'People using agents', fig: people, note: today.value === null ? '' : `${say(today)} in the last day` } : { label: 'Projects', fig: m('unique_projects') },
    { label: 'Sessions', fig: sessions, note: many && each.value !== null ? `${each.value.toFixed(1).replace(/\.0$/, '')} per person` : '' },
    { label: 'Repositories', fig: m('unique_repos') },
    { label: 'Cost per session', fig: one, note: many && person.value !== null ? `${say(person)} per person` : '' },
  ]);
}

// ---------------------------------------------------------------- when
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
/** The clock of this Mac, by its name. */
const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
const grid7 = a => DAYS.map((_, y) => Array.from({ length: 24 }, (__, x) => fig(a.data?.heat?.[y]?.[x])));
const heatPart = f => ({
  id: 'heat', wide: true, title: 'Sessions by weekday and hour', sub: `When sessions start, by the clock here${overMost() ? `, ${during(true)}` : ''}.`, asks: [['ai.activity', { ...f, zone: zone() }]],
  draw: a => { const rows = grid7(a); return without(rows.flat(), nothing(true)) || heat({ label: 'Sessions by weekday and hour', unit: 'sessions', names: DAYS, rows }); },
  twin: a => twin(['Weekday', ...Array.from({ length: 24 }, (_, h) => String(h).padStart(2, '0'))], grid7(a).map((r, y) => [DAYS[y], ...r.map(show)])),
});
/** Without AI Attribution there are two counts of events instead. CodeMie leaves out the days and
 *  hours without any, so what is missing from a whole list is 0. */
function counted(a, id, keys) {
  const t = readTable([a]);
  if (t.rows.some(r => !keys.includes(r[id]))) throw new Error(`${id}: a row that isn’t one of ${keys.join(', ')}`);
  return keys.map(k => { const row = t.rows.find(r => r[id] === k); return row ? t.cell(row, 'activity_count') : fig(t.known && !t.cut ? 0 : null); });
}
function events(id, title, report, f, column, keys, names, label) {
  const figs = a => counted(a, column, keys);
  return {
    id, title, sub: 'What agents did, in events. UTC.', asks: [[report, f]],
    draw: a => { const list = figs(a); return without(list, nothing()) || columns({ label: title, series: [{ name: 'Events' }], data: list.map((v, i) => ({ label: label(i), tip: names[i], parts: [v] })) }); },
    twin: a => twin([title.replace('Activity by ', ''), 'Events'], figs(a).map((v, i) => [names[i], show(v)])),
  };
}

// ---------------------------------------------------------------- what with
const names = (id, column, n, whole) => (...answers) => {
  const t = readTable(answers);
  const total = whole ? t.total(n) : fig(null);
  return t.rows.length ? ranking(id, { rows: t.rows.map(r => ({ label: String(r[column] ?? 'No name'), fig: t.cell(r, n), note: share(t.cell(r, n), total) })), cut: t.cut, count: t.count, answers }) : empty(t);
};
/** The report looks at so many sessions at most. */
const COUNTED = 10_000;
function depth(a) {
  const t = readTable([a]);
  const all = t.total('count').value;
  return without(t.rows.map(r => t.cell(r, 'count')), nothing()) || columns({
    label: 'Sessions by number of prompts', printed: true, series: [{ name: 'Sessions' }],
    data: t.rows.map(r => ({ label: String(r.range ?? ''), tip: '', parts: [t.cell(r, 'count')] })),
  }) + (all >= COUNTED ? `<p class="an-sub">CodeMie counts ${num(COUNTED)} sessions at most here.</p>` : '');
}
function skills(a) {
  if (!Array.isArray(a.data?.skills_invoked)) return unknown();
  const rows = listOf(a.data.skills_invoked).map(r => ({ label: String(r.name ?? 'No name'), fig: fig(r.count) }));
  return rows.length ? ranking('skills', { rows }) : nothing(true);
}

// ---------------------------------------------------------------- who
const BY = [['country', 'Country'], ['city', 'City'], ['job-title', 'Job title'], ['primary-skill', 'Primary skill']];
on('an-by-what', el => { S.analytics.what = el.dataset.id; rewind('who'); update(); });
on('an-measure', el => { S.analytics.measure = el.dataset.id; redraw(); });
function who(f) {
  const { what, measure } = S.analytics;
  const cost = measure === 'cost';
  const [id, n] = [what.replace('-', '_'), cost ? 'total_cost' : 'user_count'];
  const order = (a, b) => (b.fig.value ?? -1) - (a.fig.value ?? -1);
  return {
    id: 'who', wide: true, title: BY.find(b => b[0] === what)[1], sub: cost ? 'CLI cost.' : 'People with at least one session.',
    actions: seg('an-measure', 'Measure', [['people', 'People'], ['cost', 'Cost']], measure), asks: [['cli.people', { ...f, by: what }]],
    draw: a => {
      const t = readTable([a]);
      if (!t.rows.length) return empty(t);
      const rows = t.rows.map(r => ({ label: String(r[id] ?? 'No name'), fig: t.cell(r, n) })).sort(order);
      // The report comes by cost, so of a cut one the most people aren't known.
      return ranking('who', { size: 10, cut: t.cut, count: t.count, answers: [a], rows, single: true }) + (t.cut && !cost ? `<p class="an-sub">Among the ${rows.length} that cost the most.</p>` : '');
    },
  };
}

/** The page as sections of parts. */
export function cliInsights() {
  const f = { filters: filters() };
  const { features } = S.account;
  const hours = Array.from({ length: 24 }, (_, h) => h);
  const traced = features?.attribution !== false;
  // These three reports hang on the feature behind the Insights tab, not on this one's.
  const off = features?.insights === false;
  return [
    { parts: [{ id: 'cli-summary', off, bare: true, asks: [['cli.summary', f]], draw: summary }] },
    { parts: [
      ...(traced ? [heatPart(f)] : [
        events('weekdays', 'Activity by weekday', 'cli.weekdays', f, 'weekday', WEEKDAYS, DAYS, i => WEEKDAYS[i]),
        events('hours', 'Activity by hour', 'cli.hours', f, 'hour', hours, hours.map(hourName), i => (i % 3 ? '' : String(i).padStart(2, '0'))),
      ]),
      { id: 'agents', off, title: 'Coding agents', sub: 'By what they did, in events.', asks: pagesOf('agents', 'cli.agents', f), draw: names('agents', 'client_name', 'total_usage', true) },
      { id: 'depth', title: 'Session depth', sub: 'Sessions by their number of prompts.', asks: [['cli.depth', f]], draw: depth },
      { id: 'tools', off, title: 'Most used tools', sub: 'Sessions that used each tool.', asks: pagesOf('tools', 'cli.tools', f), draw: names('tools', 'tool_name', 'session_count', false) },
      ...(traced ? [{ id: 'skills', title: 'Top skills', sub: `The ones coding agents loaded most, ten at most${overMost() ? `, ${during(true)}` : ''}.`, asks: [['ai.tools', f]], draw: skills }] : []),
    ] },
    ...(seesOthers() && features?.people !== false ? [{
      title: 'Who uses coding agents', sub: `By their profile in the company directory.${traced ? ' For each person’s results, see AI Attribution.' : ''}`,
      actions: seg('an-by-what', 'Group by', BY, S.analytics.what), parts: [who(f)],
    }] : []),
  ];
}
export const noSessions = a => !!a?.at && isZero(metric(a, 'unique_sessions'));
