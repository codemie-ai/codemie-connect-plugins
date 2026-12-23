// Answers that failed or were stopped. Why an answer failed is told once, when its stream ends, and
// CodeMie may store nothing of such an answer, not even its question. So each is kept here, by chat,
// while Connect runs, and put back whenever the chat is read again.
//
// What CodeMie doesn't have is marked: such an answer has `own`, and a whole turn of them has `was`,
// the number it had. That turn stands between two numbers of CodeMie's (0.5 is after 0), since the
// next question gets its old one.
import { S } from './kit.js';
import { isUnderWay } from './chat-state.js';

// One question may be asked twice with the same words, so a kept answer names its question by the
// object it was asked with, not by its text. A turn that was just read has another object: `asked`
// remembers, by its number, which question was asked there last.
const endsOf = one => S.chat.ends.get(one.id) ?? { list: [], asked: new Map() };
/** Two questions with the same words. */
export const isSame = (a, b) => a?.text === b?.text;
/** The question of a turn, as it was asked here; that of any other turn is its own. */
function questionOf(one, turn) {
  const here = endsOf(one).asked.get(turn.index);
  return here && isSame(here, turn.user) ? here : turn.user;
}
function keep(one, list, index, user) {
  S.chat.ends.set(one.id, { list, asked: new Map(endsOf(one).asked).set(index, user) });
}

/** Keeps the last answer of the chat's last turn: `error` is the reason, null when it was stopped;
 *  `stream` is the one it came by. */
export function keepEnd(one, error, stream) {
  const turn = one.turns.at(-1);
  const user = questionOf(one, turn);
  const n = turn.answers.length - 1;
  keep(one, [...endsOf(one).list.filter(e => e.stream !== stream), { index: turn.index, n, user, answer: turn.answers[n], error, stream, isPast: false }], turn.index, user);
}
/** A question was sent, as `user` in turn `index`. */
export function asked(one, index, user) {
  if (endsOf(one).list.length) keep(one, endsOf(one).list, index, user);
}
/** The question of `turn` is asked anew, as `user` in turn `index`: the answers kept for it go along, and
 *  each answer remembers the question it was given to, if that is another one now. */
export function askedAnew(one, turn, index, user) {
  const before = questionOf(one, turn);
  const kept = endsOf(one).list.filter(e => e.user === before);
  const { answers } = one.turns.find(t => t.index === turn.index) ?? turn;
  for (const answer of new Set([...answers, ...kept.map(e => e.answer)])) {
    const was = answer.asked ?? before?.text ?? null;
    answer.asked = was === user.text ? null : was;
  }
  for (const e of kept) Object.assign(e, { index, user });
  asked(one, index, user);
}
/** The last question gets another answer: the ones it has are older. */
export function answeredAnew(one, turn) {
  const user = questionOf(one, turn);
  for (const e of endsOf(one).list) if (e.user === user) e.isPast = true;
}
/** CodeMie's answer is the kept one: as it was when it ended here, or whole by now. An older one that
 *  never had a word could be any. */
const isThis = (there, { answer, isPast }) => there.state === answer.state || there.text === answer.text || isWhole(there, answer, isPast);
const isWhole = (there, answer, isPast) => there.state === 'done' && typeof there.text === 'string' && there.text.length > answer.text.length && there.text.startsWith(answer.text) && (answer.text !== '' || (answer.state === 'stopped' && !isPast));
/** Puts the kept answers where they belong among the turns that were just read. */
export function mend(one) {
  for (const e of endsOf(one).list) {
    const { index, n, user, answer, error } = e;
    const own = { ...answer, error, own: e };
    const mine = one.turns.find(t => questionOf(one, t) === user);
    if (mine) {
      const there = mine.answers[n];
      if (mine.answers.some(a => a.own === e)) continue;
      if (!there || there.own || isUnderWay(there) || !isThis(there, e)) { mine.answers.splice(n, 0, own); continue; }
      if (isWhole(there, answer, e.isPast)) endsOf(one).list = endsOf(one).list.filter(x => x !== e); else Object.assign(there, { state: answer.state, error });
      continue;
    }
    const next = one.turns.findIndex(t => t.index >= index);
    // It may just not be loaded yet.
    if (next === 0 && one.earlier !== null) continue;
    const place = next < 0 ? one.turns.length : next;
    one.turns.splice(place, 0, { index: ((one.turns[place - 1]?.index ?? index - 1) + index) / 2, was: index, user, answers: [own] });
  }
}
/** The number CodeMie has for answer `n` of a turn; null for one it doesn't have. */
export const numberOf = (turn, n) => (turn?.answers[n] && !turn.answers[n].own ? turn.answers.slice(0, n).filter(a => !a.own).length : null);
