// Sending: what keeps a message from going, what goes with it, and what becomes of the message box
// when CodeMie has taken it or hasn't. A message is sent from the unit it was written in (unsent.js)
// and touches no other, whatever is opened or chosen meanwhile. The chats themselves are in talk.js.
import { call, go, redraw, S, showing, toast } from './kit.js';
import { MOST_FILES } from './attach.js';
import { showDraft } from './box.js';
import { blankAnswer, blankOne, isGoing, isUnderWay, lastAnswer, learn, main, nameOf, noFiles, takesWords } from './chat-state.js';
import { answeredAnew, asked, askedAnew, mend } from './ends.js';
import { toEnd } from './live.js';
import { noteChat, titleOf, watch } from './rail.js';
import { attach, chatName, isShown, keep, noteRunning, pageOpen, readOne, setPolicy } from './talk.js';
import { answerer, awaitsFiles, becomeChat, comeBack, draftOf, dropEdit, fit, isHere, joined, onScreen, startAnew, tell, unitOf } from './unsent.js';

/** What keeps the message in the box from being sent now, as a word; '' when it can go. */
export function whyNot() {
  const { one } = S.chat;
  const unit = unitOf();
  const d = unit.draft;
  if (S.account.state !== 'in') return 'account';
  if (d.sending !== null) return 'sending';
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
/** Sends what is in the message box. It stays there until CodeMie has taken it. */
export async function sendDraft() {
  const unit = unitOf();
  const d = unit.draft;
  const why = whyNot();
  if (why) {
    d.held = why !== 'empty';
    // What keeps it now is newer than why it wasn't sent before.
    if (d.held && why !== 'sending') d.trouble = null;
    if (unit.check === 'failed') fit(unit);
    redraw();
    return;
  }
  const { text, to, edit } = d;
  const files = [...d.files];
  Object.assign(d, { trouble: null, held: false });
  await deliver({
    assistant: answerer(), text: text.trim(), files, again: edit ? S.chat.one.turns.at(-1) : null,
    taken() {
      // Another assistant chosen meanwhile is for the next message.
      if (d.to === to) d.to = null;
      // The change was given up meanwhile: the box has its own words again.
      if (d.edit !== edit) return;
      // What was typed or added while it was on its way is the next message.
      const rest = d.text.startsWith(text) ? d.text.slice(text.length).trimStart() : d.text;
      const more = d.files.filter(f => !files.includes(f));
      const before = edit?.before ?? { text: '', files: [], to: null };
      Object.assign(d, { edit: null, text: edit ? joined(before.text, rest) : rest, files: [...before.files, ...more], to: d.to ?? before.to });
    },
    back() {
      // It is in the box again, whatever was typed over it or taken out meanwhile.
      const [was, now] = [text.trim(), d.text.trim()];
      if (!now.startsWith(was)) d.text = was.startsWith(now) ? text : joined(text, d.text);
      d.files = [...files.filter(f => !d.files.includes(f)), ...d.files];
    },
  });
}
/** Sends `text` without the message box: a starter. Not taken, it goes into the box. */
export function say(text) {
  const unit = unitOf();
  const d = unit.draft;
  const assistant = main();
  const back = () => { if (!d.text.includes(text)) d.text = joined(d.text, text); };
  // A double click: it is on its way.
  if (d.sending === text) return undefined;
  if (!assistant || isGoing(S.chat.one) || S.account.state !== 'in' || d.sending !== null || awaitsFiles(unit) || unit.check) { back(); redraw(); return undefined; }
  d.trouble = null;
  return deliver({ assistant, text, files: [], again: null, taken() {}, back });
}
/** Asks the last turn again, as it is: the answer becomes another variant of it. */
export async function answerAgain(one) {
  const { user } = one.turns.at(-1) ?? {};
  // Whether CodeMie has the question of an answer that failed is only known once the chat was read.
  await one.checking;
  if (S.chat.one !== one || one.turns.at(-1)?.user?.text !== user?.text) return undefined;
  const last = one.turns.at(-1);
  const id = last?.answers.at(-1)?.assistant ?? main()?.id;
  if (!last || !id || isGoing(one) || draftOf(one.id).sending !== null) return undefined;
  // CodeMie has nothing of a turn that is only kept here: its question is asked as a new one.
  const { text = null, files = null } = (last.was !== undefined && last.user) || {};
  return deliver({ assistant: { id, name: nameOf(id) }, text, files, again: last, taken() {}, back: null });
}

/** Why a message wasn't sent, for who doesn't see it at its box. */
function tellRefused({ one, unit, assistant, fault, hasBox, isDeleted }) {
  const isSeen = !isDeleted && pageOpen() && (one ? S.chat.at.id === one.id : isHere(unit));
  // The dialog was answered with No, or the page says already that the sign-in ended.
  const isSaid = ['cancelled', 'signed_out', 'expired'].includes(fault.code);
  if (isSeen || (one && isSaid && !isDeleted)) { if (!hasBox && !isSaid) toast(fault.message); return; }
  const why = fault.code === 'cancelled' || (isDeleted && fault.code === 'not_found') ? '' : ` ${fault.title}.`;
  if (!hasBox) { tell(`“${titleOf(one)}” didn’t get another answer.${why}`); return; }
  const name = assistant.name || nameOf(assistant.id) || 'the assistant';
  const here = isHere(unit);
  const inNew = here ? `the message box of the new chat with ${name}` : `the new chat with ${name}, under “Not sent” in your chats`;
  const where = isDeleted ? `Its chat was deleted, so now it is in ${inNew}.`
    : one ? 'It is still in the message box of its chat.' : `It is ${here ? 'still' : 'back'} in ${inNew}.`;
  tell(`Your message to ${name} wasn’t sent.${why} ${where}`);
}
/** `again`: the turn that is asked anew; `text` null: with the question it has. `back` puts a message
 *  that wasn't taken into its box again; null when it never was in one. */
async function deliver({ assistant, text, files, again, taken, back }) {
  const s = S.chat;
  const { one } = s;
  const unit = unitOf();
  const { draft: d, picks: p } = unit;
  const own = again?.was !== undefined;
  const last = one?.turns.at(-1);
  const words = takesWords(assistant);
  const args = {
    ...(one ? { chat: one.id } : {}), assistant: assistant.id, ...(text === null ? {} : { text, files: files.map(f => f.file) }), ...(again && !own ? { turn: again.index } : {}),
    ...(p.model && !words ? { model: p.model } : {}), ...(p.skills.length && !words ? { skills: p.skills.map(x => x.id) } : {}), ...(p.sources.length ? { sources: p.sources.map(x => x.id) } : {}),
    ...(words ? {} : Object.fromEntries(['web', 'code', 'images'].filter(k => p[k] !== null).map(k => [k, p[k]]))), ...(p.ask ? { ask: true } : {}),
  };
  const before = { turn: Math.floor(last?.index ?? -1), answers: last?.answers.length ?? 0 };
  d.sending = text ?? '';
  redraw();
  let got;
  try {
    got = await call('chat.send', args);
  } catch (fault) {
    if (S.chat !== s) return;
    const isDeleted = !!one && s.units.get(one.id) !== unit;
    d.sending = null;
    // Nothing was in a box, and the chat that should have had the answer is gone.
    if (isDeleted && !back) return;
    back?.();
    if (back && !['cancelled', 'signed_out', 'expired', isDeleted && 'not_found'].includes(fault.code)) d.trouble = fault;
    if (isDeleted) startAnew(unit, assistant.id, one.assistants.map(a => a.policy)); else if (one) dropEdit(one);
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
  taken();
  accepted({ was: one, unit, before, assistant, text, files, again, ...got });
  showDraft();
}
/** CodeMie has the message: it and the answer to come join the thread. */
function accepted({ was, unit, before, assistant, text, files, again, chat, stream }) {
  const s = S.chat;
  const one = s.kept.get(chat) ?? was ?? blankOne(chat, { state: 'ready', project: s.who.get(assistant.id)?.item?.project ?? null, assistants: [startOf(assistant)], isNew: true });
  if (one.state !== 'ready' || !join({ one, before, assistant, text, files, again, stream })) {
    // It is being read, perhaps as it was before: once more.
    one.reads.drop();
    s.running.set(one.id, { stream, state: 'running' });
    if (isShown(one)) readOne(one);
  }
  if (again) s.variants.delete(`${one.id}:${again.index}`);
  keep(one);
  if (!was) moveTo(one, unit, assistant);
  noteChat(one, { now: true });
  if (isShown(one)) { toEnd(); attach(one); } else watch();
  redraw();
}
/** Puts the question and an empty answer at the end, unless a reading of the chat brought them. False
 *  when the turn that was asked again isn't there. */
function join({ one, before, assistant, text, files, again, stream }) {
  const own = again?.was !== undefined;
  const isNew = !again || own;
  const there = one.turns.find(t => (isNew ? t.index > before.turn && t.was === undefined : t.index === again.index));
  const hasIt = one.stream === stream || (isNew ? !!there : (there?.answers.length ?? 0) > before.answers);
  // Read, and answered already.
  if (hasIt && one.stream !== stream && there.answers.length && !isUnderWay(there.answers.at(-1))) return true;
  if (!isNew && !there) return false;
  if (!hasIt) {
    const user = text === null ? null : { text, files: files.map(({ file, name, type, picture }) => ({ file, name, type, picture })), date: new Date().toISOString() };
    const index = isNew ? Math.floor(one.turns.at(-1)?.index ?? -1) + 1 : again.index;
    if (again && user) askedAnew(one, again, index, user); else if (user) asked(one, index, user);
    if (own) one.turns = one.turns.filter(t => t !== again);
    if (isNew) one.turns.push({ index, user, answers: [] }); else if (user) Object.assign(there, { user });
    mend(one);
    answeredAnew(one, one.turns.at(-1));
    one.turns.at(-1).answers.push(blankAnswer(assistant.id));
    one.reads.drop();
  }
  Object.assign(one, { stream, live: null, busy: false, losses: 0, trouble: null });
  noteRunning(one);
  return true;
}
const startOf = ({ id, name }) => {
  const full = S.chat.who.get(id)?.item;
  return { id, name: name || full?.name || null, hidesSteps: full ? !!full.hidesSteps : null, starters: full?.starters ?? [], policy: full?.policy ?? null, policyLocked: !!full?.policyLocked };
};
/** The new chat has its id: what its message was written in goes there, and so does the user, if they
 *  are still where they wrote it. */
function moveTo(one, unit, assistant) {
  const s = S.chat;
  const { at } = s;
  const wasHere = isHere(unit);
  const { picks } = becomeChat(unit, one.id);
  if (picks.ask) { picks.ask = assistant.id; keepAsk(one, picks, assistant.id); }
  if (!wasHere) return;
  s.at = { id: one.id, assistant: null };
  if (!pageOpen()) { s.born = { id: one.id, assistant: at.assistant }; return; }
  s.one = one;
  showing(one.id);
  go(`chat/${one.id}`, { replace: true });
}
/** `ask` was for the messages before the chat could keep a setting of its own. Until it does, each message
 *  goes on saying so. Connect takes a setting only from a page on screen: it waits for that (`keepRest`). */
async function keepAsk(one, picks, assistant) {
  const s = S.chat;
  const wasOn = onScreen();
  try {
    await setPolicy(one, picks, assistant, 'ask');
  } catch (fault) {
    // Something else was chosen meanwhile, or the chat was deleted.
    if (S.chat !== s || picks.ask !== assistant) return;
    // Nobody lacks a right: the page wasn't on screen when it was asked, or when the answer came.
    if (fault.code === 'permission' && !(wasOn && onScreen())) { s.unkept.push([one, picks, assistant]); redraw(); } else tell(`${chatName(one, 'This chat')} doesn’t keep “Ask before every tool” yet. ${fault.title}. Each message you send ${isShown(one) ? '' : 'there '}goes on asking for it.`);
  }
}
export function keepRest() { for (const x of S.chat.unkept.splice(0)) keepAsk(...x); }

// ---------------------------------------------------------------- changing the last message
/** Takes the last question back into the message box, to change it and send it again. False when there
 *  is nothing to change now, also while a message is on its way. */
export function editLast(one) {
  const last = one?.turns.at(-1);
  const d = draftOf(one?.id);
  if (!last?.user || isGoing(one) || d.sending !== null) return false;
  const before = d.edit?.before ?? { text: d.text, files: d.files, to: d.to };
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
  // While the changed question is on its way, the box keeps it: it may come back.
  if (d.edit && d.sending === null) Object.assign(d, d.edit.before, { edit: null, trouble: null, held: false });
}
