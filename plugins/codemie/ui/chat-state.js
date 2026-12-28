// What the chat page keeps, `S.chat`, and what can be read off it: where the user is, who answers, and
// how an answer stands. No HTML and, but for learning about an assistant, no calls: talk.js reads and
// follows chats, unsent.js has the message boxes, send.js sends.
import { call, Fault, guard, redraw, S } from './kit.js';

/** A new chat, in an address and in the key of its message box. */
export const NEW = 'new';
/** The key of a project's models among the lists. */
export const modelsKey = project => `models:${project ?? ''}`;
/** A failure in words, also when an answer had a shape that nobody expects. */
export const asFault = e => (e instanceof Fault ? e : new Fault('server'));

/** The chat page's state, `S.chat`. */
export const fresh = () => ({
  /** Where the user is: `{id, assistant}`, a chat or, with `id` null, a new one. In a new chat whose
   *  address names no assistant, `usual` is the one it began with; `name` is what a menu called the one
   *  chosen there; `who` is the one the message box was last drawn for, and `gone` one that proved deleted
   *  then, until that is said (unsent.js). */
  at: { id: null, assistant: null },
  /** The chat on screen, and the ones opened before, by id. */
  one: null, kept: new Map(),
  /** The chat a first message became while the page was closed: `{id, assistant}`, for who comes back. */
  born: null,
  /** What isn't sent yet (unsent.js): by key, the text and files of each message box with what they go
   *  with; the ones that have left their place to another; files that are being read, `{given, unit, doubt}`; and
   *  the one for which files are being chosen and uploaded, one at a time (`fillsNow` in unsent.js). `doubt`: the one
   *  there was when they were asked for (`takeFiles` in doubt.js). */
  units: new Map(), aside: [], coming: [], adding: null,
  /** What is still to be said about them, once the page is on screen. */
  untold: [],
  /** Assistants as read in full, by id: `{item, fault}`; and why one couldn't be read the last time. */
  who: new Map(), unknown: new Map(),
  /** Rows of steps that were opened (or, at the level Full, closed), and outputs read in full. */
  folds: new Set(), whole: new Map(), loading: null,
  /** Which variant of a turn is looked at, by `chat:turn`; without one the newest. */
  variants: new Map(),
  /** Answers that failed or were stopped, by chat (ends.js). */
  ends: new Map(),
  /** Models and data sources by project, skills and assistants to pick from. */
  lists: new Map(),
  panel: false, narrow: false, said: '',
  /** There is more of the thread below what the reader looks at. */
  below: false,
  /** The chats beside the thread (chats.js reads them, rail.js draws them): the ones that are here, the one
   *  used last on top, the folders, and when the newest were read. */
  rail: {
    items: [], folders: [], state: 'idle', fault: null, at: 0,
    /** Reading all of them (`goOn` in chats.js): the page that is next, whether there are more to read and one is
     *  being read, on the way down the list or up again, the last page there was, how many times it had to begin
     *  anew, and how many of these count, what the first page had when it began, and how much had been changed here
     *  by then, which chats have come on the way up, whether nothing has moved, which chats of the list didn't come
     *  the last time, and why it stopped. */
    page: 1, more: false, isReading: false, isDown: true, last: 1, passes: 0, times: 0, top: new Set(), began: 0, came: new Set(), isSame: true, out: new Set(), lost: null,
    /** `isListed`: all have come once; `whole`: when that was sure last; `isCut`: but for some, there are too many or
     *  they never stop changing; `first`: how many are on the first page; `gone`: deleted here; `made`: by the messages
     *  that were sent here. */
    isListed: false, whole: 0, isCut: false, first: 0, gone: new Set(), made: new Set(),
    /** The folded sections, the open folder, and how many rows are drawn of a list, by its key. */
    shut: new Set(['folders']), open: null, shown: {},
    /** The search: its words, what CodeMie found, or why it didn't. */
    q: '', hits: null, looking: false, failed: null,
  },
  /** Answers under way in any chat, by chat: `{stream, state}`; the streams that ended here; and how an
   *  answer not seen yet ended, by chat. */
  running: new Map(), over: new Set(), unread: new Map(),
});

// ---------------------------------------------------------------- the page
let isOpen = false;
/** The chat page is on screen. Only talk.js and the end of the plugin say so. */
export const pageOpen = () => isOpen;
export const setOpen = is => { isOpen = is; };

// ---------------------------------------------------------------- one chat
export const blankOne = (id, more = {}) => ({
  id, state: 'loading', fault: null, name: null, folder: null, pinned: false, project: null, model: null, asks: false, assistants: [], turns: [], earlier: null,
  totals: null, counted: false, busy: false, stream: null, live: null, trouble: null, losses: 0, told: '', isNew: false, checking: null, reads: guard(), counts: guard(), ...more,
});
export const blankAnswer = assistant => ({ text: '', steps: [], files: [], assistant, state: 'running', date: null, seconds: null, input: null, output: null, cost: null, costPending: false, mark: null, error: null, asked: null });
/** This answer runs or waits for the user. */
export const isUnderWay = answer => ['running', 'waiting'].includes(answer?.state);
/** The answer a stream writes: the last one of the last turn. */
export const lastAnswer = one => one?.turns.at(-1)?.answers.at(-1) ?? null;
/** An answer of this chat runs or waits for the user. */
export const isGoing = one => !!one && (!!one.stream || one.busy);
export const itemOf = id => S.chat.rail.items.find(c => c.id === id) ?? null;

// ---------------------------------------------------------------- who answers
export const isGone = id => S.chat.who.get(id)?.fault?.code === 'not_found';
/** The assistant of the chat on screen, `{id, name}`; null when none is chosen, undefined while
 *  that isn't known yet. */
export function main() {
  const { at, one, rail } = S.chat;
  if (at.id) return one?.assistants[0] ?? itemOf(at.id)?.assistant ?? (one?.state === 'ready' ? null : undefined);
  const id = at.assistant ?? [S.settings.assistant, at.usual, rail.items.find(c => c.assistant?.id && !isGone(c.assistant.id))?.assistant.id].find(x => x && !isGone(x));
  if (id) return { id, name: nameOf(id) || (id === at.assistant && at.name) || '' };
  return ['idle', 'loading'].includes(rail.state) ? undefined : null;
}
/** An assistant's name as far as anybody here heard it; '' when nobody did. */
export function nameOf(id) {
  // Nobody answered yet; and a chat in the list may have no assistant.
  if (!id) return '';
  const { who, one, rail } = S.chat;
  return who.get(id)?.item?.name ?? one?.assistants.find(a => a.id === id)?.name ?? rail.items.find(c => c.assistant?.id === id && c.assistant.name)?.assistant.name
    ?? S.main?.offered?.find(a => a.id === id)?.name ?? '';
}
/** A chat's name; one CodeMie hasn't named yet has its first words. */
export const titleOf = c => c?.name || c?.words || itemOf(c?.id)?.words || 'New chat';
/** The assistants that were used last, `{id, name}`, at most `n` and without `but`: those of the newest chats. CodeMie
 *  gives no name for one that is deleted, or that the user can't see any more: it isn't offered. */
export function usedLately(n, but = null) {
  const found = new Map();
  for (const { assistant: a } of S.chat.rail.items) {
    if (found.size === n) break;
    const name = a?.name || nameOf(a?.id);
    if (name && a.id !== but && !found.has(a.id) && !isGone(a.id)) found.set(a.id, { ...a, name });
  }
  return [...found.values()];
}
/** Reads an assistant once, for its starters, its model and what it takes; gives the reading. */
export function learn(id) {
  const s = S.chat;
  if (!id || s.who.has(id)) return s.who.get(id)?.reading;
  s.unknown.delete(id);
  const reading = call('assistants.get', { id }).then(item => ({ item }), fault => ({ fault })).then(got => {
    // A failure that may pass is asked again the next time.
    if (got.fault && got.fault.code !== 'not_found') { s.who.delete(id); s.unknown.set(id, asFault(got.fault)); } else s.who.set(id, got);
    if (S.chat === s) redraw();
  });
  s.who.set(id, { reading });
  return reading;
}
/** Why nothing is known of who answers here: `{state}`, `loading` while the chat or the assistant is being read, `out`
 *  when nobody is signed in, or `error` with its `fault`; null when it is known, and when nobody is chosen. */
export function gap() {
  const { at, one, who, unknown } = S.chat;
  const first = main();
  const isOpening = !!at.id && one?.state !== 'ready';
  const got = who.get(first?.id);
  if (!isOpening && (first === null || got?.item)) return null;
  const fault = isOpening ? one?.state === 'error' && one.fault : got?.fault ?? unknown.get(first?.id);
  return S.account.state !== 'in' ? { state: 'out' } : fault ? { state: 'error', fault } : { state: 'loading' };
}
const known = who => S.chat.who.get(who?.id)?.item;
/** An assistant, as read in full, runs outside CodeMie: nothing holds its tools back. */
export const isForeign = full => !!full?.type && full.type !== 'codemie';
export const isOutside = who => isForeign(known(who));
/** The project of the chats with an assistant, as read in full; null when there is none. One of the
 *  Marketplace brings none: the user may not be in its project. */
export const projectWith = full => (full?.global ? null : full?.project ?? null);
/** One of these takes words only: no files, and no model, skills or tools of a message's own. */
export const takesWords = who => known(who)?.type === 'bedrock_agentcore_runtime';
/** Why an assistant takes no files, or ''. */
export const noFiles = who => (takesWords(who) || known(who)?.takesFiles === false ? `${who.name || nameOf(who.id) || 'This assistant'} takes no files` : '');
/** Whether an assistant's author hides its steps; null while nobody has said. */
export const hidesSteps = (one, id) => one.assistants.find(a => a.id === id)?.hidesSteps ?? known({ id })?.hidesSteps ?? null;
