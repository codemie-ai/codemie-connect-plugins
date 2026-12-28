// The message that is on its way to CodeMie. It has left its box, and is no part of its chat yet: it is
// `draft.sending` of the unit it was written in (unsent.js), and nowhere else. The thread shows it as the
// turn it is going to be. Only send.js makes a turn of the chat out of it, once CodeMie has taken it; so no
// reading of the chat can double it or throw it away.
import { S } from './kit.js';
import { showDraft } from './box.js';
import { blankAnswer, blankOne } from './chat-state.js';
import { settle } from './doubt.js';
import { unitOf } from './unsent.js';

/** A message: who answers it, its words and files, `again` for a turn that is asked anew (`text` null: with
 *  the question it has), and what the chat had when it went: the number of its last turn and how many
 *  answers that has. `isStopped`: its answer isn't wanted any more. */
export const messageOf = (one, { assistant, text, files, again }) => {
  const last = one?.turns.at(-1);
  return { assistant, text, files, again, turn: last?.index ?? -1, answers: last?.answers.length ?? 0, date: new Date().toISOString(), isStopped: false };
};
/** A turn that only this page has (ends.js): CodeMie gets its question as a new one. */
export const isOwn = turn => turn?.was !== undefined;
/** It makes a turn of its own. */
export const isNewTurn = ({ again }) => !again || isOwn(again);
/** The number its turn gets. */
export const indexOf = (one, m) => (isNewTurn(m) ? Math.floor(one.turns.at(-1)?.index ?? -1) + 1 : m.again.index);
/** The turn that is asked anew, as the chat has it now: a reading makes other objects. */
export const askedTurn = (one, { again }) => one.turns.find(t => again && (isOwn(again) ? t === again || (t.was === again.was && t.user === again.user) : !isOwn(t) && t.index === again.index));
/** Its question, as a turn has it; null when the turn keeps the one it has. */
export const questionOf = ({ text, files, date }) => (text === null ? null : { text, files: files.map(({ file, name, type, picture }) => ({ file, name, type, picture })), date });

const plain = text => String(text ?? '').replace(/\s+/g, ' ').trim();
/** The same words, whatever CodeMie did to the space between them. */
export const isSameText = (a, b) => plain(a) === plain(b);
/** The turn with its answer that came with a reading of the chat, before CodeMie's reply to the message did.
 *  Another turn may have come instead, of a question that was asked elsewhere: it has other words, and
 *  nothing is being answered. */
export function arrived(one, m) {
  if (!isNewTurn(m)) { const t = askedTurn(one, m); return t && t.answers.length > m.answers ? t : null; }
  const since = one.turns.filter(t => t.index > m.turn && !isOwn(t));
  return since.find(t => isSameText(t.user?.text, m.text)) ?? (one.stream ? since.at(-1) : null) ?? null;
}

/** A turn asks what the message does: in its very words, and with as many files. Another one may have come from
 *  elsewhere meanwhile. */
const isOf = ({ user }, m) => isSameText(user?.text, m.text) && (user?.files?.length ?? 0) === m.files.length;
/** The chat has the message. */
function hasIt(one, m) {
  if (isNewTurn(m)) return one.turns.some(t => t.index > m.turn && !isOwn(t) && isOf(t, m));
  const t = askedTurn(one, m);
  return !!t && isOf(t, m) && (t.answers.length > m.answers || !!one.stream || !isOf(m.again, m));
}
/** A chat was read, or couldn't be: a message to it that came back, though CodeMie may have it (doubt.js), may be
 *  there. Gives the one that is. */
export function lookIn(one, isRead = true) {
  const d = S.chat.units.get(one.id)?.draft;
  if (!d?.doubt) return null;
  const { m } = d.doubt;
  if (!isRead || !hasIt(one, m)) { d.doubt.look = isRead ? 'done' : 'failed'; return null; }
  settle(d);
  showDraft();
  return m;
}
/** This chat is what the first message `m` has become. */
export const isChatOf = (one, m) => one.turns.length === 1 && !one.earlier && one.assistants[0]?.id === m.assistant.id && isOf(one.turns[0], m);

/** The turn it is going to be, with the answer that is about to begin. */
function turnOf(one, m) {
  const was = askedTurn(one, m);
  const user = questionOf(m) ?? was?.user;
  if (!user) return null;
  // Each older answer goes with the question it was given to.
  const older = (was?.answers ?? []).map(a => { const asked = a.asked ?? was.user?.text ?? null; return { ...a, asked: asked === user.text ? null : asked }; });
  return { index: indexOf(one, m), user, answers: [...older, blankAnswer(m.assistant.id)] };
}
/** An assistant as a chat names it, as far as it is known. */
export const startOf = ({ id, name }, asks) => {
  const full = S.chat.who.get(id)?.item;
  return { id, name: name || full?.name || null, hidesSteps: full ? !!full.hidesSteps : null, starters: full?.starters ?? [], policy: asks && full?.policy && !full.policyLocked ? 'ask' : full?.policy ?? null, policyLocked: !!full?.policyLocked };
};
/** The chat on screen as the user sees it: with the message that is on its way. For a new chat null, until its
 *  first message goes. */
export function seen() {
  const { one } = S.chat;
  const { draft: { sending: m }, picks } = unitOf();
  if (!m || (one && (one.state !== 'ready' || arrived(one, m)))) return one;
  const base = one ?? blankOne(null, { state: 'ready', assistants: [startOf(m.assistant, picks.ask)] });
  const turn = turnOf(base, m);
  if (!turn) return one;
  const was = askedTurn(base, m);
  const turns = was && !isNewTurn(m) ? base.turns.map(t => (t === was ? turn : t)) : [...base.turns.filter(t => t !== was), turn];
  return { ...base, turns, busy: true, trouble: null };
}
