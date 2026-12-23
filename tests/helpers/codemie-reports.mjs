// Invented reports in the shapes CodeMie's server sends them (`data`, `metadata` as `meta`, its
// top-level `pagination` as `page`): figures that are null or partial, columns nobody asked for,
// days without data left out. `reports()` answers every report of the analytics pages.
const META = { timestamp: '2026-12-22T14:00:00Z', data_as_of: '2026-12-22T14:00:00Z', filters_applied: {}, execution_time_ms: 31 };
const AI_META = { timestamp: '2026-12-22T14:00:00Z', data_as_of: '2026-12-21', execution_time_ms: 210, unpriced_models: [], catalog_source: 'litellm', cost_incomplete: false };

/** Metrics: `[id, value, format, more]`. */
export const metrics = (...list) => ({
  data: { metrics: list.map(([id, value, format = null, more = {}]) => ({ id, label: `Label of ${id}`, type: 'number', format, value, description: null, fixed_timeframe: null, secondary_metrics: null, ...more })) },
  meta: META, page: null,
});
/** A table: `columns` are `[id, format, type]`. */
export const table = (columns, rows, { totals = null, page = {} } = {}) => ({
  data: { columns: columns.map(([id, format = null, type = 'number']) => ({ id, label: `Label of ${id}`, type, format, description: null })), rows, ...(totals ? { totals } : {}) },
  meta: META, page: { page: 0, per_page: 100, total_count: rows.length, has_more: false, ...page },
});
/** A report of AI Attribution. */
export const ai = (data, meta = {}) => ({ data, meta: { ...AI_META, ...meta }, page: null });
/** The error the service answers with, thrown inside a report's function. */
export const refuse = (code, message = `the service says ${code}`) => { throw Object.assign(new Error(message), { code }); };

/** The flags of money in `column` of a row or of the totals: `null` is no figure. `lower`: a value
 *  that comes with `spend_unavailable`, when a part of its sum is unknown. */
export const flags = (column, { lower = false, none = false } = {}) => ({ [`${column}_spend_unavailable`]: lower || none, [`${column}_spend_partial`]: lower, [`${column}_spend_missing_amount`]: null });

const LISTS = { subscription_types: ['codemie'], project_origins: ['linked_folder'] };
const PRICED = { cost_incomplete: false, unpriced_models: [], cost_unknown: null };
const MONEY = 'currency';
const NUMBER = 'number';

/** A row of `spend.projects` or `spend.people`: what assistants, workflows, sources and the CLI cost, and all. */
export const spent = (name, who, [assistant, workflow, source, cli, total], more = {}) => ({
  [name]: who, unique_users: 4, unique_projects: 2, assistant_cost: assistant, workflow_cost: workflow, datasource_cost: source, cli_cost: cli, total_cost: total,
  assistant_tokens: 1000, workflow_tokens: 0, datasource_tokens: 0, llm_tokens: 1000, surprise: 'extra',
  ...Object.assign({}, ...Object.entries({ assistant_cost: assistant, workflow_cost: workflow, datasource_cost: source, cli_cost: cli, total_cost: total }).map(([column, v]) => flags(column, { none: v === null }))), ...more,
});
export const spentColumns = (name, other) => [[name, null, 'string'], [other], ['assistant_cost', MONEY], ['workflow_cost', MONEY], ['datasource_cost', MONEY], ['cli_cost', MONEY], ['total_cost', MONEY], ['assistant_tokens'], ['brand_new_column']];

/** A row of `ai.projects`, `ai.repositories` or `ai.branches`; `where` has its names. */
export const place = (where, more = {}) => ({
  ...where, session_count: 11, turns: 160, cost_usd: 22.9, files_changed: 120, lines_added: 2400, lines_removed: 700, net_lines: 1700,
  tool_calls: 980, tool_calls_success: 951, tool_success_rate: 97, ...LISTS, ...PRICED, ...more,
});
/** `ai.projects`, `ai.repositories`, `ai.branches`: the rows and their own paging. */
export const places = (rows, paging = {}, meta) => ai({ rows, pagination: { page: 0, per_page: 100, total_count: rows.filter(r => (r.project_name ?? r.repository ?? r.branch) !== null).length, has_more: false, ...paging } }, meta);
export const coder = (id, more = {}) => ({
  developer_name: `${id}@example.com`, user_email: `${id}@example.com`, session_count: 18, input_tokens: 300_000, output_tokens: 160_000, cost_usd: 40.2,
  cache_read_tokens: 21_000_000, cache_creation_tokens: 900_000, turns: 240, tool_calls: 1700, last_active: '2026-12-20T16:40:00Z', user_id: `u-${id}`,
  tool_success_rate: 97.1, top_model: 'Plain model', net_lines: 2100, daily_activity: [], ...LISTS, ...PRICED, ...more,
});
export const session = (id, more = {}) => ({
  trace_id: id, developer_name: 'mira.holt@example.com', user_email: 'mira.holt@example.com', repository: 'harbor/api', branch: 'main', prompt: `Prompt of ${id}`,
  start_time: '2026-12-20T15:58:00Z', duration_ms: 2_520_000, model_name: 'Plain model', turns: 14, summary_state: 'final', summary_metrics: [],
  tool_call_count: 90, tool_calls_total: 96, api_call_count: 71, input_tokens: 21_000, output_tokens: 18_000, cache_read_tokens: 4_300_000, cache_creation_tokens: 120_000,
  ctx_per_call: 60_563, cost_usd: 3.42, cost_available: true, cost_incomplete: false, unpriced_models: [], net_lines: 212, bloat_pct: 37.7,
  delivery_framework: 'Tide charts', subscription_type: 'codemie', project_origin: 'linked_folder', route_note: null, routing_label: null, ...more,
});
export const sessions = (list, more = {}) => ai({ sessions: list, page: 0, per_page: 100, total: list.length, ...more });

export const kpis = (more = {}) => ({
  total_sessions: 42, total_cost_usd: 96.4, api_cost_usd: 60.1, subscription_cost_usd: 36.3, duration_ms: 90_300_000, total_turns: 610, total_tool_calls: 4100,
  tool_call_success_rate: 96.4, total_files_changed: 380, net_lines: 5120, dead_sessions: 6, total_input_tokens: 820_000, total_output_tokens: 410_000,
  total_cache_creation_tokens: 2_100_000, total_cache_read_tokens: 51_000_000, total_tokens: 54_330_000, cache_read_cost_usd: 25.5, bloat_pct: 26.5,
  avg_context_per_call: 61_200, ...PRICED, ...LISTS, ...more,
});
export const overview = (more = {}, meta) => ai({
  kpis: kpis(), daily_buckets: [{ day: '2026-12-18', net_lines: 310, ...LISTS }, { day: '2026-12-20', net_lines: -40, ...LISTS }],
  model_breakdown: [{ model_name: 'Plain model', session_count: 30, ...LISTS }, { model_name: 'Deep model', session_count: 12, ...LISTS }], ...more,
}, meta);

/** Eight three-hour steps of the week, the last with a gap. */
const WEEK = Array.from({ length: 8 }, (_, i) => ({
  time: new Date(Date.UTC(2026, 11, 21, i * 3)).toISOString().replace('.000Z', '+00:00'),
  assistants_spent: 1.25, workflows_spent: 0.5, datasources_spent: i === 7 ? null : 0.25, cli_spent: i === 7 ? null : 4.8,
}));
export const week = rows => table([['time', null, 'string'], ['assistants_spent', MONEY], ['workflows_spent', MONEY], ['datasources_spent', MONEY], ['cli_spent', MONEY]], rows);

export const session1 = {
  ...session('tr-1'), api_call_count: 0, ctx_per_call: 0,
  events: [
    { timestamp: '2026-12-20T15:58:04Z', event_type: 'api_request', model_name: 'Plain model', input_tokens: 300, output_tokens: 200, cache_read_tokens: 500, cache_creation_tokens: null, reasoning_tokens: null, cost_usd: 0.5, tool_name: null },
    { timestamp: '2026-12-20T15:58:20Z', event_type: 'tool_call', model_name: null, input_tokens: null, output_tokens: null, cache_read_tokens: null, cache_creation_tokens: null, reasoning_tokens: null, cost_usd: null, tool_name: 'Read' },
    { timestamp: '2026-12-20T15:59:00Z', event_type: 'api_request', model_name: 'Plain model', input_tokens: 1000, output_tokens: 1000, cache_read_tokens: 0, cache_creation_tokens: 0, reasoning_tokens: null, cost_usd: 1, tool_name: null },
  ],
  dispatches: [
    { label: 'Session', kind: 'session', start_offset_ms: 0, duration_ms: 2_520_000, cost_usd: 3.42, input_tokens: 21_000, output_tokens: 18_000, cache_read_tokens: 4_300_000, cache_creation_tokens: 120_000 },
    { label: 'Explore', kind: 'agent', start_offset_ms: 630_000, duration_ms: 1_260_000, cost_usd: null, input_tokens: null, output_tokens: null, cache_read_tokens: null, cache_creation_tokens: null },
    { label: '/review', kind: 'command', start_offset_ms: -5000, duration_ms: null, cost_usd: null, input_tokens: null, output_tokens: null, cache_read_tokens: null, cache_creation_tokens: null },
  ],
  tools: [{ tool_name: 'Read', call_count: 60, success_count: 58, success_rate: 96.7, ...LISTS }, { tool_name: 'Edit', call_count: 36, success_count: 36, success_rate: 100, ...LISTS }],
  active_ms: 1_500_000, agent_count: 1, skill_count: 0, cache_read_cost_usd: 1.29, tool_calls_success: 94, tool_success_rate: 97.9, harness_name: 'Shell helper',
};

export const reports = () => ({
  budgets: {
    data: {
      columns: [{ id: 'project_name', label: 'Project', type: 'string' }, { id: 'current_spending', label: 'Current', type: 'number', format: MONEY }, { id: 'budget_limit', label: 'Limit', type: 'number', format: MONEY }, { id: 'total', label: 'Total', type: 'number', format: 'percentage' }],
      rows: [
        ['mira.holt', 41.2, 150, 27.47], ['mira.holt (cli)', 45, 50, 90], ['mira.holt (premium)', null, 20, null], ['harbor (cli)', 30, 1000, 64.2, true],
      ].map(([name, now, limit, total, shared = false]) => ({
        project_name: name, current_spending: now, budget_reset_at: '2027-01-01T00:00:00Z', time_until_reset: '9 days 10 hours 0 mins', budget_limit: limit, total,
        is_shared_limit: shared, spend_unavailable: now === null, spend_partial: false, spend_missing_amount: null, is_default: false,
      })),
    },
    meta: META, page: null,
  },
  summary: metrics(
    ['total_money_spent', 1412.375, MONEY, { spend_unavailable: true, spend_partial: true, spend_missing_amount: 3.1 }], ['platform_cost', 112.3, MONEY], ['cli_cost', null, MONEY, { spend_unavailable: true }],
    ['embedding_cost', 1, MONEY], ['total_tokens', 18_250_344, NUMBER], ['total_cached_input_tokens', 9_125_172, NUMBER], ['unique_assistants_invoked', 12, NUMBER], ['skills_invoked', 5, NUMBER], ['mcps_invoked', 3, NUMBER], ['brand_new_metric', 7],
  ),
  'spend.week': week(WEEK),
  'spend.projects': table(spentColumns('project_name', 'unique_users'), [
    spent('project_name', 'harbor', [40, 8, 2, 50, 100]), spent('project_name', 'lantern', [1, null, 2, 60, 63], { unique_users: 7, ...flags('total_cost', { lower: true }) }),
    spent('project_name', 'orchard', [null, null, null, null, null]),
  ], { totals: { total_cost: 163, ...flags('total_cost', { lower: true }) }, page: { per_page: 1000 } }),
  'spend.people': table(spentColumns('user_email', 'unique_projects'), [spent('user_email', 'mira.holt@example.com', [2, 1, 1, 5, 9], { unique_projects: 3 }), spent('user_email', 'dana@example.com', [2, 0, 0, 1, 3])], { totals: { total_cost: 12 }, page: { per_page: 1000 } }),
  'spend.models': table([['model_name', null, 'string'], ['total_cost_usd', MONEY]], [{ model_name: 'Plain model', total_cost_usd: 75 }, { model_name: 'Deep model', total_cost_usd: 25 }, { model_name: 'Quiet model', total_cost_usd: null, ...flags('total_cost_usd', { none: true }) }], { totals: { total_cost_usd: 100, ...flags('total_cost_usd', { lower: true }) }, page: { per_page: 1000 } }),
  'assistants.top': table([['assistant_name', null, 'string'], ['invocations'], ['money_spent', MONEY], ['unique_users'], ['recent_user', null, 'string']], [
    { assistant_name: 'Ledger reader', invocations: 120, money_spent: 8.5, unique_users: 6, recent_user: 'N/A' }, { assistant_name: 'Tide planner', invocations: 80, money_spent: 19, unique_users: 2, recent_user: 'N/A' },
  ]),
  mcp: table([['mcp_name', null, 'string'], ['total_requests']], [{ mcp_name: 'tide-server', total_requests: 40 }], { totals: { total_requests: 1234 }, page: { total_count: 140, has_more: true } }),
  'savings.routing': metrics(['total_original_cost', 10, MONEY], ['total_potential_savings', 42.5, MONEY], ['request_count', 300], ['session_count', 12]),
  'savings.tokens': metrics(['tokens_saved', 2_400_000, NUMBER], ['saved_percent', 31.25, 'percentage'], ['request_count', 90]),

  'cli.summary': metrics(['unique_users', 9], ['dau', 3, null, { fixed_timeframe: 'Last 1 day' }], ['mau', 8, null, { fixed_timeframe: 'Last 1 month' }], ['unique_sessions', 40], ['cli_cost', 100, MONEY], ['unique_projects', 4], ['unique_repos', 11], ['total_tokens', 5]),
  'cli.agents': table([['client_name', null, 'string'], ['total_usage']], [{ client_name: 'Shell helper', total_usage: 900 }, { client_name: 'Pocket coder', total_usage: 100 }]),
  'cli.depth': table([['range', null, 'string'], ['count']], ['1', '2-5', '6-10', '11-20', '21-50', '51-100', '100+'].map((range, i) => ({ range, count: i * 2 }))),
  'cli.tools': table([['tool_name', null, 'string'], ['session_count']], Array.from({ length: 12 }, (_, i) => ({ tool_name: `Tool ${i}`, session_count: 40 - i }))),
  'cli.weekdays': table([['weekday', null, 'string'], ['activity_count']], [{ weekday: 'Mon', activity_count: 5 }, { weekday: 'Wed', activity_count: 8 }]),
  'cli.hours': table([['hour'], ['activity_count']], [{ hour: 9, activity_count: 5 }, { hour: 21, activity_count: 8 }]),
  'cli.people': ({ by }) => { const name = by.replace('-', '_'); return table([[name, null, 'string'], ['user_count'], ['total_cost', MONEY]], [{ [name]: `First ${by}`, user_count: 12, total_cost: 318.4 }, { [name]: 'No HR Data', user_count: 2, total_cost: 400 }]); },

  'ai.overview': overview(),
  'ai.people': ai({ rows: [coder('mira.holt'), coder('dana', { cost_usd: 12, session_count: 30, net_lines: null, user_id: null, cost_incomplete: true })], avg_session_duration_ms: 2_150_000, total_count: 2, chart: null }),
  'ai.projects': places([place({ project_name: 'harbor', repository_count: 2 }), place({ project_name: null, repository_count: 1 }, { session_count: 2, cost_usd: 1 })]),
  'ai.repositories': places([place({ repository: 'harbor/api', project_name: 'harbor' }), place({ repository: null, project_name: 'harbor' }, { session_count: 3, net_lines: null })]),
  'ai.branches': places([place({ branch: 'main' }), place({ branch: null }, { session_count: 1 })]),
  'ai.tools': ai({ tool_usage: [], tokens_by_model: [], skills_invoked: [{ name: 'tide-check', count: 7, ...LISTS }], agent_subtypes: [], slash_commands: [] }),
  'ai.activity': ai({ heat: Array.from({ length: 7 }, (_, y) => Array.from({ length: 24 }, (__, x) => (y === 0 && x === 9 ? 14 : 0))), by_hour: [], by_weekday: [] }),
  'ai.sessions': sessions([session('tr-1'), session('tr-2', { cost_usd: 0, cost_available: false, repository: null, branch: null, net_lines: null, turns: null })]),
  'ai.frameworks': { data: ['Tide charts', 'Pure chat'], meta: null, page: null },
  'ai.session': ai(session1),
});
