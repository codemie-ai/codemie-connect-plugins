// Answers that failed or were stopped. Why an answer failed is told once, when its stream ends, and
// CodeMie may store nothing of such an answer, not even its question. So each is kept here, by chat,
// while Connect runs, and put back whenever the chat is read again.
//
// What CodeMie doesn't have is marked: such an answer has `own`, and a whole turn of them has `was`,
// the number it had. That turn stands between two numbers of CodeMie's (0.5 is after 0), since the
// next question gets its old one.
import { S } from './kit.js';
import { isUnderWay } from './chat-state.js';

const endsOf = one => S.chat.ends.get(one.id) ?? [];
const isSame = (a, b) => a?.text === b?.text;

/** Keeps the last answer of the chat's last turn: `error` is the reason, null when it was stopped. */
export function keepEnd(one, error) {
  const { index, user, answers } = one.turns.at(-1);
  const n = answers.length - 1;
  S.chat.ends.set(one.id, [...endsOf(one).filter(e => e.index !== index || e.n !== n || !isSame(e.user, user)), { index, n, user, answer: answers[n], error }]);
}
/** The question of `turn` is asked anew, as `user` in turn `index`: the answers kept for it go along. */
export function askedAnew(one, turn, index, user) {
  for (const e of endsOf(one)) if (e.index === (turn.was ?? turn.index) && isSame(e.user, turn.user)) Object.assign(e, { index, user });
}
/** Puts the kept answers where they belong among the turns that were just read. */
export function mend(one) {
  for (const e of endsOf(one)) {
    const { index, n, user, answer, error } = e;
    const own = { ...answer, error, own: e };
    const mine = one.turns.find(t => (t.was ?? t.index) === index && isSame(t.user, user));
    if (mine) {
      const there = mine.answers[n];
      if (mine.answers.some(a => a.own === e)) continue;
      if (there && !there.own && !isUnderWay(there) && (there.state === answer.state || there.text === answer.text)) Object.assign(there, { state: answer.state, error }); else mine.answers.splice(n, 0, own);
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
