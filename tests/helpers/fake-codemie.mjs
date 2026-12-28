// A stand-in for Connect's CodeMie service: `ctx.codemie.call(op, args)` over invented data in the
// service's shapes. Every call is checked against the contract (codemie-contract.mjs); an op or an
// argument Connect wouldn't take fails the test at its end, even when the page swallowed the error.
//
//   const fake = fakeCodemie(t, { role: 'admin' });
//   await fake.call('assistants.list', { scope: 'project' });
//   fake.data.assistants[0].about = null;          // the data is yours to change
//   fake.fail('skills.list', 'offline');           // until fake.heal('skills.list')
//   const held = fake.hold('assistants.get');      // the next call waits for held.release()
//   fake.screen = false; fake.answer = false;      // off screen; the user says No in Connect's dialog
//   fake.person = { username: 'oskar.lind' };      // who signs in next, when it is somebody else
//   const { stream } = await fake.call('chat.send', …); fake.write(stream, 'Hello'); fake.end(stream);
//   fake.tick(stream); fake.drop(stream);           // 25 s went by without news; Connect let it go
//   fake.forgets = true;                    // CodeMie stores no answer that was stopped or failed;
//                                           // 'turn': nor its question, when that has no other
//   fake.data.models[1].waits = false;      // its tools can't be made to wait
//   fake.data.chats[0].tooLong = true;      // its running answer is more than Connect can follow
//   fake.dropped.set('h-1', 'plan.pdf'); fake.refused.set('plan.pdf', 'It is too large.');
import assert from 'node:assert/strict';
import { argProblem, errorProblem, isPolicy, OPS } from './codemie-contract.mjs';

export const ORIGIN = 'https://codemie.example.com';
const PER_PAGE = 24;
const TURNS = 30;
/** So many answers at once. */
const STREAMS = 6;
const TOO_LONG = 'This answer is longer than Connect can show. Read it in CodeMie';
const STRICT = ['auto', 'smart', 'ask'];
export const CHANGED = 'This answer has changed in CodeMie since you opened the chat. Open the chat again';
export const BARRED = "This chat asks before every tool, and that can't be kept with this model. Choose another, or the assistant's own";
/** What the host half hears instead of the frame's codes. */
const HOST_CODES = {
  permission: 'permission', not_found: 'not_found', limit: 'limit', signed_out: 'permission', expired: 'permission',
  unavailable: 'permission', offline: 'timeout', slow: 'timeout', busy: 'limit',
};

const failure = (code, message = `the service says ${code}`) => Object.assign(new Error(message), { code });
const copy = v => (v === undefined ? null : structuredClone(v));

/** An assistant in `Assistant`'s shape, with everything `assistants.get` adds. */
export const assistant = (id, more = {}) => ({
  id, name: id, about: `What ${id} does.`, project: 'harbor', type: 'codemie', by: 'Mira Holt', users: 12, likes: 3, copies: 1,
  shared: true, global: false, categories: ['Engineering'], favorite: false, icon: false,
  instructions: 'Answer in short sentences.', model: 'Plain model', starters: ['What changed this week?'],
  tools: [{ kit: 'Tracker', tools: ['Find issue', 'Read issue'] }], mcp: ['tide-server'],
  sources: [{ name: 'Harbor handbook', kind: 'Wiki' }], skills: [{ id: 'sk-digest', name: 'meeting-digest' }],
  helpers: [{ id: 'as-tides', name: 'Tide planner', icon: false }], variables: [{ key: 'TRACKER_TOKEN', about: 'Your tracker sign-in' }],
  policy: 'smart', policyLocked: false, hidesSteps: false, takesFiles: true,
  created: '2026-09-01T08:00:00Z', updated: '2026-12-10T08:00:00Z', ...more,
});
/** A skill in `Skill`'s shape, with everything `skills.get` adds; `texts` are its files' contents. */
export const skill = (id, more = {}) => ({
  id, name: id, about: `What ${id} does.`, project: 'harbor', visibility: 'project', by: 'Oskar Lind', likes: 7, usedBy: 4,
  categories: ['Writing'], updated: '2026-12-12T08:00:00Z', favorite: false,
  content: `# ${id}\n\nRead the notes first.`, kits: ['Tracker'], mcp: ['tide-server'],
  files: [{ path: 'scripts/collect.sh', size: 420, script: true }, { path: 'template.md', size: 90, script: false }],
  assistants: [{ id: 'as-ledger', name: 'Ledger reader' }], created: '2026-10-01T08:00:00Z',
  texts: { 'scripts/collect.sh': 'echo collected', 'template.md': '## Decisions' }, ...more,
});
export const installed = (key, more = {}) => ({
  key, kind: 'skill', id: 'sk-digest', name: 'meeting-digest', agent: 'claude', scope: 'user', folder: null,
  installed: '2026-12-01T08:00:00Z', state: 'ok', ...more,
});
export const answer = (text, more = {}) => ({
  text, steps: [], files: [], assistant: 'as-ledger', state: 'done', date: '2026-12-20T09:00:05Z', seconds: 5,
  input: 1200, output: 300, cost: 0.02, costPending: false, mark: null, error: null, asked: null, ...more,
});
export const turn = (index, asked, answers, more = {}) => ({
  index, user: { text: asked, files: [], date: '2026-12-20T09:00:00Z', ...more }, answers,
});
/** A row of the `budgets` report, as the server sends it. */
export const budget = (name, spent, limit, more = {}) => ({
  project_name: name, current_spending: spent, budget_reset_at: '2027-01-01T00:00:00Z', time_until_reset: '9 days 0 hours 0 mins',
  budget_limit: limit, total: Math.round(spent / limit * 10000) / 100, is_shared_limit: false,
  spend_unavailable: false, spend_partial: false, spend_missing_amount: null, is_default: false, ...more,
});

const FEATURES = {
  approvals: true, webSearch: true, codeInterpreter: true, favorites: true, insights: true, cliInsights: true,
  attribution: true, people: true, routing: true, headroom: true,
};
const NOBODY = {
  state: 'out', origin: null, name: null, username: null, role: null, projects: [],
  features: Object.fromEntries(Object.keys(FEATURES).map(k => [k, null])),
};
const PROJECTS = [{ name: 'harbor', title: 'Harbor' }, { name: 'lantern', title: 'Lantern' }, { name: 'orchard', title: 'Orchard' }];

function seed(role, state, features) {
  const projects = role === 'admin' ? PROJECTS.slice(0, 1).map(p => ({ ...p, admin: true }))
    : PROJECTS.slice(0, 2).map((p, i) => ({ ...p, admin: role === 'project_admin' && i === 0 }));
  return {
    account: state === 'out' ? copy(NOBODY)
      : { state, origin: ORIGIN, name: 'Mira Holt', username: 'mira.holt', role, projects, features: { ...FEATURES, ...features } },
    projects: PROJECTS.map(p => ({ ...p })),
    assistants: [
      assistant('as-ledger', { name: 'Ledger reader', favorite: true }),
      assistant('as-tides', { name: 'Tide planner', shared: false, helpers: [], skills: [] }),
    ],
    /** Of a project that only its author is in. */
    market: [assistant('as-lamp', { name: 'Lamp keeper', project: 'orchard', by: 'Dana Ruiz', global: true, users: 1520 })],
    skills: [skill('sk-digest', { name: 'meeting-digest' }), skill('sk-knots', { name: 'knot-guide', files: [], assistants: [], kits: [], mcp: [] })],
    marketSkills: [skill('sk-lamps', { name: 'lamp-check', project: 'lantern', visibility: 'public', by: 'Dana Ruiz' })],
    categories: [{ id: 'cat-eng', name: 'Engineering' }, { id: 'cat-write', name: 'Writing' }],
    models: [{ id: 'plain', name: 'Plain model', default: true, images: true, waits: true }, { id: 'deep', name: 'Deep model', default: false, images: false, waits: true }],
    /** The ones that make pictures. */
    imageModels: [{ id: 'brush', name: 'Brush', default: true, images: false, waits: true }],
    sources: [{ id: 'src-handbook', name: 'Harbor handbook', kind: 'Wiki' }],
    installed: [installed('in-1')],
    folders: ['Planning'],
    /** So many are on a page of the list; Connect has 200. */
    perPage: 50,
    chats: [
      { id: 'ch-1', name: 'Autumn figures', folder: 'Planning', pinned: true, updated: '2026-12-20T09:00:00Z', assistant: { id: 'as-ledger', name: 'Ledger reader' },
        model: null, turns: [turn(0, 'How did autumn go?', [answer('Better than **summer**.')])], policy: 'smart' },
      { id: 'ch-2', name: 'Low tide on Friday', folder: null, pinned: false, updated: '2026-12-19T09:00:00Z', assistant: { id: 'as-tides', name: 'Tide planner' },
        model: null, turns: [turn(0, 'When is low tide?', [answer('At 14:20.', { assistant: 'as-tides' })])], policy: 'smart' },
    ],
    files: [{ file: 'ZmlsZS0x', name: 'figures.csv', type: 'text/csv', picture: false }],
    picture: 'data:image/png;base64,iVBORw0KGgo=',
    /** What `files.diagram` draws, and the icons by assistant; one without is `null`. */
    diagram: 'data:image/png;base64,iVBORw0KGgo=',
    icons: {},
    people: [{ id: 'user-2', name: 'Dana Ruiz', email: 'dana@example.com' }],
    /** What `analytics.get` answers, by report: `{data, meta, page}`, or a function of the call's
     *  arguments that gives it (or throws). Others give an empty table. */
    reports: {
      budgets: { data: { columns: [], rows: [budget('mira.holt', 41.2, 150), budget('mira.holt (cli)', 10, 50), budget('harbor', 300, 1000, { is_shared_limit: true })] }, meta: {}, page: null },
      summary: { data: { metrics: [{ id: 'total_money_spent', label: 'Money spent', type: 'number', format: 'currency', value: 51.2 }] }, meta: {}, page: null },
    },
  };
}

export function fakeCodemie(t, { role = 'member', state = 'in', features = {} } = {}) {
  const fake = { data: seed(role, state, features), calls: [], problems: [], screen: true, answer: true, dropped: new Map(), refused: new Map() };
  const failing = new Map();
  const held = new Map();
  const live = new Map();
  let made = 0;
  t.after(() => assert.deepEqual(fake.problems, [], 'every call fits the service contract'));

  fake.fail = (op, code, message) => failing.set(op, [code, message]);
  fake.heal = op => failing.delete(op);
  fake.hold = op => {
    let release;
    const gate = new Promise(r => { release = r; });
    held.set(op, [...(held.get(op) ?? []), gate]);
    return { release };
  };
  /** The arguments of every call of `op` so far. */
  fake.asked = op => fake.calls.filter(c => c.op === op).map(c => c.args);

  fake.call = async (op, args = {}) => {
    const wrong = argProblem(op, args);
    fake.calls.push({ op, args: copy(args) });
    if (wrong) {
      fake.problems.push(`${op}: ${wrong}`);
      throw failure('bad', wrong);
    }
    // Whether the page is on screen counts when it asks.
    const isSeen = fake.screen;
    const gate = held.get(op)?.shift();
    if (gate) await gate; else await null;
    if (OPS[op].screen && !isSeen) throw failure('permission');
    if (failing.has(op)) throw failure(...failing.get(op));
    const local = ['account.get', 'account.signIn', 'account.signOut', 'chat.running'].includes(op) || /^skills\.(installed|remove|reveal)$/.test(op);
    if (!local && fake.data.account.state !== 'in') throw failure(fake.data.account.state === 'out' ? 'signed_out' : 'expired');
    if ((OPS[op].dialog || needsYes[op]?.(args)) && !fake.answer) throw failure('cancelled');
    const got = await answers[op](args);
    const turns = { 'chat.get': got?.turns, 'chat.next': got?.turn && [got.turn] }[op] ?? [];
    for (const a of turns.flatMap(x => x?.answers ?? [])) if (a?.state && errorProblem(a)) fake.problems.push(`${op}: ${errorProblem(a)}`);
    return copy(got);
  };
  /** The host half's `ctx.codemie.call`: its four ops, its six codes. */
  fake.host = async (op, args = {}) => {
    if (!OPS[op]?.host) {
      fake.problems.push(`${op} isn’t for the host half`);
      throw failure('permission', `permission: ${op}`);
    }
    try {
      return await fake.call(op, args);
    } catch (e) {
      const code = HOST_CODES[e.code] ?? 'plugin_error';
      throw failure(code, `${code}: ${e.message}`);
    }
  };

  // ---------------------------------------------------------------- answers that are still coming
  const wake = s => { s.version += 1; fake.stir(s); };
  fake.stir = s => { for (const go of s.waiting.splice(0)) go(); };
  const streamOf = id => live.get(id) ?? (() => { throw failure('not_found'); })();
  const going = s => ['running', 'waiting'].includes(s.state);
  /** The long wait is over and there was nothing new. */
  fake.tick = id => { const s = streamOf(id); s.idle = true; fake.stir(s); };
  /** Connect keeps the stream no longer. */
  fake.drop = id => { const s = streamOf(id); live.delete(id); fake.stir(s); };
  /** How many `chat.next` of a stream wait right now. */
  fake.waiting = id => live.get(id)?.waiting.length ?? 0;
  /** `sent`: the policy its message went with; null when Connect didn't send it. */
  function open(chat, at, who = chat.assistant.id, sent = null) {
    if ([...live.values()].filter(s => s.state === 'running').length >= STREAMS) throw failure('limit', 'CodeMie is already answering in six chats. Wait for one of them, or stop it');
    const id = `st-${++made}`;
    live.set(id, { chat: chat.id, turn: at, assistant: who, sent, version: 1, epoch: 1, text: '', steps: new Map(), state: 'running', error: null, waiting: [] });
    return id;
  }
  /** More of the answer's text. */
  fake.write = (id, more) => { const s = streamOf(id); s.text += more; wake(s); };
  /** The answer's text, replaced (a new epoch). */
  fake.replace = (id, all) => { const s = streamOf(id); s.text = all; s.epoch += 1; wake(s); };
  /** The answer belongs to another turn than when it began: one came in before it. */
  fake.move = (id, at) => { streamOf(id).turn = at; };
  /** A step, new or changed, in `Step`'s shape. */
  fake.step = (id, step) => {
    const s = streamOf(id);
    const was = s.steps.get(step.id)?.step ?? { parent: null, kind: 'tool', name: step.id, input: null, output: null, state: 'running', cut: false };
    s.steps.set(step.id, { step: { ...was, ...step }, version: s.version + 1 });
    wake(s);
  };
  /** The answer waits for the user, ends or fails; an ended one is stored in its chat. */
  fake.end = (id, state = 'done', error = null) => {
    const s = streamOf(id);
    s.state = state;
    s.error = error;
    if (state !== 'waiting') {
      const at = chatOf(s.chat).turns[s.turn];
      const steps = [...s.steps.values()].map(x => (state === 'stopped' && ['running', 'waiting'].includes(x.step.state) ? { ...x.step, state } : x.step));
      const whole = answer(s.text, { state, steps, assistant: s.assistant });
      s.stored = copy({ ...at, answers: [...at.answers, { ...whole, error: state === 'error' ? error : null }] });
      // Why an answer failed CodeMie doesn't keep; Connect knows which ones it gave up on.
      if (error?.code === 'limit') whole.error = error;
      s.given = [s.turn, [...at.answers, whole].map(stampOf)];
      if (state === 'done' || !fake.forgets) at.answers.push(whole); else if (fake.forgets === 'turn' && !at.answers.length) chatOf(s.chat).turns.splice(s.turn, 1);
    }
    wake(s);
  };
  async function next({ stream, after, epoch, length }) {
    const s = streamOf(stream);
    s.idle = false;
    while (s.version <= after && going(s) && !s.idle) { await new Promise(go => s.waiting.push(go)); streamOf(stream); }
    const from = epoch === s.epoch && length <= s.text.length ? length : 0;
    if (s.given) give(s.chat, [s.given]);
    return {
      version: s.version, epoch: s.epoch, from, text: s.text.slice(from),
      steps: [...s.steps.values()].filter(x => x.version > after).map(x => x.step), state: s.state, error: s.error, turn: s.stored ?? null,
    };
  }

  // ---------------------------------------------------------------- which answers the page was given
  const stamps = new WeakMap();
  let stamped = 0;
  const stampOf = a => { if (!stamps.has(a)) stamps.set(a, stamped += 1); return stamps.get(a); };
  /** By chat and turn, what the page was given there last. */
  const given = new Map();
  function give(chat, turns) { given.set(chat, new Map([...given.get(chat) ?? [], ...turns])); }
  /** The answer that a rating or an export names: only the one that the page was given at this place. */
  function answerNow(chat, at, n) {
    const now = chatOf(chat).turns[at]?.answers[n];
    if (!now) throw failure('not_found');
    if (given.get(chat)?.get(at)?.[n] !== stampOf(now)) throw failure('not_found', CHANGED);
    return now;
  }

  // ---------------------------------------------------------------- the lists
  const { data } = fake;
  const found = (list, id) => list.find(x => x.id === id) ?? (() => { throw failure('not_found'); })();
  const chatOf = id => found(data.chats, id);
  const pick = (o, keys) => Object.fromEntries(keys.map(k => [k, o[k]]));
  const CARD = ['id', 'name', 'about', 'project', 'type', 'by', 'users', 'likes', 'copies', 'shared', 'global', 'categories', 'favorite', 'icon'];
  const SKILL = ['id', 'name', 'about', 'project', 'visibility', 'by', 'likes', 'usedBy', 'categories', 'updated', 'favorite'];
  function list(own, market, card, args) {
    const all = args.ids ? [...own, ...market].filter(x => args.ids.includes(x.id))
      : args.scope === 'marketplace' ? market : args.scope === 'favorites' ? [...own, ...market].filter(x => x.favorite) : own;
    const category = args.category && data.categories.find(c => c.id === args.category)?.name;
    const q = (args.search ?? '').toLowerCase();
    const hits = all.filter(x => (!args.project || x.project === args.project) && (!args.category || x.categories.includes(category))
      && `${x.name} ${x.about}`.toLowerCase().includes(q));
    if (args.sort === 'name') hits.sort((a, b) => a.name.localeCompare(b.name));
    const at = args.page ?? 0;
    return { items: hits.slice(at * PER_PAGE, (at + 1) * PER_PAGE).map(x => pick(x, card)), page: at, pages: Math.ceil(hits.length / PER_PAGE), total: hits.length };
  }
  const assistants = () => [...data.assistants, ...data.market];
  const skills = () => [...data.skills, ...data.marketSkills];
  /** The skills on this Mac that were compared with CodeMie: of any other nobody knows that it is up to date. */
  const compared = new WeakSet();
  const onMac = () => data.installed.map(i => ({ ...i, state: i.state === 'ok' && !compared.has(i) ? 'unknown' : i.state }));
  const runningIn = chat => [...live].find(([, s]) => s.chat === chat && going(s))?.[0] ?? null;
  /** A chat that is cleared or deleted: not while an answer runs in it. */
  const quiet = chat => { if (runningIn(chat)) throw failure('busy', 'CodeMie is still answering in this chat. Stop it first'); return chatOf(chat); };
  const rank = policy => STRICT.indexOf(policy);
  /** A chat's policy is for everybody who answers there; null: it has none of its own. Fewer questions than
   *  that are Connect's own note about one assistant, which ends when the chat asks more: `notes`, as
   *  `{policy, over}` by assistant. Unless somebody says less, Connect asks before changes. */
  const usualOf = (c, who) => STRICT[Math.max(rank('smart'), rank(c.policy), rank(who.policy))];
  const policyOf = (c, who) => { const note = c.notes?.[who.id]; return note && rank(c.policy) <= rank(note.over) ? note.policy : usualOf(c, who); };
  const chatItem = c => ({ ...pick(c, ['id', 'name', 'folder', 'pinned', 'updated']), assistant: c.assistant && { icon: !!assistants().find(a => a.id === c.assistant.id)?.icon, ...c.assistant } });
  const uploaded = names => {
    const files = names.filter(name => !fake.refused.has(name)).map(name => ({ file: `ZmlsZS${++made}`, name, type: /\.png$/.test(name) ? 'image/png' : 'text/plain', picture: /\.png$/.test(name) }));
    data.files.push(...files);
    return { files: files.map(f => ({ ...f, size: 12 })), failed: names.filter(name => fake.refused.has(name)).map(name => ({ name, message: fake.refused.get(name) })) };
  };

  /** Whether nothing holds this assistant's tools back. As in Connect each model counts that may run them: its
   *  own, the chat's, whoever answers there, and the message's. */
  const runsFree = (who, ...models) => who.type !== 'codemie' || data.account.features.approvals === false
    || [who.model, ...models].some(name => data.models.find(m => m.id === name || m.name === name)?.waits === false);
  /** What really applies to an assistant that a message is sent to with `policy`. Where nothing is held back at
   *  all, an assistant isn't fixed for that. */
  const applied = (who, policy, model) => (runsFree(who, model) ? { policy: 'auto', policyLocked: who.policyLocked || data.account.features.approvals !== false } : { policy: who.policyLocked ? who.policy : policy, policyLocked: who.policyLocked });
  /** A chat that itself asks before every tool takes no message that would be answered with a model whose tools
   *  can't wait, when that is the only reason: not where its author, its own model or the user lets them run. */
  const isBarred = (who, c, model, ask) => (c ? c.policy === 'ask' && policyOf(c, who) === 'ask' : !!ask)
    && !(who.policyLocked && who.policy === 'auto') && !runsFree(who) && runsFree(who, model ?? c?.model);
  /** The same as `assistants.get` and `chat.get` tell it: of an assistant with `unsure` Connect couldn't find it out
   *  in time. */
  const toldOf = (who, ...more) => { const now = { ...applied(who, ...more), ...(who.unsure ? { policy: null } : {}) }; assert.ok(isPolicy(now.policy)); return now; };
  /** When Connect asks before it does what it is told. */
  const needsYes = {
    'chat.policy': ({ chat, assistant: id, policy }) => rank(policy) < rank(policyOf(chatOf(chat), found(assistants(), id))),
  };
  assert.deepEqual(Object.keys(needsYes).sort(), Object.keys(OPS).filter(op => OPS[op].asks).sort(), 'the fake knows when Connect asks');

  /** What a project has is for the ones in it, and for an admin. */
  const mayRead = project => { if (project && data.account.role !== 'admin' && !data.account.projects.some(p => p.name === project)) throw failure('permission'); };

  const answers = {
    'account.get': () => data.account,
    'account.signIn': () => { Object.assign(data.account, seed(role, 'in', features).account, fake.person); return data.account; },
    'account.signOut': () => { Object.assign(data.account, copy(NOBODY)); return data.account; },
    'projects.search': ({ search }) => data.projects.filter(p => `${p.name} ${p.title}`.toLowerCase().includes(search.toLowerCase())).slice(0, 20),

    'assistants.list': args => list(data.assistants, data.market, CARD, args),
    'assistants.categories': () => data.categories,
    'assistants.get': ({ id }) => { const who = found(assistants(), id); return { ...who, ...toldOf(who, policyOf({}, who)) }; },
    'assistants.icon': ({ assistant: id }) => (data.icons[id] ? { data: data.icons[id] } : null),
    'assistants.favorite': ({ id, on }) => { found(assistants(), id).favorite = on; return { on }; },
    'models.list': ({ project, makes }) => { mayRead(project); return makes ? data.imageModels : data.models; },
    'sources.list': ({ project }) => { mayRead(project); return data.sources; },

    // A full page says that there can be more, and has fewer chats when some are of a workflow: Connect leaves those out.
    'chat.list': ({ page = 0 }) => {
      const all = data.chats.slice(page * data.perPage, (page + 1) * data.perPage);
      return { items: all.filter(c => !c.isWorkflow).map(chatItem), more: all.length === data.perPage };
    },
    'chat.search': ({ query }) => (query.length < 3 ? [] : data.chats.filter(c => c.name.toLowerCase().includes(query.toLowerCase())).map(c => ({ ...chatItem(c), assistant: null, pinned: null }))),
    'chat.folders': () => data.folders,
    'chat.newFolder': ({ name }) => { data.folders.push(name); },
    'chat.get': ({ chat, before }) => {
      const c = chatOf(chat);
      const end = before ?? c.turns.length;
      const start = Math.max(0, end - TURNS);
      const running = runningIn(chat);
      const who = found(assistants(), c.assistant.id);
      const turns = copy(c.turns.slice(start, end));
      give(chat, c.turns.slice(start, end).map((t, i) => [start + i, (t.answers ?? []).map(stampOf)]));
      if (c.tooLong && turns.length) turns.at(-1).answers.push(answer(c.tooLong === true ? '' : c.tooLong, { state: 'error', error: { code: 'limit', message: TOO_LONG }, assistant: who.id, seconds: null, cost: null }));
      if (running && turns.length) turns.at(-1).answers.push(answer('', { state: live.get(running).state, assistant: live.get(running).assistant }));
      return {
        // With an assistant of the Marketplace a chat is in no project.
        ...pick(c, ['id', 'name', 'folder', 'pinned', 'model']), project: who.global ? null : who.project, asks: c.policy === 'ask',
        assistants: [who, ...assistants().filter(a => a !== who && c.turns.some(x => x.answers?.some(y => y.assistant === a.id)))]
          .map(a => ({ ...pick(a, ['id', 'name', 'icon', 'hidesSteps', 'starters']), ...toldOf(a, policyOf(c, a), c.model) })),
        turns, earlier: start > 0 ? start : null, totals: { input: 1200, output: 300, cost: 0.02, partial: false }, running, busy: !!c.busy && !c.tooLong,
      };
    },
    'chat.step': ({ chat, turn: at, answer: n, step }) => pick(found(chatOf(chat).turns[at].answers[n].steps, step), ['input', 'output']),
    'chat.send': ({ chat, assistant: who, text, files, turn: at, ask, model }) => {
      const by = found(assistants(), who);
      let c = chat && chatOf(chat);
      const sent = data.files.filter(f => files?.includes(f.file));
      if (c && runningIn(chat)) throw failure('busy', 'CodeMie hasn\'t finished its answer in this chat');
      if (at != null && !c?.turns[at]) throw failure('not_found');
      if (isBarred(by, c, model, ask)) throw failure('bad', BARRED);
      if (!c) {
        c = { id: `ch-new-${++made}`, name: text.slice(0, 40), folder: null, pinned: false, updated: '2026-12-21T09:00:00Z', assistant: pick(by, ['id', 'name']), model: null, turns: [], policy: ask ? 'ask' : null };
        data.chats.unshift(c);
      }
      if (at == null) c.turns.push(turn(c.turns.length, text, [], { files: sent }));
      else if (text) {
        const { user, answers: had } = c.turns[at];
        for (const a of had) { const was = a.asked ?? user.text; a.asked = was === text ? null : was; }
        Object.assign(user, { text, files: sent });
      }
      return { chat: c.id, stream: open(c, at ?? c.turns.length - 1, who, policyOf(c, by)) };
    },
    'chat.next': next,
    'chat.join': ({ chat }) => { const c = chatOf(chat); if (c.tooLong) throw failure('limit', TOO_LONG); const stream = open(c, c.turns.length - 1); c.busy = false; return { stream }; },
    'chat.running': () => [...live].map(([stream, s]) => ({ chat: s.chat, name: data.chats.find(c => c.id === s.chat)?.name ?? null, stream, state: s.state })),
    'chat.stop': ({ chat }) => { for (const [id, s] of live) if (s.chat === chat && going(s)) fake.end(id, 'stopped'); },
    'chat.review': ({ chat }) => goOn(chat, 'running'),
    'chat.deny': ({ chat }) => goOn(chat, 'denied'),
    'chat.policy': ({ chat, assistant: id, policy }) => {
      const c = chatOf(chat);
      const who = found(assistants(), id);
      const now = applied(who, policy, c.model).policy;
      const usual = usualOf(c, who);
      const isLess = rank(policy) < rank(usual);
      if (!isLess && rank(policy) > rank(c.policy)) c.policy = policy;
      c.notes = { ...c.notes, [id]: isLess ? { policy, over: c.policy } : undefined };
      const goes = [...live.values()].filter(s => s.chat === chat && going(s) && s.assistant === id);
      return { policy: now, running: goes.some(s => s.sent === null || applied(who, s.sent, c.model).policy !== now) };
    },
    'chat.rename': ({ chat, name }) => { chatOf(chat).name = name; },
    'chat.pin': ({ chat, on }) => { chatOf(chat).pinned = on; },
    'chat.move': ({ chat, folder }) => { chatOf(chat).folder = folder || null; },
    'chat.rate': ({ chat, turn: at, answer: n, mark }) => { answerNow(chat, at, n).mark = mark; },
    'chat.clear': ({ chat }) => { quiet(chat).turns = []; },
    'chat.remove': ({ chat }) => { data.chats.splice(data.chats.indexOf(quiet(chat)), 1); },
    'chat.share': ({ chat }) => ({ url: `${ORIGIN}/share/${chatOf(chat).id}` }),
    'chat.export': ({ chat, format, turn: at, answer: n }) => { if (n !== undefined) answerNow(chat, at, n); return { saved: `${chatOf(chat).name}.${format}` }; },

    'files.pick': () => uploaded(['plan.txt']),
    'files.upload': ({ handles }) => uploaded(handles.map(h => fake.dropped.get(h) ?? `${h}.txt`)),
    'files.paste': ({ name }) => uploaded([name]),
    'files.picture': () => ({ data: data.picture }),
    'files.diagram': () => ({ data: data.diagram }),
    'files.save': ({ file }) => ({ saved: data.files.find(f => f.file === file)?.name ?? 'file' }),

    'skills.list': args => list(data.skills, data.marketSkills, SKILL, args),
    'skills.categories': () => data.categories,
    'skills.get': ({ id }) => { const { texts, ...s } = found(skills(), id); return s; },
    'skills.file': ({ id, path }) => { const text = found(skills(), id).texts[path]; if (text === undefined) throw failure('not_found'); return text === null ? { binary: true } : { text }; },
    'skills.favorite': ({ id, on }) => { found(skills(), id).favorite = on; return { on }; },
    'skills.installed': ({ check }) => { if (check && data.account.state === 'in') data.installed.forEach(i => compared.add(i)); return onMac(); },
    'skills.install': args => {
      const what = args.id ? found(skills(), args.id) : found(assistants(), args.assistant);
      data.installed.push(installed(`in-${++made}`, { kind: args.id ? 'skill' : 'assistant', id: what.id, name: what.name }));
      compared.add(data.installed.at(-1));
      return onMac();
    },
    'skills.update': ({ key }) => { const i = keyed(key); if (i.state === 'missing') throw failure('not_found'); i.state = 'ok'; compared.add(i); return onMac(); },
    'skills.remove': ({ key }) => { data.installed.splice(data.installed.indexOf(keyed(key)), 1); return onMac(); },
    'skills.reveal': ({ key }) => { keyed(key); },

    'analytics.get': args => (typeof data.reports[args.report] === 'function' ? data.reports[args.report](args) : data.reports[args.report]) ?? { data: { columns: [], rows: [] }, meta: {}, page: null },
    'analytics.people': ({ search }) => data.people.filter(p => `${p.name} ${p.email}`.toLowerCase().includes(search.toLowerCase())),
  };
  const keyed = key => data.installed.find(i => i.key === key) ?? (() => { throw failure('not_found'); })();
  /** The user answered: the paused answer goes on, its waiting steps run or were refused. */
  function goOn(chat, as) {
    const [stream, s] = [...live].find(([, x]) => x.chat === chat && x.state === 'waiting') ?? (() => { throw failure('not_found'); })();
    s.state = 'running';
    for (const x of s.steps.values()) if (x.step.state === 'waiting') { x.step.state = as; x.version = s.version + 1; }
    wake(s);
    return { stream };
  }
  assert.deepEqual(Object.keys(answers).sort(), Object.keys(OPS).sort(), 'the fake answers every op of the contract');
  return fake;
}
