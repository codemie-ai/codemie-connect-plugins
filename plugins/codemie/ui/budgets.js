// Analytics → Insights → Your budgets, one panel: the user's own side by side, and their projects
// folded into one line that opens to a table. Colour and a word come from 80% of a limit on; what
// CodeMie doesn't know in full has a quiet mark, told once at the end.
import { count, esc, exact, icon, on, redraw, S } from './kit.js';
import { projectTitle } from './account.js';
import { dash, dayName, fig, isDay, isPart, listOf, marked, say, show, today } from './figures.js';
import { grid, listState } from './grid.js';

const [NEAR, FULL] = [80, 100];
/** Money spent of a limit of 0: over it, by no share that could be told. */
const PAST = Number.MAX_VALUE;
/** So many projects stand in the table without a search box and heads that sort. */
const FEW = 8;

// ---------------------------------------------------------------- the rows as budgets
/** What stands in brackets after the name says what a budget is for; nothing there is the platform. */
const KINDS = new Map([['', 'Platform'], ['cli', 'CLI'], ['premium', 'Premium']]);
const kindName = kind => KINDS.get(kind.toLowerCase()) ?? kind[0].toUpperCase() + kind.slice(1);
/** A name as `[who, kind]`. */
function cut(name) {
  const at = name.endsWith(')') ? name.lastIndexOf(' (') : -1;
  const kind = at > 0 ? name.slice(at + 2, -1).trim() : '';
  return kind ? [name.slice(0, at), kind] : [name, ''];
}
/** The rows as budgets, those of the user apart. A kind nobody knows yet is one when the name before
 *  it is somebody's; else the brackets belong to a project's name. */
function readBudgets(rows) {
  const list = listOf(rows).filter(r => typeof r.project_name === 'string');
  const isKind = kind => KINDS.has(kind.toLowerCase());
  const names = new Set([S.account.username, ...(S.account.projects ?? []).map(p => p.name), ...list.map(r => cut(r.project_name)).filter(([, kind]) => isKind(kind)).map(([who]) => who)]);
  const all = list.map(r => {
    const name = r.project_name;
    const [who, kind] = cut(name);
    return names.has(name) || !(isKind(kind) || names.has(who)) ? budgetOf(r, name, '') : budgetOf(r, who, kind);
  });
  const isMine = b => !!S.account.username && b.who === S.account.username;
  return { own: inOrder(all.filter(isMine)), others: all.filter(b => !isMine(b)) };
}
const RANK = [...KINDS.values()];
const rank = kind => (RANK.includes(kind) ? RANK.indexOf(kind) : RANK.length);
const inOrder = list => [...list].sort((a, b) => rank(a.kind) - rank(b.kind));

/** `level`: how much of the limit is used, in percent, or null; `free`: there is no limit. The user's
 *  own spending is `spent`; how much of a shared limit all have used only CodeMie knows. */
function budgetOf(r, who, kind) {
  const shared = r.is_shared_limit === true;
  const spent = fig(r.current_spending, 'money', { partial: isPart(r) });
  const limit = fig(r.budget_limit, 'money', { why: 'The limit isn’t known' });
  const day = isDay(r.budget_reset_at) && r.budget_reset_at.slice(0, 10) >= today() ? dayName(r.budget_reset_at.slice(0, 10)) : '';
  return { who, kind: kindName(kind), shared, spent, limit, day, level: levelOf(r), free: r.budget_limit === null };
}
/** How much of its limit a row has used. main.js, which has to be one file, has the same words. */
function levelOf({ total, current_spending, budget_limit, is_shared_limit }) {
  const [told, spent, limit] = [total, current_spending, budget_limit].map(n => (Number.isFinite(n) ? n : null));
  const shared = is_shared_limit === true;
  if (budget_limit === null || (!shared && spent === null)) return null;
  if (limit === 0) return spent > 0 ? PAST : shared ? null : 0;
  const own = spent === null || limit === null ? null : spent / limit * 100;
  // CodeMie rounds: its 0 may be a little, which the user's own spending tells.
  const level = told || (told === 0 ? own ?? 0 : shared ? null : own);
  return level && Math.max(level, 0);
}

// ---------------------------------------------------------------- words
const toneOf = level => (level >= FULL ? ' an-over' : level >= NEAR ? ' an-near' : '');
const stateOf = level => (level > FULL ? 'Over the limit' : level === FULL ? 'Limit reached' : level >= NEAR ? 'Near the limit' : '');
const percent = level => fig(level, 'percent');
const isShare = ({ level, limit }) => level !== null && limit.value !== 0;
/** The day of all of these, '' when they have several or one has none. */
const oneDay = list => (list.every(b => b.day === list[0].day) ? list[0]?.day ?? '' : '');
/** The highest level that is known, or null. */
const highest = budgets => budgets.reduce((most, { level }) => (level === null || level < most ? most : level), null);
/** When the budgets of the report start again, once for all of them; '' when that differs. */
export function startAgain(rows) {
  const { own, others } = readBudgets(rows);
  const all = [...own, ...others];
  if (oneDay(all)) return `${all.length > 1 ? 'They start' : 'It starts'} again on ${oneDay(all)}.`;
  return oneDay(own) && `Yours ${own.length > 1 ? 'start' : 'starts'} again on ${oneDay(own)}.`;
}

/** The bar of a budget; one whose use isn't known is hatched, as in the charts. */
function meter({ level, free }, label, text) {
  if (level === null) return `<div class="an-meter ${free ? 'off' : 'none'}"></div>`;
  const width = Math.min(Math.max(level, 0), 100);
  const state = stateOf(level);
  return `<div class="an-meter" role="meter" aria-label="${esc(label)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.floor(width)}"`
    + ` aria-valuetext="${esc(text + (state && `, ${state.toLowerCase()}`))}">${width ? `<i style="width:${width}%"></i>` : ''}</div>`;
}
const spentOf = ({ spent, limit, free }) => (free ? `${say(spent)} spent` : `${say(spent)} of ${say(limit)}`);
const spentHtml = ({ spent, limit, free }) => `<b>${marked(spent)}</b> ${free ? 'spent' : `of ${show(limit)}`}`;

// ---------------------------------------------------------------- the user's own
function left({ level, free, spent, limit }) {
  if (free) return 'No limit';
  if (spent.value === null) return 'How much is used isn’t known';
  if (limit.value === null) return 'How much is left isn’t known';
  if (limit.value === 0 && !level) return 'Nothing can be spent here';
  const rest = limit.value - spent.value;
  const state = stateOf(level);
  if (level >= FULL) return state + (level > FULL && rest < 0 ? ` by ${say(fig(-rest, 'money'))}` : '');
  return `${state && `${state}, `}${say(fig(rest, 'money'))} left`;
}
function ownPart(b, day) {
  const name = b.kind === KINDS.get('premium') ? 'Premium models' : b.kind;
  const share = isShare(b);
  return `<section class="an-own-part${toneOf(b.level)}"><div class="an-pair"><h3 class="an-label">${esc(name)}</h3>${day && b.day ? `<small>until ${esc(b.day)}</small>` : ''}</div>`
    + `<p class="an-sum">${spentHtml(b)}</p>`
    + `${meter(b, `Your ${name} budget`, spentOf(b) + (share ? `, ${say(percent(b.level))} used` : ''))}`
    + `<div class="an-pair an-sub"><p>${toneOf(b.level) && icon('alert')}<span>${left(b)}</span></p>${share ? `<span>${show(percent(b.level))}</span>` : ''}</div></section>`;
}

// ---------------------------------------------------------------- the projects
/** The projects, the fullest first: `{who, name, budgets, level}`. */
function projectsOf(budgets) {
  const all = new Map();
  for (const b of budgets) all.set(b.who, [...(all.get(b.who) ?? []), b]);
  return [...all].map(([who, list]) => ({ who, name: projectTitle(who), budgets: list, level: highest(list) }))
    .sort((a, b) => (b.level ?? -1) - (a.level ?? -1) || a.name.localeCompare(b.name));
}
/** The projects in a few words. */
function inShort(projects) {
  const [reached, near] = [projects.filter(p => p.level >= FULL), projects.filter(p => p.level >= NEAR && p.level < FULL)].map(l => l.length);
  if (reached || near) return [reached && `${reached} reached a limit`, near && `${near} near ${reached ? 'one' : 'a limit'}`].filter(Boolean).join(', ');
  const [top] = projects;
  const all = projects.flatMap(p => p.budgets);
  // Of a limit of 0 nothing is missing.
  const open = all.filter(b => b.limit.value !== 0);
  const gaps = open.some(b => !b.free && b.level === null);
  if (all.every(b => b.free)) return 'no limits';
  if (!open.length) return 'nothing can be spent';
  if (gaps && highest(open) === null) return 'how much is used isn’t known';
  if (!top.level) return gaps ? 'nothing spent that CodeMie knows of' : all.some(b => b.spent.value) ? 'nothing spent of any limit' : 'nothing spent yet';
  return `highest ${gaps ? 'known ' : ''}at ${show(percent(top.level))} of ${esc(top.budgets.find(b => b.level === top.level).kind)} in <bdi>${esc(top.name)}</bdi>`;
}
/** A budget in the table. `mixed`: some limits are shared and some aren't; `day`: the row has several. */
function share(p, b, { mixed, day }) {
  const { shared, spent, limit, level, free } = b;
  const label = `${p.name}, ${b.kind}`;
  const sum = free ? `<b>${marked(spent)}</b> spent, no limit` : limit.value === 0 ? `<b>${show(limit)}</b> limit` : shared ? `<b>${show(percent(level))}</b> of ${show(limit)}` : spentHtml(b);
  const state = stateOf(level);
  const notes = [
    state && `<span>${icon('alert')}${state}</span>`, shared && !free && spent.value ? `<span>You ${marked(spent)}</span>` : '',
    mixed && !shared && !free ? '<span>Your own limit</span>' : '', day && b.day ? `<span>until ${esc(b.day)}</span>` : '',
  ].join('');
  return `<div class="an-share${toneOf(level)}"><p data-kind="${exact(b.kind)}">${sum}</p>${free || limit.value === 0 ? '' : meter(b, label, shared ? `${say(percent(level))} used by everyone` : spentOf(b))}${notes && `<p class="an-sub">${notes}</p>`}</div>`;
}
/** `day`: the day all of them start again, when nothing above the table says it. */
function table(projects, day) {
  const all = projects.flatMap(p => p.budgets);
  const [common, single] = [all.some(b => b.shared), all.some(b => !b.shared && !b.free)];
  const several = !oneDay(all);
  const of = (p, kind) => p.budgets.filter(b => b.kind === kind);
  const about = [
    common ? `A project’s limits are shared${single ? ', except where it says “Your own limit”' : ''}: each bar shows what everyone in it has used.` : single ? 'These limits are yours alone.' : '',
    all.some(b => b.shared && b.spent.value) ? '“You” is your own part.' : '',
    day && `They start again on ${esc(day)}.`,
  ].filter(Boolean).join(' ');
  return `${about && `<p class="an-about">${about}</p>`}${grid('budgets', {
    label: 'Budgets of your projects', rows: projects, find: 'Find a project', size: FEW, fixed: projects.length <= FEW,
    columns: [
      { id: 'name', head: 'Project', text: p => p.name, html: p => `<span class="an-who" title="${esc(p.name)}">${esc(p.name)}</span>${p.who.includes('@') ? '<small>Personal project</small>' : ''}${several && oneDay(p.budgets) ? `<small>until ${esc(oneDay(p.budgets))}</small>` : ''}` },
      ...inOrder(all).map(b => b.kind).filter((kind, i, kinds) => kinds.indexOf(kind) === i).map(kind => ({
        id: kind, head: kind, fig: p => percent(highest(of(p, kind))),
        html: p => of(p, kind).map(b => share(p, b, { mixed: common && single, day: several && !oneDay(p.budgets) })).join('') || dash('No budget for this'),
      })),
    ],
  })}`;
}
on('an-fold', el => { listState('budgets').open = el.getAttribute('aria-expanded') !== 'true'; redraw(); });

/** The panel for the report's rows, '' when they hold no budget. */
export function budgetPanel(rows) {
  const { own, others } = readBudgets(rows);
  if (!own.length && !others.length) return '';
  const projects = projectsOf(others);
  const warns = projects.some(p => p.level >= NEAR);
  // Who opened or closed it decides; else a project near its limit does.
  const isOpen = listState('budgets').open ?? warns;
  const seen = [...own, ...(isOpen ? others.filter(b => (b.shared ? b.spent.value : b.free || b.limit.value !== 0)) : [])];
  const day = oneDay([...own, ...others]) ? '' : oneDay(others);
  return `<div class="panel an-budgets">${own.length ? `<div class="an-own">${own.map(b => ownPart(b, !oneDay(own))).join('')}</div>` : ''}`
    + `${projects.length ? `<div class="an-projects"><button type="button" class="an-fold${toneOf(projects[0].level)}" data-act="an-fold" aria-expanded="${isOpen}">${icon('chevron-right')}`
      + `<span><b>${count(projects.length, 'project')}</b>, ${warns ? icon('alert') : ''}${inShort(projects)}</span></button>${isOpen ? table(projects, day) : ''}</div>` : ''}`
    + `${seen.some(b => b.spent.partial) ? '<p class="an-note"><span aria-hidden="true">* </span>CodeMie doesn’t know all of this spending yet, so it may be more.</p>' : ''}</div>`;
}
