// AI Attribution, closer: one person's page and one session's page.
import { back, clock, count as counted, esc, face, facts, panel, S } from './kit.js';
import { projectTitle } from './account.js';
import { estimate, fig, lasted, lines, listOf, readList, say, share, show, tokensOf, when } from './figures.js';
import { line, tiles, timeline, twin } from './charts.js';
import { filters } from './filters.js';
import { pagesOf, ranking } from './grid.js';
import { empty, unknown } from './insights.js';
import { begin, NOWHERE, sessionsPart, success } from './attribution.js';
import { answerTo } from './reports.js';

const PAGES = { 'ai/overview': 'Overview', 'ai/people': 'People', 'ai/repositories': 'Repositories', 'ai/sessions': 'Sessions' };
/** The name of the page `route`: a person's is who it is, as far as that is known. */
const nameOf = route => PAGES[route] ?? (route.startsWith('ai/person/') ? personAt(route.slice('ai/person/'.length))?.mail || 'The person' : 'Analytics');
const head = (route, picture, title, text) => `${back(nameOf(route), `analytics/${route}`)}<header class="detail-head">${picture}<div class="grow"><h1 tabindex="-1">${esc(title)}</h1><p class="muted">${esc(text)}</p></div></header>`;

// ---------------------------------------------------------------- a person
/** Who the address names; null when it is a short name the page no longer knows. */
export const personAt = as => S.analytics.known.get(as) ?? (as && !as.startsWith('~') ? { id: as, mail: '' } : null);
const narrow = as => { const p = personAt(as); return { people: [p.id] }; };
export function personHead(as, from) {
  const p = personAt(as);
  const seen = p.mail || listOf(answerTo(sessionsPart('sessions-of', {}, { more: narrow(as) }).asks[0])?.data?.sessions)[0]?.developer_name;
  return head(from, face(seen || '?', { size: 'l', round: true }), seen || 'One person', 'What coding agents did for this person.');
}
function personFigures(a) {
  const k = a.data?.kpis ?? {};
  return tiles([
    { label: 'Sessions', fig: fig(k.total_sessions) }, { label: 'Est. cost', fig: estimate(k, 'total_cost_usd') }, { label: 'Turns', fig: fig(k.total_turns) },
    { label: 'Net lines', fig: lines(k.net_lines) }, { label: 'Tool success', fig: success(k.tool_call_success_rate, k.total_tool_calls) },
  ]);
}
function repositories(answers) {
  const t = readList(answers);
  return t.rows.length ? ranking('repos-of', { rows: t.rows.map(r => ({ label: r.repository || NOWHERE, fig: fig(r.session_count), note: r.project_name ? projectTitle(r.project_name) : '' })), cut: t.cut, count: t.count, answers, size: 6 }) : empty(t, true);
}
function models(a) {
  if (!Array.isArray(a.data?.model_breakdown)) return unknown();
  const rows = listOf(a.data?.model_breakdown).map(r => ({ label: String(r.model_name ?? 'No name'), fig: fig(r.session_count) }));
  return rows.length ? ranking('models-of', { rows, size: 6 }) : empty({ known: true }, true);
}
export function personParts(as) {
  const more = narrow(as);
  const f = { filters: filters(more) };
  return [
    { parts: [{ id: 'person', bare: true, asks: [['ai.overview', f]], draw: personFigures }] },
    { parts: [
      { id: 'repos-of', title: 'Repositories', sub: 'By sessions.', asks: pagesOf('repos-of', 'ai.repositories', f), draw: (...answers) => repositories(answers) },
      { id: 'models-of', title: 'Models', sub: 'By sessions.', asks: [['ai.overview', f]], draw: models },
      sessionsPart('sessions-of', {}, { people: false, more }),
    ] },
  ];
}

// ---------------------------------------------------------------- a session
const POINTS = 40;
/** So much of a prompt is the page's title; a longer one is shown in full below. */
const TITLE = 140;
const TOKENS = ['input_tokens', 'output_tokens', 'cache_read_tokens', 'cache_creation_tokens'];
const askFor = id => ['ai.session', { filters: { period: 'last_30_days' }, session: id }];
/** What had come together after each request to the model: `[{at, n, fig}]`. A kind of token that a
 *  request doesn't name is one its model doesn't have; a request without any figure is a gap.
 *  `partial`: the requests' own figures are parts already. */
function grown(requests, kind, value, partial = false) {
  let sum = 0;
  let some = false;
  return requests.map((e, i) => {
    const v = value(e);
    if (v === null) partial = true; else { some = true; sum += v; }
    return { n: i + 1, at: clock(e.timestamp), fig: fig(some ? sum : null, kind, { partial }) };
  });
}
const thinned = list => { const step = Math.ceil(list.length / POINTS); return list.filter((_, i) => (list.length - 1 - i) % step === 0); };
const ofAgents = s => listOf(s.events).some(e => e.event_type === 'subagent_totals');
/** What a curve leaves out of the session: that of its agents, or what no request accounts for. */
function lacks(s, list, whole) {
  if (ofAgents(s)) return ' What its agents used is not in here.';
  return whole.value !== null && list.at(-1).fig.value < whole.value * 0.99 ? ' The requests add up to less than the whole session.' : '';
}
const growth = (ask, id, title, sub, kind, list) => ({
  id, title, sub, asks: [ask],
  draw: () => line({ label: title, kind, data: thinned(list).map((p, i, all) => ({ label: i === 0 || i === all.length - 1 ? String(p.n) : '', tip: `Request ${p.n}${p.at ? `, ${p.at}` : ''}`, fig: p.fig })) }),
  twin: () => twin(['Request', title], thinned(list).map(p => [`${p.n}${p.at ? `, ${esc(p.at)}` : ''}`, show(p.fig)])),
});

function sessionFigures(a) {
  const s = a.data ?? {};
  const requests = listOf(s.events).filter(e => e.event_type === 'api_request').length;
  const [cost, reread, calls] = [estimate(s), estimate(s, 'cache_read_cost_usd'), fig(s.tool_calls_total ?? s.tool_call_count)];
  const failed = calls.value !== null && fig(s.tool_calls_success).value !== null ? calls.value - s.tool_calls_success : 0;
  const time = lasted(s.duration_ms);
  return `${tiles([
    { label: 'Est. cost', fig: cost }, { label: 'Cache re-read cost', fig: reread, note: share(reread, cost) && `${share(reread, cost)} of the cost` },
    { label: 'Duration', ...(time ? { html: esc(time) } : { fig: fig(null, 'count', { why: 'Not reported' }) }), note: lasted(s.active_ms) && `${lasted(s.active_ms)} of it active` },
    { label: 'Tokens', fig: tokensOf(s) }, { label: 'Turns', fig: fig(s.turns, 'count', { why: 'Not reported' }) },
    // The report's own count of requests is always 0.
    { label: 'Requests to the model', fig: fig(requests || null, 'count', { why: 'Not reported' }), note: requests && ofAgents(s) ? 'Without those of its agents' : '' },
    { label: 'Tool calls', fig: calls, note: failed > 0 ? `${failed} of them failed` : '' }, { label: 'Net lines', fig: lines(s.net_lines) },
  ])}<div class="panel">${facts([
    ['Started', when(s.start_time)], ['Person', s.developer_name || s.user_email], ['Repository', s.repository || NOWHERE], ['Branch', s.branch], ['Agent', s.harness_name], ['Model', s.model_name],
    ['Framework', s.delivery_framework], ['Agents it started', s.agent_count ? counted(s.agent_count, 'agent') : ''], ['Skills it loaded', s.skill_count ? counted(s.skill_count, 'skill') : ''],
  ], 'an-facts')}</div>${String(s.prompt ?? '').trim().length > TITLE ? panel('Prompt', `<p class="prose long">${esc(s.prompt)}</p>`) : ''}`;
}
const ROWS = 60;
/** The report holds so many tools at most. */
const TOOLS = 20;
/** What ran when. A start before the session or past its end is held at its edge. */
function spans(s) {
  const list = listOf(s.dispatches);
  const ends = list.map(d => (d.start_offset_ms ?? 0) + (d.duration_ms ?? 0));
  const whole = list.find(d => d.kind === 'session')?.duration_ms || s.duration_ms || ends.reduce((a, b) => Math.max(a, b), 1);
  const hold = v => Math.min(Math.max(v / whole * 100, 0), 100);
  return {
    whole,
    rows: list.slice(0, ROWS).map(d => {
      const from = Math.min(hold(d.start_offset_ms ?? 0), 99.5);
      const cost = estimate({ ...s, cost_usd: d.cost_usd });
      return {
        label: String(d.label ?? d.kind ?? ''), sub: d.kind !== 'session', left: from,
        width: Math.max(hold((d.start_offset_ms ?? 0) + (d.duration_ms ?? 0)) - from, 0.5),
        words: `${lasted(d.duration_ms) || 'time not reported'}${cost.value === null ? '' : ` · ${say(cost)}`}`,
      };
    }),
  };
}
function sessionTools(a) {
  return ranking('session-tools', { rows: listOf(a.data.tools).map(t => ({ label: String(t.tool_name ?? 'No name'), fig: fig(t.call_count), note: t.call_count > t.success_count ? `${t.call_count - t.success_count} failed` : '' })) });
}
export function sessionHead(id, from) {
  const s = answerTo(askFor(id))?.data;
  return head(from, '', s ? begin(s.prompt, TITLE) || 'A session without a prompt' : 'Session', s ? 'The figures of one session. Money is an estimate from catalogue prices.' : '');
}
export function sessionParts(id) {
  const ask = askFor(id);
  const s = answerTo(ask)?.data;
  const figures = { id: 'session', bare: true, asks: [ask], draw: sessionFigures };
  if (!s) return [{ parts: [figures] }];
  const events = listOf(s.events);
  const requests = events.filter(e => e.event_type === 'api_request');
  const known = v => fig(v).value;
  const tokens = grown(requests, 'tokens', e => { const all = TOKENS.map(k => known(e[k])).filter(v => v !== null); return all.length ? all.reduce((n, v) => n + v, 0) : null; });
  const cost = grown(requests, 'money', e => known(e.cost_usd), s.cost_incomplete === true);
  const time = spans(s);
  return [{ parts: [figures] }, { parts: [
    ...(tokens.length > 1 && tokens.at(-1).fig.value !== null ? [growth(ask, 'tokens', 'Tokens', `Added up request by request.${lacks(s, tokens, tokensOf(s))}`, 'tokens', tokens)] : []),
    ...(cost.length > 1 && cost.at(-1).fig.value !== null && s.cost_available !== false ? [growth(ask, 'cost', 'Est. cost', `Added up request by request.${lacks(s, cost, estimate(s))}`, 'money', cost)] : []),
    ...(time.rows.length > 1 ? [{
      id: 'timeline', wide: true, title: 'Timeline', sub: `What ran when.${listOf(s.dispatches).length > ROWS ? ` The first ${ROWS} of ${listOf(s.dispatches).length}.` : ''}`, asks: [ask],
      draw: () => timeline(time.rows, [clock(s.start_time) || 'Start', clock(Date.parse(s.start_time) + time.whole) || 'End']),
    }] : []),
    ...(listOf(s.tools).length ? [{ id: 'session-tools', wide: true, title: 'Most used tools', sub: listOf(s.tools).length < TOOLS ? 'Calls in this session.' : `Calls in this session, the top ${TOOLS} tools.`, asks: [ask], draw: sessionTools }] : []),
  ] }];
}
