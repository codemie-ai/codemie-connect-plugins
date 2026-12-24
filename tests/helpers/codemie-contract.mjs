// What `ctx.codemie.call` takes, op by op, as the service checks it: names, types, which may be
// left out, and who may call (`host`: the host half too, `screen`: only while the page is on
// screen, `dialog`: Connect asks the user first, `asks`: it does at times). `argProblem` says what
// Connect would refuse.
const ID = /^[A-Za-z0-9_-]{1,128}$/;
const FILE = /^[A-Za-z0-9+=._~-][A-Za-z0-9+/=._~-]{0,4095}$/;
const isObject = v => !!v && typeof v === 'object' && !Array.isArray(v);

export const isId = v => typeof v === 'string' && ID.test(v);
export const isToken = v => typeof v === 'string' && FILE.test(v) && !v.split('/').some(p => p === '.' || p === '..');
const text = v => typeof v === 'string';
const words = v => typeof v === 'string' && v.trim() !== '';
/** What somebody typed to search for. */
const typed = v => typeof v === 'string' && [...v.trim()].length <= 300;
const bool = v => typeof v === 'boolean';
const yes = v => v === true;
const count = v => Number.isInteger(v) && v >= 0;
const oneOf = (...list) => v => list.includes(v);
/** What `policy` can be in the answers of `chat.get` and `assistants.get`; null: not found out in time. */
export const isPolicy = oneOf('ask', 'smart', 'auto', null);
const listOf = (is, most = Infinity) => v => Array.isArray(v) && v.length <= most && v.every(x => is(x));
const day = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
const maybe = is => Object.assign(v => v === undefined || v === null || is(v), { optional: true });
/** `null` means “not attributed” here, so it is a value of its own. */
const named = Object.assign(v => v === undefined || v === null || words(v), { optional: true });
/** One of several names in a value: the server parts them at commas. */
const oneName = v => words(v) && !v.includes(',');
const listed = Object.assign(v => v === undefined || v === null || oneName(v), { optional: true });

const PERIODS = ['last_24_hours', 'last_7_days', 'last_30_days', 'last_60_days', 'last_year'];
const page = maybe(count);
/** The reports, each with what it takes besides `report`, `filters` and `refresh`. */
export const REPORTS = {
  budgets: { filters: false }, summary: {}, 'cli.summary': {}, 'spend.week': {},
  'spend.projects': { page }, 'spend.people': { page }, 'spend.models': { page },
  'assistants.top': { page }, mcp: { page }, 'savings.routing': {}, 'savings.tokens': {},
  'cli.agents': { page }, 'cli.depth': { page }, 'cli.tools': { page }, 'cli.weekdays': { page }, 'cli.hours': { page },
  'cli.people': { by: oneOf('country', 'city', 'job-title', 'primary-skill') },
  'ai.overview': {}, 'ai.people': { page }, 'ai.projects': { page, search: maybe(typed) }, 'ai.tools': {},
  'ai.activity': { zone: maybe(words) }, 'ai.efficiency': {},
  'ai.repositories': { page, search: maybe(typed), project: listed },
  'ai.branches': { page, repository: words, project: listed },
  'ai.sessions': {
    page, search: maybe(typed), project: listed, repository: listed, branch: named, framework: maybe(words),
    sort: maybe(oneOf('recent', 'cost', 'context')),
  },
  'ai.frameworks': { filters: false }, 'ai.session': { session: isId },
};

function filterProblem(f) {
  if (!isObject(f)) return '“filters” is missing';
  const wrong = shapeProblem(f, {
    period: maybe(oneOf(...PERIODS)), from: maybe(day), to: maybe(day), projects: maybe(listOf(oneName, 200)), people: maybe(listOf(oneName, 200)),
  });
  if (wrong) return `filters: ${wrong}`;
  if (f.from && f.to && f.from > f.to) return 'filters: “from” is after “to”';
  return f.period && (f.from || f.to) ? 'filters: a period or dates, never both' : '';
}

function reportProblem(args) {
  const extra = Object.hasOwn(REPORTS, args.report) ? REPORTS[args.report] : null;
  if (!extra) return `no report “${args.report}”`;
  const { filters, ...takes } = extra;
  const shape = { report: words, refresh: maybe(bool), ...takes };
  if (filters === false) return shapeProblem(args, shape);
  if (args.branch === null && !words(args.repository)) return 'a “branch” of null needs a “repository”';
  return filterProblem(args.filters) || shapeProblem(args, { ...shape, filters: () => true });
}

const lists = {
  search: maybe(typed), project: maybe(words), category: maybe(isId), page,
};
const none = {};
export const OPS = {
  'account.get': { args: none, host: true },
  'account.signIn': { args: none, screen: true, dialog: true },
  'account.signOut': { args: none, screen: true, dialog: true },
  'projects.search': { args: { search: typed } },

  'assistants.list': {
    either: [
      { scope: oneOf('project', 'marketplace', 'favorites', 'mine'), ...lists, sort: maybe(oneOf('usage', 'name')) },
      { ids: listOf(isId, 50) },
    ],
  },
  'assistants.categories': { args: none },
  'assistants.get': { args: { id: isId } },
  'assistants.icon': { args: { assistant: isId }, screen: true },
  'assistants.favorite': { args: { id: isId, on: bool }, screen: true },
  'models.list': { args: { project: maybe(words), makes: maybe(oneOf('images')) } },
  'sources.list': { args: { project: words } },

  'chat.list': { args: { page }, host: true },
  'chat.search': { args: { query: text } },
  'chat.folders': { args: none },
  'chat.newFolder': { args: { name: words }, screen: true },
  'chat.get': { args: { chat: isId, before: maybe(count) } },
  'chat.step': { args: { chat: isId, turn: count, answer: count, step: words } },
  'chat.send': {
    args: {
      chat: maybe(isId), assistant: isId, text: maybe(text), files: maybe(listOf(isToken, 20)), model: maybe(words),
      skills: maybe(listOf(isId, 10)), sources: maybe(listOf(isId, 20)), web: maybe(bool), code: maybe(bool),
      images: maybe(bool), ask: maybe(yes), turn: maybe(count),
    },
    screen: true, asks: true,
  },
  'chat.next': { args: { stream: words, after: count, epoch: count, length: count } },
  'chat.join': { args: { chat: isId } },
  'chat.running': { args: none, host: true },
  'chat.stop': { args: { chat: isId } },
  'chat.review': { args: { chat: isId }, screen: true, dialog: true },
  'chat.deny': { args: { chat: isId }, screen: true, asks: true },
  'chat.policy': { args: { chat: isId, assistant: isId, policy: oneOf('ask', 'smart', 'auto') }, screen: true, asks: true },
  'chat.rename': { args: { chat: isId, name: words }, screen: true },
  'chat.pin': { args: { chat: isId, on: bool }, screen: true },
  'chat.move': { args: { chat: isId, folder: text }, screen: true },
  'chat.rate': { args: { chat: isId, turn: count, answer: count, mark: v => v === null || v === 'up' || v === 'down', comment: maybe(text) }, screen: true },
  'chat.clear': { args: { chat: isId }, screen: true, dialog: true },
  'chat.remove': { args: { chat: isId }, screen: true, dialog: true },
  'chat.share': { args: { chat: isId }, screen: true, dialog: true },
  'chat.export': { args: { chat: isId, format: oneOf('docx', 'pdf', 'json'), turn: maybe(count), answer: maybe(count) }, screen: true },

  'files.pick': { args: none, screen: true },
  'files.upload': { args: { handles: listOf(words, 20) }, screen: true },
  'files.paste': { args: { name: words, type: text, data: v => typeof v === 'string' && /^[A-Za-z0-9+/]*={0,2}$/.test(v) }, screen: true },
  'files.picture': { args: { file: isToken } },
  'files.diagram': { args: { code: v => typeof v === 'string' && v.length > 0 && v.length <= 20_000 }, screen: true },
  'files.save': { args: { file: isToken }, screen: true },

  'skills.list': { args: { scope: oneOf('project', 'marketplace', 'favorites'), ...lists } },
  'skills.categories': { args: none },
  'skills.get': { args: { id: isId } },
  'skills.file': { args: { id: isId, path: words } },
  'skills.favorite': { args: { id: isId, on: bool }, screen: true },
  'skills.installed': { args: { check: maybe(yes) } },
  'skills.install': { either: [{ id: isId }, { assistant: isId }], screen: true, dialog: true },
  'skills.update': { args: { key: words }, screen: true, dialog: true },
  'skills.remove': { args: { key: words }, screen: true, dialog: true },
  'skills.reveal': { args: { key: words }, screen: true },

  'analytics.get': { check: reportProblem, host: true },
  'analytics.people': { args: { search: typed, projects: maybe(listOf(words)), period: maybe(oneOf(...PERIODS)) } },
};

function shapeProblem(args, shape) {
  for (const key of Object.keys(args)) if (!Object.hasOwn(shape, key)) return `it takes no “${key}”`;
  for (const [key, is] of Object.entries(shape)) {
    if (!is.optional && !Object.hasOwn(args, key)) return `“${key}” is missing`;
    if (!is(args[key])) return `“${key}” can’t be ${JSON.stringify(args[key])}`;
  }
  return '';
}

/** What is wrong with an `Answer`'s `error`, or ''. It goes with the state `error`, when Connect knows the
 *  reason; null says only that the answer failed. */
export function errorProblem({ state, error }) {
  if (error === null) return '';
  if (!isObject(error) || !words(error.code) || !text(error.message)) return 'an answer’s “error” is null or {code, message}';
  return state === 'error' ? '' : `an answer that is “${state}” has no “error”`;
}

/** What is wrong with calling `op` with `args`, or ''. */
export function argProblem(op, args) {
  const def = Object.hasOwn(OPS, op) ? OPS[op] : null;
  if (!def) return `there is no “${op}”`;
  if (!isObject(args)) return 'arguments are an object';
  if (def.check) return def.check(args);
  const wrong = (def.either ?? [def.args]).map(shape => shapeProblem(args, shape));
  if (op === 'assistants.list' && args.sort && args.scope !== 'marketplace') return '“sort” works in the marketplace only';
  if (op === 'chat.send' && args.turn == null && !words(args.text)) return '“text” is needed for a new message';
  if (op === 'chat.send' && args.ask && args.chat) return '“ask” is for a new chat; one that exists has “chat.policy”';
  return wrong.includes('') ? '' : wrong[0];
}
