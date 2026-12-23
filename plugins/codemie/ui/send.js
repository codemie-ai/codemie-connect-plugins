// Sending: what keeps a message from going, what goes with it, and what becomes of it when CodeMie has
// taken it or hasn't. A message is sent from the unit it was written in (unsent.js) and touches no other,
// whatever is opened or chosen meanwhile. While it is on its way, onway.js shows it. The chats themselves
// are in talk.js.
import { call, go, redraw, S, showing, told, whyOf } from './kit.js';
import { bringUp, MOST_FILES } from './attach.js';
import { showDraft } from './box.js';
import { blankAnswer, blankOne, isGoing, isUnderWay, lastAnswer, learn, main, nameOf, noFiles, projectWith, takesWords } from './chat-state.js';
import { answeredAnew, asked, askedAnew, mend } from './ends.js';
import { toEnd } from './live.js';
import { noteChat, watch } from './chats.js';
import { arrived, askedTurn, indexOf, isNewTurn, isOwn, messageOf, questionOf, startOf } from './onway.js';
import { titleOf } from './rail.js';
import { attach, isShown, keep, noteRunning, pageOpen, readOne, stop } from './talk.js';
import { answerer, awaitsFiles, becomeChat, comeBack, draftOf, dropEdit, fit, isHere, joined, startAnew, tell, unitOf } from './unsent.js';

/** What keeps the message in the box from being sent now, as a word; '' when it can go. */
export function whyNot() {
  const { one } = S.chat;
  const unit = unitOf();
  const d = unit.draft;
  if (S.account.state !== 'in') return 'account';
  // The same as during the answer to it.
  if (d.sending) return 'answering';
  if (one?.state === 'error') return one.fault.code === 'not_found' ? 'gone' : 'closed';
  if (isGoing(one)) return lastAnswer(one)?.state === 'waiting' ? 'waiting' : 'answering';
  // After an answer that failed, CodeMie is asked whether it has the question that is being changed.
  if (one && (one.state !== 'ready' || (d.edit && one.checking))) return 'loading';
  if (!answerer()) return 'assistant';
  if (unit.check) return 'checking';
  if (d.files.some(f => f.state === 'up') || awaitsFiles(unit)) return 'files';
  if (d.files.some(f => f.state === 'bad')) return 'bad';
  if (d.files.length > MOST_FILES) return 'many';
  if (d.files.length && noFiles(answerer())) return 'nofiles';
  if (!d.text.trim()) return d.files.length ? 'words' : 'empty';
  return '';
}
/** Sends what is in the message box, and leaves that to the next message. */
export async function sendDraft() {
  const unit = unitOf();
  const d = unit.draft;
  const why = whyNot();
  if (why) {
    const isIdle = !d.text.trim() && !d.files.length;
    d.held = why !== 'empty' && !(isIdle && ['answering', 'waiting'].includes(why));
    // What keeps it now is newer than why it wasn't sent before.
    if (d.held) d.trouble = null;
    if (unit.check === 'failed') fit(unit);
    redraw();
    return;
  }
  const { text, files, to, edit } = d;
  const assistant = answerer();
  Object.assign(d, { trouble: null, held: false, edit: null, ...(edit?.before ?? { text: '', files: [], to: null }) });
  await deliver(unit, { assistant, text: text.trim(), files, again: edit ? S.chat.one.turns.at(-1) : null }, () => {
    // What was typed and chosen since is the next message's.
    const now = { text: d.text, files: d.files, to: d.to };
    if (edit) Object.assign(d, { edit: { ...edit, before: now }, text, files, to });
    else Object.assign(d, { text: joined(text, d.text), files: [...files, ...d.files], to: d.to ?? to });
  });
}
/** Sends `text` without the message box: a starter. Not taken, it goes into the box. */
export function say(text) {
  const unit = unitOf();
  const d = unit.draft;
  const assistant = main();
  const back = () => { if (!d.text.includes(text)) d.text = joined(d.text, text); };
  // A double click: it is on its way.
  if (d.sending?.text === text) return undefined;
  if (!assistant || isGoing(S.chat.one) || S.account.state !== 'in' || d.sending || awaitsFiles(unit) || unit.check) { back(); redraw(); return undefined; }
  d.trouble = null;
  return deliver(unit, { assistant, text, files: [], again: null }, back);
}
/** Asks the last turn again, as it is: the answer becomes another variant of it. */
export async function answerAgain(one) {
  const { user } = one.turns.at(-1) ?? {};
  // Whether CodeMie has the question of an answer that failed is only known once the chat was read.
  await one.checking;
  if (S.chat.one !== one || one.turns.at(-1)?.user?.text !== user?.text) return undefined;
  const last = one.turns.at(-1);
  const id = last?.answers.at(-1)?.assistant ?? main()?.id;
  if (!last || !id || isGoing(one) || draftOf(one.id).sending) return undefined;
  // CodeMie has nothing of a turn that is only kept here: its question is asked as a new one.
  const { text = null, files = null } = (isOwn(last) && last.user) || {};
  return deliver(unitOf(), { assistant: { id, name: nameOf(id) }, text, files: files ?? [], again: last }, null);
}
/** Stops the answer. One whose message is still on its way is stopped as soon as it begins. */
export function stopAnswer() {
  const { one } = S.chat;
  const { sending } = draftOf();
  if (!sending || one?.stream) return stop(one);
  sending.isStopped = true;
  redraw();
  return undefined;
}

/** Why a message wasn't sent, for who doesn't see it at its box. */
function tellRefused({ one, unit, assistant, fault, hasBox, isDeleted }) {
  const isSeen = !isDeleted && pageOpen() && (one ? S.chat.at.id === one.id : isHere(unit));
  // The dialog was answered with No, or the page says already that the sign-in ended.
  const isSaid = ['cancelled', 'signed_out', 'expired'].includes(fault.code);
  if (isSeen || (one && isSaid && !isDeleted)) { if (!hasBox && !isSaid) told(fault); return; }
  const why = fault.code === 'cancelled' || (isDeleted && fault.code === 'not_found') ? '' : ` ${whyOf(fault)}`;
  if (!hasBox) { tell(`“${titleOf(one)}” didn’t get another answer.${why}`); return; }
  const name = assistant.name || nameOf(assistant.id) || 'the assistant';
  const here = isHere(unit);
  const inNew = here ? `the message box of the new chat with ${name}` : `the new chat with ${name}, under “Not sent” in your chats`;
  const where = isDeleted ? `Its chat was deleted, so now it is in ${inNew}.` : `It is back in ${one ? 'the message box of its chat' : inNew}.`;
  tell(`Your message to ${name} wasn’t sent.${why} ${where}`);
}
/** Sends a message (`messageOf` in onway.js) from its unit. `back` puts one that wasn't taken into its box
 *  again; null when it never was in one. */
async function deliver(unit, what, back) {
  const s = S.chat;
  const { one } = s;
  const { draft: d, picks: p } = unit;
  const m = messageOf(one, what);
  const { assistant, text, files, again } = m;
  const words = takesWords(assistant);
  const args = {
    ...(one ? { chat: one.id } : {}), assistant: assistant.id, ...(text === null ? {} : { text }), ...(isNewTurn(m) ? {} : { turn: again.index }),
    ...(p.model && !words ? { model: p.model } : {}), ...(p.skills.length && !words ? { skills: p.skills.map(x => x.id) } : {}), ...(p.sources.length ? { sources: p.sources.map(x => x.id) } : {}),
    ...(words ? {} : Object.fromEntries(['web', 'code', 'images'].filter(k => p[k] !== null).map(k => [k, p[k]]))), ...(p.ask ? { ask: true } : {}),
  };
  d.sending = m;
  // The newest answer is looked at, whichever was.
  if (again) s.variants.delete(`${one.id}:${again.index}`);
  toEnd();
  showDraft();
  redraw();
  let got;
  try {
    await bringUp(files);
    // Another account signed in meanwhile: this message isn't its own.
    if (S.chat !== s) return;
    got = await call('chat.send', { ...args, ...(text === null ? {} : { files: files.map(f => f.file) }) });
  } catch (fault) {
    if (S.chat !== s) return;
    const isDeleted = !!one && s.units.get(one.id) !== unit;
    d.sending = null;
    // Nothing was in a box, and the chat that should have had the answer is gone.
    if (isDeleted && !back) return;
    back?.();
    if (back && !['cancelled', 'signed_out', 'expired', isDeleted && 'not_found'].includes(fault.code)) d.trouble = fault;
    if (isDeleted) startAnew(unit, assistant.id, one.asks); else if (one) dropEdit(one);
    if (!one) {
      // The chat hasn't begun, and it begins with its own assistant.
      if (d.to) { tell(`${d.to.name} can answer once the chat has begun.`); d.to = null; }
      comeBack(unit.assistant);
    }
    tellRefused({ one, unit, assistant, fault, hasBox: !!back, isDeleted });
    // At once: what is typed before the next redraw would take the place of what came back.
    showDraft();
    redraw();
    // An answer may be under way that began somewhere else; or what was asked again isn't there.
    if (one && !isDeleted && ['busy', 'not_found'].includes(fault.code)) readOne(one);
    return;
  }
  // Another account signed in meanwhile: this chat isn't its own.
  if (S.chat !== s) return;
  d.sending = null;
  const now = accepted({ was: one, unit, m, asks: !!args.ask, ...got });
  showDraft();
  if (m.isStopped) await stop(now);
}
/** CodeMie has the message: it and the answer to come join the thread. Gives the chat. */
function accepted({ was, unit, m, asks, chat, stream }) {
  const s = S.chat;
  const { assistant, again } = m;
  const one = s.kept.get(chat) ?? was ?? blankOne(chat, { state: 'ready', project: projectWith(s.who.get(assistant.id)?.item), asks, assistants: [startOf(assistant, asks)], isNew: true });
  if (one.state !== 'ready' || !join(one, m, stream)) {
    // It is being read, perhaps as it was before: once more.
    one.reads.drop();
    s.running.set(one.id, { stream, state: 'running' });
    if (isShown(one)) readOne(one);
  }
  if (again) s.variants.delete(`${one.id}:${again.index}`);
  keep(one);
  if (!was) moveTo(one, unit);
  noteChat(one, { now: true });
  if (isShown(one)) attach(one); else watch();
  redraw();
  return one;
}
/** Puts the question and an empty answer at the end, unless a reading of the chat brought them. False
 *  when the turn that was asked again isn't there. */
function join(one, m, stream) {
  const { assistant, again } = m;
  const there = arrived(one, m);
  const hasIt = !!there || one.stream === stream;
  // Read, and answered already.
  if (there && one.stream !== stream && there.answers.length && !isUnderWay(there.answers.at(-1))) return true;
  const was = askedTurn(one, m);
  if (!isNewTurn(m) && !was) return false;
  if (!hasIt) {
    const user = questionOf(m);
    const index = indexOf(one, m);
    if (was && user) askedAnew(one, was, index, user); else if (user) asked(one, index, user);
    if (isNewTurn(m)) one.turns = [...one.turns.filter(t => t !== was), { index, user, answers: [] }]; else if (user) Object.assign(was, { user });
    mend(one);
    answeredAnew(one, one.turns.at(-1));
    one.turns.at(-1).answers.push(blankAnswer(assistant.id));
    one.reads.drop();
  }
  Object.assign(one, { stream, live: null, busy: false, losses: 0, trouble: null });
  noteRunning(one);
  return true;
}
/** The new chat has its id: what its message was written in goes there, and so does the user, if they
 *  are still where they wrote it. */
function moveTo(one, unit) {
  const s = S.chat;
  const { at } = s;
  const wasHere = isHere(unit);
  becomeChat(unit, one.id);
  if (!wasHere) return;
  s.at = { id: one.id, assistant: null };
  if (!pageOpen()) { s.born = { id: one.id, assistant: at.assistant }; return; }
  s.one = one;
  showing(one.id);
  go(`chat/${one.id}`, { replace: true });
}

// ---------------------------------------------------------------- changing the last message
/** Takes the last question back into the message box, to change it and send it again. False when there
 *  is nothing to change now, also while a message is on its way. */
export function editLast(one) {
  const last = one?.turns.at(-1);
  const d = draftOf(one?.id);
  if (!last?.user || isGoing(one) || d.sending) return false;
  const before = d.edit?.before ?? { text: d.text, files: d.files, to: d.to };
  // An older answer on screen may stand under an older question.
  S.chat.variants.delete(`${one.id}:${last.index}`);
  // As a text field has it, so that a change can be told.
  const text = String(last.user.text ?? '').replace(/\r\n?/g, '\n');
  const files = (last.user.files ?? []).map(f => ({ ...f, key: f.file, state: 'ready' }));
  // Who answered it answers it again.
  const id = last.answers.at(-1)?.assistant;
  const to = id && id !== main()?.id ? { id, name: nameOf(id) } : null;
  Object.assign(d, { edit: { turn: last.was ?? last.index, user: last.user, before, text, files }, trouble: null, held: false, to, text, files });
  if (to) learn(to.id);
  return true;
}
/** What was in the box before comes back. */
export function endEdit() {
  const d = draftOf();
  if (d.edit) Object.assign(d, d.edit.before, { edit: null, trouble: null, held: false });
}
