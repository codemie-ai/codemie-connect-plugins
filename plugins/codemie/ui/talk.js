// The chats behind the chat page: what is read of one, and the answer that arrives in it. What is
// sent is in send.js. No HTML here: thread.js, composer.js and rail.js draw what is in `S.chat`.
import { call, Fault, go, guard, isId, once, redraw, S, showing, toast, told } from './kit.js';
import { ready } from './account.js';
import { asFault, blankAnswer, blankOne, hidesSteps, isGoing, isUnderWay, lastAnswer, learn, main, nameOf, NEW, pageOpen, setOpen } from './chat-state.js';
import { keepEnd, mend, numberOf } from './ends.js';
import { follow, unfollow } from './stream.js';
import { announce, holdSight, paintAnswer, paintSides, toEnd } from './live.js';
import { changedSince, changesNow, noteChat, refreshChats } from './chats.js';
import { lookIn } from './onway.js';
import { freshen } from './rail.js';
import { draftOf, dropEdit, letGo, tell } from './unsent.js';

/** So many chats stay in memory: going back to one shows it at once, while it is read again. */
const KEPT = 8;
/** An answer that Connect doesn't keep, though the chat still names it: so often the chat is read again. */
const LOSSES = 3;
/** The same for one that can't be joined: it has just ended; or it is too long for Connect, or one too
 *  many at once, and only the chat says which. */
const TRIES = { not_found: LOSSES, limit: 1 };

// ---------------------------------------------------------------- opening and leaving
const turn = guard();
export const isShown = one => pageOpen() && S.chat.one === one;

/** The place a route names; none names the one where the user was last. `isBack`: the page wasn't on
 *  screen. */
function placeOf(route, isBack) {
  const s = S.chat;
  const [first, second] = route.split('/');
  if (!first) return s.at;
  if (first !== NEW) return { id: first, assistant: null };
  const assistant = second && isId(second) ? second : null;
  // Something else starts a new chat (draft.js). Otherwise who comes back to a new chat finds the
  // message they sent there: still on its way, or in the chat it became.
  if (S.draft) letGo(); else if (isBack && s.born?.assistant === assistant) return { id: s.born.id, assistant: null };
  const isSame = !s.at.id && s.at.assistant === assistant;
  return isSame && (assistant || draftOf().sending) ? s.at : { id: null, assistant };
}
export function keep(one) {
  const { kept, running } = S.chat;
  kept.delete(one.id);
  kept.set(one.id, one);
  // One with an answer under way stays: nothing of it is lost when the user comes back.
  for (const [id, old] of kept) if (kept.size > KEPT && !running.has(id) && old !== S.chat.one) kept.delete(id);
}

/** The page shows `route`: reads what isn't here and follows an answer that is under way. */
export async function openChat(route) {
  const s = S.chat;
  const mine = turn.take();
  const at = placeOf(route, !pageOpen());
  setOpen(true);
  s.born = null;
  const was = s.one;
  if (was && was.id !== at.id) leaveOne(was);
  s.at = at;
  s.one = at.id ? s.kept.get(at.id) ?? (isId(at.id) ? blankOne(at.id) : blankOne(at.id, { state: 'error', fault: new Fault('not_found') })) : null;
  if (s.one) keep(s.one);
  // A new chat that has just got its address is on screen already, and the reader may have gone up in it.
  if (!(was?.isNew && was === s.one)) toEnd();
  showing(at.id);
  if (at.id && route.split('/')[0] === NEW) go(`chat/${at.id}`, { replace: true });
  if (!(await ready()) || !mine() || S.chat !== s) return;
  if (s.one) { freshen(); s.unread.delete(s.one.id); await openOne(s.one); return; }
  // A new chat stays with the assistant it began with, whatever is used elsewhere meanwhile. Without
  // a choice that is the one used last, and only the list says which.
  const begin = () => { const who = main(); if (who && !at.assistant) at.usual = who.id; learn(who?.id); };
  begin();
  await freshen();
  if (mine() && S.chat === s) begin();
}
async function openOne(one) {
  if (!isId(one.id)) return;
  // The chat a message has just made is all here.
  if (one.isNew) { one.isNew = false; attach(one); } else await readOne(one);
  if (isShown(one)) learn(one.assistants[0]?.id);
}
/** The page left the screen. */
export function closeChat() {
  setOpen(false);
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
  const asked = changesNow();
  if (one.state === 'error') Object.assign(one, { state: 'loading', fault: null });
  if (one.stream) attach(one);
  redraw();
  try {
    const got = await call('chat.get', { chat: one.id });
    if (!mine() || S.chat !== s) return;
    // An answer above the reader may have become another one.
    if (isShown(one)) holdSight();
    merge(one, { ...got, ...changedSince(one.id, asked) });
  } catch (e) {
    if (!mine() || S.chat !== s) return;
    const fault = asFault(e);
    lookIn(one, false);
    if (one.state === 'ready' && fault.code !== 'not_found') one.trouble = { fault, final: true }; else Object.assign(one, { state: 'error', fault });
  }
  attach(one);
  redraw();
}
/** The same when it isn't known what CodeMie has of the last message: “Answer again” waits for it. */
export function check(one) {
  const checking = readOne(one).finally(() => { if (one.checking === checking) { one.checking = null; redraw(); } });
  one.checking = checking;
}
/** A turn whose answers can be counted, whatever came. */
const tidy = t => ({ ...t, answers: Array.isArray(t.answers) ? t.answers : [] });
function merge(one, got) {
  const { earlier, running, ...rest } = got;
  const turns = got.turns.map(tidy);
  if (one.stream && one.stream !== running) { unfollow(one.stream); one.live = null; }
  // Older turns that were loaded stay in front, if nothing is missing between them.
  const older = turns.length ? one.turns.filter(t => t.was === undefined && t.index < turns[0].index) : [];
  const joins = older.length && older.at(-1).index === turns[0].index - 1;
  Object.assign(one, rest, { assistants: rest.assistants ?? [], counted: true, state: 'ready', fault: null, trouble: null, stream: running, turns: joins ? [...older, ...turns] : turns, earlier: joins ? one.earlier : earlier });
  if (!isGoing(one)) one.losses = 0;
  mend(one);
  // Its answer was to be stopped when the reply got lost.
  if (lookIn(one)?.isStopped && one.stream) stop(one).catch(told);
  dropEdit(one);
  noteRunning(one);
  noteChat(one);
  learnAll(one);
}

// ---------------------------------------------------------------- which answer it is
/** What tells an answer from another one in its place. Its date doesn't: CodeMie may store the same one again. */
const signOf = a => JSON.stringify([a.assistant, a.text, (a.steps ?? []).map(s => s.id)]);
/** The same of the answer that CodeMie has as `number` in turn `index`; null when there is none. */
export function signAt(one, index, number) {
  const answer = one.turns.find(t => t.index === index)?.answers.filter(a => !a.own)[number];
  return answer ? signOf(answer) : null;
}
/** The answers that are over in turn `from` and after it, as CodeMie has them. */
const overIn = (turns, from) => JSON.stringify(turns.filter(t => t.was === undefined && t.index >= from)
  .map(t => [t.index, t.answers.filter(a => !a.own && !isUnderWay(a)).map(signOf)]).filter(([, all]) => all.length));
/** Whether `turns`, just read, have other answers than the page shows of them. */
function isOther(one, turns) {
  const first = list => list.find(t => t.was === undefined)?.index ?? 0;
  const from = Math.max(first(one.turns), first(turns));
  return overIn(one.turns, from) !== overIn(turns, from);
}
/** Reads turn `index` and the ones before it again: `readOne` reads the newest only. */
async function readOlder(one, index) {
  const { turns } = await call('chat.get', { chat: one.id, before: index + 1 });
  const now = new Map(turns.map(t => [t.index, tidy(t)]));
  if (isShown(one)) holdSight();
  one.turns = one.turns.map(t => (t.was === undefined && now.get(t.index)) || t);
  mend(one);
  redraw();
}
/** `run` does something with the answer that CodeMie has as `number` in turn `index`. When another one has come to
 *  its place Connect refuses that (`not_found`): the chat is read again then, and it is said. */
export async function onAnswer(one, index, number, run) {
  const was = signAt(one, index, number);
  try {
    return await run();
  } catch (fault) {
    if (fault.code !== 'not_found' || !isShown(one)) throw fault;
    await readOne(one);
    if (one.state === 'ready' && signAt(one, index, number) === was) await readOlder(one, index).catch(() => {});
    // When the chat itself is gone the page says so.
    if (isShown(one) && one.state === 'ready') toast('This answer has changed in CodeMie, so that wasn’t done.');
    throw new Fault('cancelled');
  }
}

// ---------------------------------------------------------------- the answer under way
/** Tells the list whether this chat has an answer under way. */
export function noteRunning(one) {
  const { running } = S.chat;
  if (one.stream) running.set(one.id, { stream: one.stream, state: lastAnswer(one)?.state === 'waiting' ? 'waiting' : 'running' }); else if (!one.busy) running.delete(one.id);
}
/** Follows the chat's answer, if there is one and the chat is on screen. */
export function attach(one) {
  if (!isShown(one)) return;
  if (!one.stream) { if (one.busy) join(one); return; }
  const last = one.turns.at(-1);
  if (last && !isUnderWay(last.answers.at(-1))) last.answers.push(blankAnswer(one.assistants[0]?.id ?? null));
  one.live = follow(one.stream, listener(one));
  put(one);
  learnAll(one);
}
/** Steps are shown once it is known that their assistant's author doesn't hide them. */
function learnAll(one) {
  for (const id of new Set(one.turns.flatMap(t => t.answers.map(a => a.assistant)))) if (id && hidesSteps(one, id) === null) learn(id);
}
/** CodeMie is answering and Connect has no stream of it: it asks for one. */
async function join(one) {
  const mine = one.reads.take();
  try {
    const { stream } = await call('chat.join', { chat: one.id });
    if (!mine()) return;
    Object.assign(one, { stream, busy: false });
    noteRunning(one);
    attach(one);
  } catch (fault) {
    if (!mine()) return;
    if (TRIES[fault.code] && (one.losses += 1) <= TRIES[fault.code]) { await readOne(one); return; }
    one.trouble = { fault, final: true, isCut: true };
  }
  redraw();
}
/** What was heard goes into the answer; before the first word it stays as it is. */
function put(one) {
  const { version, text, steps, state } = one.live;
  if (version) Object.assign(lastAnswer(one) ?? {}, { text, steps, state });
}
/** Says that calls wait, once for the same ones. */
function tellWaiting(one, { state, steps }) {
  const calls = steps.filter(x => x.state === 'waiting').map(x => x.id).join(' ');
  if (state !== 'waiting') { one.told = ''; return; }
  if (!calls || calls === one.told) return;
  one.told = calls;
  announce(`${nameOf(lastAnswer(one)?.assistant) || 'The assistant'} waits for your OK.`);
}
/** `trouble` is `{fault, final, isCut}`: `final`, nothing tries again by itself; `isCut`, the answer
 *  goes on and isn't followed any more. */
const listener = one => ({
  changed(live) {
    const was = lastAnswer(one)?.state;
    const hadTrouble = !!one.trouble;
    Object.assign(one, { losses: 0, trouble: null });
    put(one);
    tellWaiting(one, live);
    if (was === live.state && !hadTrouble) { paintAnswer(); return; }
    noteRunning(one);
    redraw();
  },
  ended(live) {
    // Its steps fold above what the reader may be at.
    holdSight();
    put(one);
    const { state, error } = live;
    const stored = live.turn && tidy(live.turn);
    one.reads.drop();
    one.counts.drop();
    const { stream } = one;
    S.chat.over.add(stream);
    Object.assign(one, { counted: false, stream: null, live: null, busy: false, trouble: null, losses: 0, told: '' });
    noteRunning(one);
    // It takes the place of the turn it was written in; with another index than ours, a turn came
    // in before it that isn't here.
    const isKnown = !!stored && one.turns.at(-1)?.index === stored.index;
    if (stored) one.turns[Math.max(0, one.turns.length - 1)] = stored;
    mend(one);
    const last = lastAnswer(one);
    if (last && state !== 'done') { last.error = error; keepEnd(one, error, stream); }
    const who = nameOf(last?.assistant) || 'The assistant';
    announce({ done: `${who} answered.`, stopped: 'The answer was stopped.', error: 'The answer ended with an error.' }[state]);
    redraw();
    refreshChats();
    // Then the chat itself says how it is now: after an answer that isn't whole, whether CodeMie has
    // its question at all; after somebody else's, who goes on.
    if (state !== 'done') check(one);
    else if (!isKnown || last?.assistant !== one.assistants[0]?.id) readOne(one); else if (S.chat.panel) readTotals(one).then(paintSides, () => {});
  },
  async lost() {
    one.losses += 1;
    one.live = null;
    if (one.losses > LOSSES) { one.trouble = { fault: new Fault('not_found'), final: true, isCut: true }; redraw(); return; }
    one.stream = null;
    await readOne(one);
  },
  trouble(fault, final) {
    one.trouble = fault && { fault, final, isCut: final };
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
  const first = one.turns[0];
  const older = got.turns.map(tidy).filter(t => t.index < (first?.index ?? Infinity));
  one.turns = [...older, ...one.turns];
  one.earlier = got.earlier;
  mend(one);
  if (isShown(one)) joined(one.turns.slice(0, first ? one.turns.indexOf(first) : undefined));
});
/** What the panel shows of a chat, as it is after an answer. The whole chat is read for it, so only when
 *  something was answered since the last time, or a cost was still to come. */
export async function readTotals(one) {
  if (one.counted && !one.turns.some(t => t.answers.some(a => a.costPending))) return;
  const mine = one.counts.take();
  const { totals, name, model, asks, assistants, turns } = await call('chat.get', { chat: one.id });
  if (!mine()) return;
  // Connect takes what it gave last for what is on screen, and rates or saves that.
  if (isShown(one) && isOther(one, turns.map(tidy))) { await readOne(one); return; }
  Object.assign(one, { totals, model, asks, counted: true });
  let isNew = !!name && name !== one.name;
  if (isNew) one.name = name;
  for (const t of one.turns) {
    const answers = turns.find(x => x.index === t.index)?.answers ?? [];
    t.answers.forEach((a, n) => {
      const now = a.costPending && answers[numberOf(t, n) ?? -1];
      if (now && !now.costPending) { Object.assign(a, { cost: now.cost, costPending: false }); isNew = true; }
    });
  }
  if (isNew) redraw();
  for (const a of one.assistants) { const { policy, policyLocked } = assistants.find(x => x.id === a.id) ?? a; Object.assign(a, { policy, policyLocked }); }
}
/** What one of the chat's assistants asks from now on. Asking less than now opens Connect's dialog: what it
 *  gives back is what applies. “Ask before every tool” is for everybody who answers in this chat. */
export async function setPolicy(one, assistant, policy) {
  const got = await call('chat.policy', { chat: one.id, assistant, policy });
  one.asks ||= policy === 'ask';
  const a = one.assistants.find(x => x.id === assistant);
  if (a) a.policy = got.policy;
  if (got.running) tell('This counts from the next message on. The answer under way goes on with the old rule.');
  // What was read before this doesn't know it: it is dropped, and the chat read again.
  one.counts.drop();
  if (isShown(one)) readOne(one);
}
/** Reads what the service cut from a step. */
export async function loadRest(one, { turn: index, answer: n, step, key }) {
  const s = S.chat;
  const answer = numberOf(one.turns.find(t => t.index === index), n);
  if (s.loading || answer === null) return;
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
export async function rate(one, index, n, mark) {
  const at = one.turns.find(t => t.index === index);
  const number = numberOf(at, n);
  if (number === null) return;
  const answer = at.answers[n];
  const was = answer.mark;
  answer.mark = mark;
  redraw();
  try {
    await onAnswer(one, index, number, () => call('chat.rate', { chat: one.id, turn: index, answer: number, mark }));
  } catch (fault) {
    answer.mark = was;
    redraw();
    throw fault;
  }
}
/** Its messages are gone in CodeMie. */
export function emptied(one) {
  const { over, ends, variants } = S.chat;
  if (one.stream) { unfollow(one.stream); over.add(one.stream); }
  one.reads.drop();
  Object.assign(one, { turns: [], earlier: null, stream: null, live: null, busy: false, totals: null, counted: true, trouble: null, losses: 0, told: '' });
  ends.delete(one.id);
  for (const key of variants.keys()) if (key.startsWith(`${one.id}:`)) variants.delete(key);
  noteRunning(one);
  dropEdit(one);
}
