// What the chat page keeps, `S.chat`, and what can be read off it: where the user is, what is in each
// message box, what a message goes with, who answers, and how an answer stands. No HTML and, but for
// learning about an assistant, no calls: talk.js reads and follows chats, send.js sends.
import { call, Fault, guard, redraw, S } from './kit.js';

export const NEW = 'new';
/** A failure in words, also when an answer had a shape that nobody expects. */
export const asFault = e => (e instanceof Fault ? e : new Fault('server'));

/** The chat page's state, `S.chat`. */
export const fresh = () => ({
  /** Where the user is: `{key, id, assistant}`; `key` is a chat's id or `new`. In a new chat without
   *  an assistant of its own, `usual` is the one it began with. */
  at: { key: NEW, id: null, assistant: null },
  /** The chat on screen, and the ones opened before, by id. */
  one: null, kept: new Map(),
  /** The chat a first message became while the page was closed: `{id, assistant}`, for who comes back. */
  born: null,
  /** By key: what is in the message box, and what a message goes with. */
  drafts: new Map(), picks: new Map(),
  /** Assistants as read in full, by id: `{item, fault}`. */
  who: new Map(),
  /** Rows of steps that were opened (or, at the level Full, closed), and outputs read in full. */
  folds: new Set(), whole: new Map(), loading: null,
  /** Which variant of a turn is looked at, by `chat:turn`; without one the newest. */
  variants: new Map(),
  /** Answers that failed or were stopped, by chat (ends.js). */
  ends: new Map(),
  /** Models and data sources by project, skills and assistants to pick from. */
  lists: new Map(),
  panel: false, narrow: false, said: '',
  rail: { items: [], folders: [], page: 0, more: false, state: 'idle', fault: null, at: 0, q: '', hits: null, looking: false, failed: null, open: new Set() },
  /** Answers under way in any chat, by chat: `{stream, state}`; the streams that ended here; and the
   *  chats with an answer not seen yet. */
  running: new Map(), over: new Set(), unread: new Set(),
});

// ---------------------------------------------------------------- one chat
export const blankOne = (id, more = {}) => ({
  id, state: 'loading', fault: null, name: null, folder: null, pinned: false, project: null, model: null, assistants: [], turns: [], earlier: null,
  totals: null, busy: false, stream: null, live: null, trouble: null, losses: 0, told: '', isNew: false, reads: guard(), ...more,
});
export const blankAnswer = assistant => ({ text: '', steps: [], files: [], assistant, state: 'running', date: null, seconds: null, input: null, output: null, cost: null, costPending: false, mark: null });
/** This answer runs or waits for the user. */
export const isUnderWay = answer => ['running', 'waiting'].includes(answer?.state);
/** The answer a stream writes: the last one of the last turn. */
export const lastAnswer = one => one?.turns.at(-1)?.answers.at(-1) ?? null;
/** An answer of this chat runs or waits for the user. */
export const isGoing = one => !!one && (!!one.stream || one.busy);
export const itemOf = id => S.chat.rail.items.find(c => c.id === id) ?? null;

// ---------------------------------------------------------------- the message box
/** What is in a message box: `to` is another assistant for this one message; `edit` the turn that is
 *  asked anew, with the draft it stands in front of; `sending` the text that is on its way (null when
 *  none is). A message holds on to its draft and choices themselves, not to the chat's key: that may
 *  belong to another new chat by the time CodeMie answers. */
export function draftOf(key = S.chat.at.key) {
  const { drafts } = S.chat;
  if (!drafts.has(key)) drafts.set(key, { text: '', files: [], to: null, edit: null, trouble: null, held: false, sending: null });
  return drafts.get(key);
}
const NOTHING = { model: null, skills: [], sources: [], web: null, code: null, images: null, ask: false, level: null };
/** What each message of a chat goes with; null means that the user chose nothing. */
export function picksOf(key = S.chat.at.key) {
  const { picks } = S.chat;
  if (!picks.has(key)) picks.set(key, { ...NOTHING });
  return picks.get(key);
}
/** A new chat is asked for while the first message of another is on its way: that one keeps its draft
 *  and choices, and this one begins without them. */
export function letNewGo() {
  const s = S.chat;
  if ((s.drafts.get(NEW)?.sending ?? null) === null) return;
  s.drafts.delete(NEW);
  s.picks.delete(NEW);
  if (s.at.key === NEW) s.at = { ...s.at };
}
/** Nothing was chosen here yet. */
export const isUntouched = p => Object.keys(NOTHING).every(k => (Array.isArray(p[k]) ? !p[k].length : p[k] === NOTHING[k]));
/** Two texts of a message box in one. */
export const joined = (...texts) => texts.map(t => t.trim()).filter(Boolean).join('\n\n');

/** The message that was being changed is gone, or isn't the last one any more. What stood in the box
 *  before comes back, and words or files of the change stay with it. */
export function dropEdit(one) {
  const d = S.chat.drafts.get(one.id);
  if (!d?.edit || one.turns.at(-1)?.index === d.edit.turn) return;
  const { before, text, files } = d.edit;
  Object.assign(d, {
    edit: null, held: false, to: before.to, text: d.text === text ? before.text : joined(before.text, d.text),
    files: [...before.files, ...d.files.filter(f => !files.includes(f))],
  });
}

// ---------------------------------------------------------------- who answers
const isGone = id => S.chat.who.get(id)?.fault?.code === 'not_found';
/** The assistant of the chat on screen, `{id, name}`; null when none is chosen, undefined while
 *  that isn't known yet. */
export function main() {
  const { at, one, rail } = S.chat;
  if (at.id) return one?.assistants[0] ?? itemOf(at.id)?.assistant ?? (one?.state === 'ready' ? null : undefined);
  const id = at.assistant ?? [S.settings.assistant, at.usual, rail.items.find(c => c.assistant?.id && !isGone(c.assistant.id))?.assistant.id].find(x => x && !isGone(x));
  if (id) return { id, name: nameOf(id) };
  return ['idle', 'loading'].includes(rail.state) ? undefined : null;
}
/** Who answers the message in the box. */
export const answerer = () => draftOf().to ?? main();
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
const known = who => S.chat.who.get(who?.id)?.item;
/** It runs outside CodeMie: nothing holds its tools back. */
export const isOutside = who => !!known(who)?.type && known(who).type !== 'codemie';
/** One of these takes words only: no files, and no model, skills or tools of a message's own. */
export const takesWords = who => known(who)?.type === 'bedrock_agentcore_runtime';
/** Why an assistant takes no files, or ''. */
export const noFiles = who => (takesWords(who) || known(who)?.takesFiles === false ? `${who.name || nameOf(who.id) || 'This assistant'} takes no files` : '');
/** Whether an assistant's author hides its steps; null while nobody has said. */
export const hidesSteps = (one, id) => one.assistants.find(a => a.id === id)?.hidesSteps ?? known({ id })?.hidesSteps ?? null;
