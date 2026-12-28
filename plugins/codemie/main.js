// CodeMie's host half: Today's widget, two notices (an answer that is ready or waits, a budget past
// 80%) and what the pages ask it for (the settings, a meeting's notes). Of CodeMie it may use the
// account, the list of chats, the answers under way and the reports, and it hears Connect's own six
// error codes only. Nothing of a chat is kept on disk: only which budgets were told, as long as the same
// person is signed in.

const WIDGET = 'chats';
/** The widget's data is read again after this long, when Today asks for it. */
const KEEP = 60_000;
const ANSWERS_EVERY = 10;
const BUDGETS_EVERY = 1800;
const TOLD_AT = 80;
const TOLD = 'told.json';
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const SETTINGS = {
  assistant: v => typeof v === 'string' && /^[A-Za-z0-9_-]{0,128}$/.test(v),
  steps: v => ['hidden', 'summary', 'full'].includes(v),
  notify: v => typeof v === 'boolean',
  budget: v => typeof v === 'boolean',
};
const USUAL = { assistant: '', steps: 'summary', notify: true, budget: true };

const isNumber = v => typeof v === 'number' && Number.isFinite(v);
/** Somebody's name in a notice or on Today: what turns the words after it around, or is there for machines only,
 *  becomes a code. ui/parts.js has the same as `prose`: this half has to be one file. */
const RUNS = /\u{1f3f4}\u{e0067}\u{e0062}(?:\u{e0065}\u{e006e}\u{e0067}|\u{e0073}\u{e0063}\u{e0074}|\u{e0077}\u{e006c}\u{e0073})\u{e007f}|\p{Default_Ignorable_Code_Point}+/gu;
const TURNS = /[\u202a-\u202e\u2066-\u2069\u{e0000}-\u{e007f}]/u;
const coded = c => `\\u{${c.codePointAt(0).toString(16)}}`;
const named = name => String(name ?? '').replace(RUNS, run => (run.startsWith('\u{1f3f4}') ? run : [...run].map((c, i) => (i > 1 || TURNS.test(c) ? coded(c) : c)).join('')));
const cut = (text, n) => (text.length > n ? `${text.slice(0, n - 1)}…` : text);
/** $1 234.50, as the pages write it. */
const money = n => (n > 0 && n < 0.01 ? 'under $0.01' : `$${n.toFixed(2).replace(/\B(?=(\d{3})+\.)/g, ' ')}`);
/** “20 Dec”, on this computer's calendar. */
function day(iso) {
  const d = new Date(iso ?? NaN);
  return Number.isNaN(d.getTime()) ? '' : `${d.getDate()} ${MONTHS[d.getMonth()]}`;
}
/** A budget starts again at midnight UTC: that day, wherever the user is, with its year when it isn't
 *  this one, as on the pages; '' for one that has passed. */
function resetDay(iso) {
  const d = new Date(iso ?? NaN);
  const year = d.getUTCFullYear();
  return Number.isNaN(d.getTime()) || d.getTime() < Date.now() - Date.now() % 86_400_000 ? '' : `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}${year === new Date(Date.now()).getFullYear() ? '' : ` ${year}`}`;
}

/** Money spent of a limit of 0: over it, by no share that could be told. */
const PAST = Number.MAX_VALUE;
/** How much of its limit a row has used, in percent, or null. A shared limit is measured on everybody's
 *  spending, which only the server knows. ui/budgets.js has the same words: this half has to be one file. */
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
/** “87%”; of a part that is known not rounded up, since the words say “at least”. */
const share = ({ percent, isPart }) => `${isPart ? Math.floor(percent) : Math.round(percent)}%`;
/** The same in a sentence. */
const used = b => (b.percent === PAST ? 'over its limit' : `${b.isPart ? 'at least ' : ''}${share(b)}`);
/** The report's rows as budgets. The kind is in the name only: `<who>`, `<who> (cli)`,
 *  `<who> (premium)`, where `who` is the user or a project. The user's own come first. */
function budgetsOf(report, { username, projects }) {
  const rows = Array.isArray(report?.data?.rows) ? report.data.rows : [];
  const list = rows.filter(r => typeof r?.project_name === 'string').map(r => {
    const [, who, kind = ''] = /^(.*?)(?: \((cli|premium)\))?$/s.exec(r.project_name);
    const mine = !!username && who === username;
    const [spent, limit] = [r.current_spending, r.budget_limit].map(n => (isNumber(n) ? n : null));
    // Flagged beside a figure, that is only the part that is known. “At least” nothing would say nothing.
    const isPart = spent > 0 && !!(r.spend_unavailable || r.spend_partial);
    const type = { cli: 'CLI ', premium: 'premium ' }[kind] ?? '';
    const project = named(projects?.find(p => p.name === who)?.title || who);
    return { key: r.project_name, mine, plain: !kind, name: mine ? `your ${type}budget` : `${project}${type ? ` ${type.trim()}` : ''}`, spent, limit, percent: levelOf(r), isPart, reset: r.budget_reset_at ?? null };
  });
  return [...list.filter(b => b.mine), ...list.filter(b => !b.mine)];
}

export function apply(ctx) {
  const call = (op, args) => ctx.codemie.call(op, args ?? {});
  /** Connect's pages of a plugin open on macOS only, and the host half is told no platform: the
   *  path of its own store tells Windows. */
  const onWindows = /^(?:[A-Za-z]:[\\/]|\\\\)/.test(String(ctx.store.path(TOLD)));
  const setting = key => { const v = ctx.settings.get(key); return SETTINGS[key](v) ? v : USUAL[key]; };
  const settings = () => Object.fromEntries(Object.keys(SETTINGS).map(key => [key, setting(key)]));

  // ---------------------------------------------------------------- answers under way
  /** The chat on screen, as the page tells it. */
  let shown = null;
  /** The answers that were told or seen, as `stream state`. */
  let known = [];
  /** What the widget says beside a chat, by its id. */
  let states = new Map();
  let line = Promise.resolve();
  /** One look at a time, in the order they were asked for. */
  const inTurn = f => { const next = line.then(f); line = next.catch(() => {}); return next; };

  /** The notices were on at the last look that got an answer. The first one after they were switched on tells
   *  nothing: what it finds had ended before. */
  let wasOn = setting('notify');
  async function look() {
    const isOn = setting('notify');
    const tells = isOn && wasOn;
    if (!isOn) wasOn = false;
    if (!isOn && !drawn) return;
    let running;
    try {
      running = await call('chat.running');
    } catch {
      return;
    }
    wasOn = isOn;
    const now = [];
    const news = [];
    const next = new Map();
    for (const { chat, name, stream, state } of running) {
      const key = `${stream} ${state}`;
      if (state !== 'running') now.push(key);
      const seen = known.includes(key) || chat === shown;
      if (!seen && ['done', 'waiting', 'error'].includes(state)) news.push({ chat, name, state });
      if (state === 'waiting') next.set(chat, 'Waits for your OK');
      else if (state === 'running') next.set(chat, 'Answering…');
      else if (state === 'done' && chat !== shown && (!seen || states.get(chat) === 'Answer ready')) next.set(chat, 'Answer ready');
    }
    known = now;
    const changed = JSON.stringify([...states]) !== JSON.stringify([...next]);
    states = next;
    if (changed && drawn) ctx.widgets.changed(WIDGET);
    if (news.length && tells && setting('notify')) await tell(news);
  }
  /** The settings, for a page. Connect writes the switch of the notices itself and says only that something has
   *  changed: once they are on, a look at once finds what isn't new. */
  function asked() {
    if (setting('notify') && !wasOn) inTurn(look);
    return settings();
  }
  async function tell(news) {
    // A chat the server hadn't named when its answer began may have its name by now.
    const names = news.every(n => n.name) ? new Map() : await call('chat.list').then(list => new Map(list.items.map(c => [c.id, c.name])), () => new Map());
    const words = { done: 'has its answer', waiting: 'waits for your OK', error: 'stopped with an error' };
    for (const { chat, name, state } of news) {
      const known = name || names.get(chat);
      ctx.notify('CodeMie', `${known ? `“${cut(named(known), 100)}”` : 'A chat'} ${words[state]}.`);
    }
  }

  // ---------------------------------------------------------------- the account and its budgets
  /** Only a user name says who somebody is; null without one. */
  const whoIs = ({ origin, username }) => (username ? `${origin} ${username}` : null);
  /** Which budgets were told, and to whom, from the store's text; one that can't be read tells again once. */
  function toldIn(text) {
    try { const { who, budgets } = JSON.parse(text ?? '{}'); return { who, budgets: budgets ?? {} }; } catch { return { budgets: {} }; }
  }
  /** The account as it is now. The told budgets name people and projects: they go once nobody, or
   *  somebody else, is signed in, or somebody who can't be told from others. */
  async function account() {
    const now = await call('account.get');
    const text = ctx.store.read(TOLD);
    if (text !== null && (now.state === 'out' || (now.state === 'in' && (!whoIs(now) || toldIn(text).who !== whoIs(now))))) ctx.store.remove(TOLD);
    return now;
  }
  async function watchBudgets() {
    if (!setting('budget')) { ctx.store.remove(TOLD); return; }
    let who;
    let past;
    try {
      const now = await account();
      who = whoIs(now);
      // Without a user name nobody knows whose budgets were told already: silence, and not a notice each time.
      if (now.state !== 'in' || !who) return;
      past = budgetsOf(await call('analytics.get', { report: 'budgets' }), now).filter(b => b.percent !== null && b.percent >= TOLD_AT);
    } catch {
      return;
    }
    let news = [];
    ctx.store.update(TOLD, text => {
      const { budgets: told } = toldIn(text);
      news = past.filter(b => !Object.hasOwn(told, b.key) || told[b.key] !== b.reset);
      return news.length ? JSON.stringify({ who, budgets: { ...told, ...Object.fromEntries(news.map(b => [b.key, b.reset])) } }) : null;
    });
    if (!news.length) return;
    const [first] = news;
    if (news.length > 1) {
      ctx.notify('CodeMie budgets', cut(`Past ${TOLD_AT}%: ${news.map(b => `${b.name} (${used(b)})`).join(', ')}.`, 400));
      return;
    }
    const again = resetDay(first.reset) && ` It starts again on ${resetDay(first.reset)}.`;
    const [name, has, is] = first.mine ? ['You', 'have', 'are'] : [cut(first.name, 200), 'has', 'is'];
    ctx.notify('CodeMie budget', `${name} ${first.percent === PAST ? `${is} over the limit of` : `${has} used ${used(first)} of`} ${first.mine ? first.name : 'its budget'}.${again}`);
  }

  // ---------------------------------------------------------------- Today
  /** What was read last: `{at, state, chats, budget}`; `at` is when the read ended. */
  let kept = null;
  let drawn = false;
  /** The read under way; a newer one, or another account, takes its place. */
  let reading = null;
  async function read() {
    const mine = reading = {};
    const next = { at: 0, state: 'offline', chats: null, budget: null };
    try {
      const now = await account();
      next.state = now.state;
      if (now.state === 'in') {
        const [list, report] = await Promise.all([call('chat.list').catch(() => null), call('analytics.get', { report: 'budgets' }).catch(() => null)]);
        const own = budgetsOf(report, now).filter(b => b.mine);
        next.chats = list?.items ?? null;
        next.budget = own.find(b => b.plain) ?? own[0] ?? null;
        if (!next.chats && !next.budget) {
          // The host half hears no “expired”: the account says whether the sign-in ended meanwhile.
          const { state } = await account();
          next.state = state === 'in' ? 'offline' : state;
        }
      }
    } catch {
      next.state = 'offline';
    }
    if (mine !== reading) return;
    reading = null;
    kept = { ...next, at: Date.now() };
    ctx.widgets.changed(WIDGET);
  }

  const EMPTY = {
    in: 'No chats yet. Start one on CodeMie’s Chat page.',
    out: 'Sign in on CodeMie’s Chat page to see your chats and budget.',
    expired: 'Your CodeMie sign-in has ended. Sign in again on CodeMie’s Chat page.',
    offline: 'Can’t reach CodeMie. Check your network or VPN.',
  };
  function budgetLine(budget) {
    const { name, spent, limit, percent, isPart, reset } = budget;
    const used = spent === null ? '' : limit === null ? `${money(spent)} used` : `${money(spent)} of ${money(limit)}`;
    const part = percent === PAST ? 'over the limit' : percent === null || limit === 0 ? '' : share(budget);
    // “At least” is for both figures.
    const parts = [...(isPart ? [`At least ${used}${part && ` (${part})`}`] : [used, part]), resetDay(reset) && `until ${resetDay(reset)}`];
    return { title: name[0].toUpperCase() + name.slice(1), sub: parts.filter(Boolean).join(' · ') };
  }
  function widget(size, fits) {
    if (!kept) return { items: [], empty: 'Getting your chats…' };
    if (onWindows && ['out', 'expired'].includes(kept.state)) return { items: [], empty: 'CodeMie’s pages open on a Mac only for now, and you sign in there.' };
    const chats = (kept.chats ?? []).map(c => ({
      title: c.name || 'Untitled chat', sub: states.get(c.id) ?? [c.assistant?.name, day(c.updated)].filter(Boolean).join(' · '),
      first: ['Waits for your OK', 'Answer ready'].includes(states.get(c.id)),
    }));
    const items = [...chats.filter(c => c.first), ...(kept.budget ? [budgetLine(kept.budget)] : []), ...chats.filter(c => !c.first)].map(({ title, sub }) => ({ title: named(title), sub: named(sub) }));
    const room = isNumber(fits?.items) && fits.items > 0 ? fits.items : { S: 3, L: 10 }[size] ?? 5;
    if (!onWindows || !items.length) return { items: items.slice(0, room), empty: EMPTY[kept.state] ?? EMPTY.offline };
    return { items: [...items.slice(0, Math.max(0, room - 1)), { title: 'CodeMie’s pages open on a Mac only', sub: 'On Windows you see your chats and budget here.' }], empty: '' };
  }
  ctx.widgets.provide(WIDGET, ({ size, fits } = {}) => {
    drawn = true;
    if (!reading && (!kept || Date.now() - kept.at > KEEP)) read();
    return widget(size, fits);
  });

  // ---------------------------------------------------------------- what the pages ask for
  ctx.command('settings', () => asked());
  ctx.command('set', ({ key, value } = {}) => {
    if (!Object.hasOwn(SETTINGS, key) || !SETTINGS[key](value)) throw new Error('CodeMie has no such setting or value.');
    ctx.settings.set(key, value);
    return asked();
  });
  /** A meeting's notes, by the name of its folder. */
  ctx.command('notes', ({ folder } = {}) => {
    const { title, text } = ctx.echo.read('source', `call:${String(folder ?? '')}`, { transcript: false, chat: false });
    if (!text) throw new Error('This meeting has no notes yet.');
    return { title: title ?? null, text };
  });
  /** The chat on screen, or null. What ended while it was there was seen, so it is looked at first. */
  ctx.command('showing', ({ chat } = {}) => inTurn(async () => {
    const next = typeof chat === 'string' ? chat : null;
    if (next === shown) return null;
    if (shown) await look();
    shown = next;
    if (next) { states.delete(next); await look(); }
    return null;
  }));
  /** Somebody signed in or out: what is kept is another person's. */
  ctx.command('account', () => {
    kept = null;
    states = new Map();
    reading = null;
    if (drawn) read(); else account().catch(() => {});
    return null;
  });

  ctx.every(ANSWERS_EVERY, () => inTurn(look));
  ctx.every(BUDGETS_EVERY, watchBudgets);
}
