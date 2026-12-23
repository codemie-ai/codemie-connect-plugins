// The chats behind the chat page: what is read of one, and the answer that arrives in it. What is
// sent is in send.js. No HTML here: thread.js, composer.js and rail.js draw what is in `S.chat`.
import { call, Fault, guard, once, redraw, S, showing } from './kit.js';
import { ready } from './account.js';
import { follow, unfollow } from './stream.js';
import { announce, paintAnswer, toEnd } from './live.js';
import { freshen, itemOf, noteChat, refreshChats } from './rail.js';

export const NEW = 'new';
const ID = /^[A-Za-z0-9_-]{1,128}$/;
/** So many chats stay in memory: going back to one shows it at once, while it is read again. */
const KEPT = 8;
/** A stream that Connect said it doesn't keep, though the chat still names it: so often it is tried. */
const LOSSES = 3;

/** The chat page's state, `S.chat`. */
export const fresh = () => ({
  /** Where the user is: `{key, id, assistant}`; `key` is a chat's id or `new`. */
  at: { key: NEW, id: null, assistant: null },
  /** The chat on screen, and the ones opened before, by id. */
  one: null, kept: new Map(),
  /** By key: what is in the message box, and what a message goes with. */
  drafts: new Map(), picks: new Map(),
  /** Assistants as read in full, by id: `{item, fault}`. */
  who: new Map(),
  /** Rows of steps that were opened (or, at the level Full, closed), and outputs read in full. */
  folds: new Set(), whole: new Map(), loading: null,
  /** Which variant of a turn is looked at, by `chat:turn`; without one the newest. */
  variants: new Map(),
  /** Models and data sources by project, skills and assistants to pick from. */
  lists: new Map(),
  panel: false, narrow: false, said: '',
  rail: { items: [], folders: [], page: 0, more: false, state: 'idle', fault: null, at: 0, q: '', hits: null, looking: false, failed: null, open: new Set() },
  /** Answers under way in any chat, by chat: `{stream, state}`; and the chats with one not seen yet. */
  running: new Map(), unread: new Set(),
});

/** What is in a message box: `to` is another assistant for this one message, `edit` the turn that is
 *  asked anew, with the draft it stands in front of. */
export function draftOf(key = S.chat.at.key) {
  const { drafts } = S.chat;
  if (!drafts.has(key)) drafts.set(key, { text: '', files: [], to: null, edit: null, trouble: null, held: false });
  return drafts.get(key);
}
/** What each message of a chat goes with; null means that the user chose nothing. */
export function picksOf(key = S.chat.at.key) {
  const { picks } = S.chat;
  if (!picks.has(key)) picks.set(key, { model: null, skills: [], sources: [], web: null, code: null, images: null, ask: false, level: null });
  return picks.get(key);
}

// ---------------------------------------------------------------- who answers
/** The assistant of the chat on screen, `{id, name}`; null when none is chosen, undefined while
 *  that isn't known yet. */
export function main() {
  const { at, one, rail } = S.chat;
  if (at.id) return one?.assistants[0] ?? itemOf(at.id)?.assistant ?? (one?.state === 'ready' ? null : undefined);
  const gone = id => S.chat.who.get(id)?.fault?.code === 'not_found';
  if (at.assistant) return { id: at.assistant, name: nameOf(at.assistant) };
  const chosen = S.settings.assistant;
  if (chosen && !gone(chosen)) return { id: chosen, name: nameOf(chosen) };
  const last = rail.items.find(c => c.assistant?.id && !gone(c.assistant.id))?.assistant;
  if (last) return { id: last.id, name: nameOf(last.id) };
  return ['idle', 'loading'].includes(rail.state) ? undefined : null;
}
/** An assistant's name as far as anybody here heard it; '' when nobody did. */
export function nameOf(id) {
  const { who, one, rail } = S.chat;
  return who.get(id)?.item?.name ?? one?.assistants.find(a => a.id === id)?.name ?? rail.items.find(c => c.assistant?.id === id)?.assistant.name
    ?? S.main?.offered?.find(a => a.id === id)?.name ?? '';
}
/** Reads an assistant once, for its starters, its model and what it takes. */
export async function learn(id) {
  const s = S.chat;
  if (!id || s.who.has(id)) return;
  s.who.set(id, {});
  const got = await call('assistants.get', { id }).then(item => ({ item }), fault => ({ fault }));
  if (S.chat !== s) return;
  // A failure that may pass is asked again the next time.
  if (got.fault && got.fault.code !== 'not_found') s.who.delete(id); else s.who.set(id, got);
  redraw();
}

// ---------------------------------------------------------------- opening and leaving
let isOpen = false;
/** The chat page is on screen. */
export const pageOpen = () => isOpen;
const turn = guard();
export const isShown = one => isOpen && S.chat.one === one;

/** The place a route names; none names the chat that was open last. */
function placeOf(route) {
  const [first, second] = route.split('/');
  if (!first) return S.chat.at;
  if (first === NEW) return { key: NEW, id: null, assistant: second && ID.test(second) ? second : null };
  return { key: first, id: first, assistant: null };
}
export const blankOne = (id, more = {}) => ({
  id, state: 'loading', fault: null, name: null, folder: null, pinned: false, project: null, model: null, assistants: [], turns: [], earlier: null,
  totals: null, busy: false, stream: null, live: null, trouble: null, losses: 0, isNew: false, reads: guard(), ...more,
});
export function keep(one) {
  const { kept } = S.chat;
  kept.delete(one.id);
  kept.set(one.id, one);
  // One with an answer under way stays: nothing of it is lost when the user comes back.
  for (const [id, old] of kept) if (kept.size > KEPT && !old.stream && old !== S.chat.one) kept.delete(id);
}

/** The page shows `route`: reads what isn't here and follows an answer that is under way. */
export async function openChat(route) {
  const s = S.chat;
  const mine = turn.take();
  isOpen = true;
  const at = placeOf(route);
  if (s.one && s.one.id !== at.id) leaveOne(s.one);
  s.at = at;
  s.one = at.id ? s.kept.get(at.id) ?? (ID.test(at.id) ? blankOne(at.id) : blankOne(at.id, { state: 'error', fault: new Fault('not_found') })) : null;
  if (s.one) keep(s.one);
  toEnd();
  showing(at.id);
  if (!(await ready()) || !mine() || S.chat !== s) return;
  const listed = freshen();
  if (s.one) { s.unread.delete(s.one.id); await openOne(s.one); return; }
  learn(main()?.id);
  // Without a choice it is the assistant used last, and only the list says which that is.
  await listed;
  if (mine() && S.chat === s) learn(main()?.id);
}
async function openOne(one) {
  if (!ID.test(one.id)) return;
  // The chat a message has just made is all here.
  if (one.isNew) { one.isNew = false; attach(one); } else await readOne(one);
  if (isShown(one)) learn(one.assistants[0]?.id);
}
/** The page left the screen. */
export function closeChat() {
  isOpen = false;
  turn.drop();
  if (S.chat.one) leaveOne(S.chat.one);
  showing(null);
}
function leaveOne(one) {
  if (one.stream) unfollow(one.stream);
  // An older answer to “read it again” must not draw over what comes next.
  one.reads.drop();
  one.trouble = null;
}

/** Reads a chat as CodeMie has it now. What is on screen stays meanwhile. */
export async function readOne(one) {
  const s = S.chat;
  const mine = one.reads.take();
  if (one.state === 'error') Object.assign(one, { state: 'loading', fault: null });
  if (one.stream) attach(one);
  redraw();
  try {
    const got = await call('chat.get', { chat: one.id });
    if (!mine() || S.chat !== s) return;
    merge(one, got);
  } catch (fault) {
    if (!mine() || S.chat !== s) return;
    if (one.state === 'ready' && fault.code !== 'not_found') one.trouble = { fault, final: true }; else Object.assign(one, { state: 'error', fault });
  }
  attach(one);
  redraw();
}
function merge(one, got) {
  const { turns, earlier, running, ...rest } = got;
  if (one.stream && one.stream !== running) { unfollow(one.stream); one.live = null; }
  // Older turns that were loaded stay in front, if nothing is missing between them.
  const older = turns.length ? one.turns.filter(t => t.index < turns[0].index) : [];
  const joined = older.length && older.at(-1).index === turns[0].index - 1;
  Object.assign(one, rest, { state: 'ready', fault: null, trouble: null, stream: running, turns: joined ? [...older, ...turns] : turns, earlier: joined ? one.earlier : earlier });
  noteChat(one);
}

// ---------------------------------------------------------------- the answer under way
export const blankAnswer = assistant => ({ text: '', steps: [], files: [], assistant, state: 'running', date: null, seconds: null, input: null, output: null, cost: null, costPending: false, mark: null });
/** The answer a stream writes: the last one of the last turn. */
export const lastAnswer = one => one?.turns.at(-1)?.answers.at(-1) ?? null;
/** An answer of this chat runs or waits for the user. */
export const isGoing = one => !!one && (!!one.stream || one.busy);

/** Follows the chat's answer, if there is one and the chat is on screen. */
export function attach(one) {
  if (!isShown(one)) return;
  if (one.stream) {
    const last = one.turns.at(-1);
    if (last && !['running', 'waiting'].includes(last.answers.at(-1)?.state)) last.answers.push(blankAnswer(one.assistants[0]?.id ?? null));
    one.live = follow(one.stream, listener(one));
    put(one);
  } else if (one.busy) join(one);
}
/** CodeMie is answering and Connect has no stream of it: it asks for one. */
async function join(one) {
  const mine = one.reads.take();
  try {
    const { stream } = await call('chat.join', { chat: one.id });
    if (!mine()) return;
    Object.assign(one, { stream, busy: false });
    attach(one);
  } catch (fault) {
    if (mine()) one.trouble = { fault, final: true };
  }
  redraw();
}
/** What was heard goes into the answer; before the first word it stays as it is. */
function put(one) {
  const { version, text, steps, state } = one.live;
  if (version) Object.assign(lastAnswer(one) ?? {}, { text, steps, state });
}
const listener = one => ({
  changed(live) {
    const was = lastAnswer(one)?.state;
    one.losses = 0;
    put(one);
    if (was === live.state) { paintAnswer(one); return; }
    S.chat.running.set(one.id, { stream: one.stream, state: live.state });
    if (live.state === 'waiting') announce(`${nameOf(lastAnswer(one)?.assistant) || 'The assistant'} waits for your OK.`);
    redraw();
  },
  ended(live) {
    put(one);
    const { turn: stored, state, error } = live;
    const answer = lastAnswer(one);
    one.reads.drop();
    Object.assign(one, { stream: null, live: null, busy: false, trouble: null });
    S.chat.running.delete(one.id);
    // It takes the place of the turn it was written in; with another index than ours, a turn came
    // in before it that isn't here.
    const known = !!stored && one.turns.at(-1)?.index === stored.index;
    if (stored) one.turns[Math.max(0, one.turns.length - 1)] = stored;
    const last = stored?.answers.at(-1) ?? answer;
    if (error && last) last.error = error;
    const who = nameOf(last?.assistant) || 'The assistant';
    announce({ done: `${who} answered.`, stopped: 'The answer was stopped.', error: 'The answer ended with an error.' }[state]);
    redraw();
    refreshChats();
    // Then the chat itself says how it is now.
    if (!known) readOne(one); else if (S.chat.panel) readTotals(one).then(redraw, () => {});
  },
  async lost() {
    one.losses += 1;
    one.live = null;
    if (one.losses > LOSSES) { one.trouble = { fault: new Fault('not_found'), final: true }; redraw(); return; }
    one.stream = null;
    await readOne(one);
  },
  trouble(fault, final) {
    one.trouble = fault && { fault, final };
    redraw();
  },
});

/** Stops the answer in CodeMie; the stream then says that it ended. */
export const stop = one => once(`stop:${one.id}`, () => call('chat.stop', { chat: one.id }));
/** `chat.review` opens Connect's dialog about every call that waits, `chat.deny` refuses them all.
 *  What came of it is told by the stream, not here. */
export const answerCalls = (one, op) => once(`calls:${one.id}`, async () => {
  let stream;
  try {
    ({ stream } = await call(op, { chat: one.id }));
  } catch (fault) {
    // Nothing waits any more: another window answered, or the pause is over.
    if (fault.code !== 'not_found') throw fault;
    await readOne(one);
    return;
  }
  if (stream !== one.stream) { if (one.stream) unfollow(one.stream); one.stream = stream; }
  attach(one);
});

// ---------------------------------------------------------------- what else a thread does
/** Reads the turns before the first one here; they join the thread once, and `joined` hears which. */
export const loadEarlier = (one, joined) => once(`earlier:${one.id}`, async () => {
  if (one.earlier === null) return;
  const got = await call('chat.get', { chat: one.id, before: one.earlier });
  const first = one.turns[0]?.index ?? Infinity;
  const older = got.turns.filter(t => t.index < first);
  one.turns = [...older, ...one.turns];
  one.earlier = got.earlier;
  if (isShown(one)) joined(older);
});
/** The totals as they are after the last answer. */
export async function readTotals(one) {
  const { totals, name } = await call('chat.get', { chat: one.id });
  Object.assign(one, { totals, name: name ?? one.name });
}
/** Reads what the service cut from a step. */
export async function loadRest(one, { turn: index, answer, step, key }) {
  const s = S.chat;
  if (s.loading) return;
  s.loading = key;
  redraw();
  try {
    s.whole.set(key, await call('chat.step', { chat: one.id, turn: index, answer, step }));
    if (s.whole.size > 20) s.whole.delete(s.whole.keys().next().value);
  } finally {
    s.loading = null;
    redraw();
  }
}
/** Good, bad or neither; it shows at once, and goes back when CodeMie refuses. */
export async function rate(one, index, n, mark, comment) {
  const answer = one.turns.find(t => t.index === index)?.answers[n];
  if (!answer) return;
  const was = answer.mark;
  answer.mark = mark;
  redraw();
  try {
    await call('chat.rate', { chat: one.id, turn: index, answer: n, mark, ...(comment ? { comment } : {}) });
  } catch (fault) {
    answer.mark = was;
    redraw();
    throw fault;
  }
}
/** Its messages are gone in CodeMie. */
export function emptied(one) {
  if (one.stream) unfollow(one.stream);
  one.reads.drop();
  Object.assign(one, { turns: [], earlier: null, stream: null, live: null, busy: false, totals: null, trouble: null });
}
