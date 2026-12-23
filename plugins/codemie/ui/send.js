// Sending: what keeps a message from going, what goes with it, and what becomes of the message box
// when CodeMie has taken it or hasn't. A message is sent with the draft and the choices it was
// written with; whatever is opened or chosen meanwhile, it touches no others. The chats themselves
// are in talk.js.
import { call, go, redraw, S, showing, toast } from './kit.js';
import {
  answerer, blankAnswer, blankOne, draftOf, isGoing, isUnderWay, isUntouched, joined, lastAnswer, learn, main, nameOf, NEW, noFiles, picksOf, takesWords,
} from './chat-state.js';
import { askedAnew, mend } from './ends.js';
import { toEnd } from './live.js';
import { noteChat, watch } from './rail.js';
import { attach, isShown, keep, noteRunning, pageOpen, readOne, setPolicy } from './talk.js';

/** A meeting's notes are being read for this new chat: sent without them, they would come into the next one. */
const awaitsNotes = () => S.chat.at.key === NEW && !!S.draft?.reading;
/** What keeps the message in the box from being sent now, as a word; '' when it can go. */
export function whyNot() {
  const { one } = S.chat;
  const d = draftOf();
  if (S.account.state !== 'in') return 'account';
  if (d.sending !== null) return 'sending';
  if (one?.state === 'error') return one.fault.code === 'not_found' ? 'gone' : 'closed';
  if (isGoing(one)) return lastAnswer(one)?.state === 'waiting' ? 'waiting' : 'answering';
  if (one && one.state !== 'ready') return 'loading';
  if (!answerer()) return 'assistant';
  if (d.files.some(f => f.state === 'up') || awaitsNotes()) return 'files';
  if (d.files.some(f => f.state === 'bad')) return 'bad';
  if (d.files.length && noFiles(answerer())) return 'nofiles';
  if (!d.text.trim()) return d.files.length ? 'words' : 'empty';
  return '';
}
/** Sends what is in the message box. It stays there until CodeMie has taken it. */
export async function sendDraft() {
  const d = draftOf();
  const why = whyNot();
  if (why) {
    d.held = why !== 'empty';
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
    refused: fault => { d.trouble = fault; },
  });
}
/** Sends `text` without the message box: a starter. Not taken, it goes into the box. */
export function say(text) {
  const d = draftOf();
  const assistant = main();
  const intoBox = () => { if (!d.text.includes(text)) d.text = joined(d.text, text); };
  // A double click: it is on its way.
  if (d.sending === text) return undefined;
  if (!assistant || isGoing(S.chat.one) || S.account.state !== 'in' || d.sending !== null || awaitsNotes()) { intoBox(); redraw(); return undefined; }
  d.trouble = null;
  return deliver({ assistant, text, files: [], again: null, taken() {}, refused(fault) { intoBox(); d.trouble = fault; } });
}
/** Asks the last turn again, as it is: the answer becomes another variant of it. */
export function answerAgain(one) {
  const last = one.turns.at(-1);
  const id = last?.answers.at(-1)?.assistant ?? main()?.id;
  if (!last || !id || isGoing(one) || draftOf(one.id).sending !== null) return undefined;
  // CodeMie has nothing of a turn that is only kept here: its question is asked as a new one.
  const { text = null, files = null } = (last.was !== undefined && last.user) || {};
  return deliver({ assistant: { id, name: nameOf(id) }, text, files, again: last, taken() {}, refused: fault => toast(fault.message) });
}

/** `again`: the turn that is asked anew; `text` null: with the question it has. */
async function deliver({ assistant, text, files, again, taken, refused }) {
  const s = S.chat;
  const { one, at } = s;
  const d = draftOf();
  const p = picksOf();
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
    d.sending = null;
    // The dialog was answered with No, or the page says already that the sign-in ended.
    const isSaid = ['cancelled', 'signed_out', 'expired'].includes(fault.code);
    if (!isSaid) refused(fault);
    if (!one) giveBack(d, p);
    if (!isSaid && (!pageOpen() || s.at.key !== (one?.id ?? NEW))) toast(`Your message wasn’t sent. ${fault.title}. It is still in the message box of ${one ? 'its chat' : 'a new chat'}.`);
    redraw();
    // An answer may be under way that began somewhere else; or what was asked again isn't there.
    if (one && ['busy', 'not_found'].includes(fault.code)) readOne(one);
    return;
  }
  // Another account signed in meanwhile: this chat isn't its own.
  if (S.chat !== s) return;
  d.sending = null;
  taken();
  accepted({ was: one, at, d, p, before, assistant, text, files, again, ...got });
}
/** A first message wasn't taken, and another new chat was opened meanwhile: it goes back into the box
 *  for new chats, with its choices if nothing was begun there. */
function giveBack(d, p) {
  const { drafts, picks } = S.chat;
  const now = draftOf(NEW);
  if (now === d) return;
  if (!now.text.trim() && !now.files.length && now.sending === null && isUntouched(picksOf(NEW))) { drafts.set(NEW, d); picks.set(NEW, p); return; }
  // In front of what is there; but what is on its way is found by how the box begins.
  Object.assign(now, { text: now.sending === null ? joined(d.text, now.text) : joined(now.text, d.text), files: [...d.files, ...now.files], trouble: d.trouble });
}
/** CodeMie has the message: it and the answer to come join the thread. */
function accepted({ was, at, d, p, before, assistant, text, files, again, chat, stream }) {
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
  if (!was) moveTo(one, { at, d, p, assistant });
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
    if (again && user) askedAnew(one, again, index, user);
    if (own) one.turns = one.turns.filter(t => t !== again);
    if (isNew) one.turns.push({ index, user, answers: [] }); else if (user) Object.assign(there, { user });
    mend(one);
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
/** The new chat has its id: the draft and the choices its message was sent with go there, and so does
 *  the user, if they are still where they wrote it. */
function moveTo(one, { at, d, p, assistant }) {
  const s = S.chat;
  if (s.drafts.get(NEW) === d) s.drafts.delete(NEW);
  if (s.picks.get(NEW) === p) s.picks.delete(NEW);
  // It may be open already, from the list.
  const box = s.drafts.get(one.id);
  if (box) Object.assign(box, { text: joined(d.text, box.text), files: [...d.files, ...box.files] }); else s.drafts.set(one.id, d);
  if (!s.picks.has(one.id) || isUntouched(s.picks.get(one.id))) s.picks.set(one.id, p);
  // `ask` was for the messages before the chat could keep a setting of its own.
  if (p.ask) setPolicy(one, p, assistant.id, 'ask').catch(() => {});
  if (s.at !== at) return;
  s.at = { key: one.id, id: one.id, assistant: null };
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
  if (!last?.user || isGoing(one) || d.sending !== null) return false;
  const before = d.edit?.before ?? { text: d.text, files: d.files, to: d.to };
  // As a text field has it, so that a change can be told.
  const text = String(last.user.text ?? '').replace(/\r\n?/g, '\n');
  const files = (last.user.files ?? []).map(f => ({ ...f, key: f.file, state: 'ready' }));
  // Who answered it answers it again.
  const id = last.answers.at(-1)?.assistant;
  const to = id && id !== main()?.id ? { id, name: nameOf(id) } : null;
  Object.assign(d, { edit: { turn: last.index, before, text, files }, trouble: null, held: false, to, text, files });
  if (to) learn(to.id);
  return true;
}
/** What was in the box before comes back. */
export function endEdit() {
  const d = draftOf();
  if (d.edit) Object.assign(d, d.edit.before, { edit: null, trouble: null, held: false });
}
