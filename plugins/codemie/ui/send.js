// Sending: what keeps a message from going, what goes with it, and what becomes of the message box
// when CodeMie has taken it or hasn't. The chats themselves are in talk.js.
import { busy, call, go, once, redraw, S, showing, told } from './kit.js';
import { toEnd } from './live.js';
import { noteChat, watch } from './rail.js';
import { attach, blankAnswer, blankOne, draftOf, isGoing, isShown, keep, lastAnswer, main, nameOf, pageOpen, picksOf, readOne } from './talk.js';

/** What keeps a message from being sent now, as a word; '' when it can go. */
export function whyNot(key = S.chat.at.key) {
  const d = draftOf(key);
  const { one } = S.chat;
  if (S.account.state !== 'in') return 'account';
  if (busy(`send:${key}`)) return 'sending';
  if (isGoing(one)) return lastAnswer(one)?.state === 'waiting' ? 'waiting' : 'answering';
  if (one && one.state !== 'ready') return 'loading';
  if (!(d.to ?? main())) return 'assistant';
  if (d.files.some(f => f.state === 'up')) return 'files';
  if (d.files.some(f => f.state === 'bad')) return 'bad';
  if (!d.text.trim()) return d.files.length ? 'words' : 'empty';
  return '';
}
/** Sends what is in the message box. It stays there until CodeMie has taken it. */
export async function sendDraft() {
  const { key } = S.chat.at;
  const d = draftOf(key);
  const why = whyNot(key);
  if (why) {
    d.held = why !== 'empty';
    redraw();
    return;
  }
  const { text } = d;
  const files = [...d.files];
  Object.assign(d, { trouble: null, held: false });
  await deliver({
    key, assistant: d.to ?? main(), text: text.trim(), files, turn: d.edit?.turn ?? null,
    taken() {
      // What was typed or added while it was on its way is the next message.
      if (d.text === text) d.text = ''; else if (d.text.startsWith(text)) d.text = d.text.slice(text.length).trimStart();
      d.files = d.files.filter(f => !files.includes(f));
      d.to = null;
      if (d.edit) {
        const { before } = d.edit;
        d.edit = null;
        if (!d.text && !d.files.length) Object.assign(d, before);
      }
    },
    refused: fault => { d.trouble = fault; },
  });
}
/** Sends `text` without the message box: a starter. Not taken, it goes into the box. */
export function say(text) {
  const { key } = S.chat.at;
  const assistant = main();
  const d = draftOf(key);
  const intoBox = () => { if (!d.text.includes(text)) d.text = d.text.trim() ? `${d.text.trimEnd()}\n\n${text}` : text; };
  if (!assistant || isGoing(S.chat.one) || S.account.state !== 'in' || busy(`send:${key}`)) { intoBox(); redraw(); return undefined; }
  d.trouble = null;
  return deliver({ key, assistant, text, files: [], turn: null, taken() {}, refused(fault) { intoBox(); d.trouble = fault; } });
}
/** Asks the last turn again, as it is: the answer becomes another variant of it. */
export function answerAgain(one) {
  const last = one.turns.at(-1);
  if (!last || isGoing(one)) return undefined;
  const id = last.answers.at(-1)?.assistant ?? main()?.id;
  if (!id) return undefined;
  return deliver({ key: one.id, assistant: { id, name: nameOf(id) }, text: null, files: null, turn: last.index, taken() {}, refused: told });
}

function deliver({ key, assistant, text, files, turn: again, taken, refused }) {
  const s = S.chat;
  const { at } = s;
  const { one } = s;
  return once(`send:${key}`, async () => {
    const p = picksOf(key);
    const args = {
      ...(one ? { chat: one.id } : {}), assistant: assistant.id, ...(text === null ? {} : { text, files: files.map(f => f.file) }), ...(again === null ? {} : { turn: again }),
      ...(p.model ? { model: p.model } : {}), ...(p.skills.length ? { skills: p.skills.map(x => x.id) } : {}), ...(p.sources.length ? { sources: p.sources.map(x => x.id) } : {}),
      ...Object.fromEntries(['web', 'code', 'images'].filter(k => p[k] !== null).map(k => [k, p[k]])), ...(p.ask ? { ask: true } : {}),
    };
    let got;
    try {
      got = await call('chat.send', args);
    } catch (fault) {
      if (S.chat !== s) return;
      // The dialog was answered with No, or the page says already that the sign-in ended.
      if (!['cancelled', 'signed_out', 'expired'].includes(fault.code)) refused(fault);
      redraw();
      // An answer may be under way that began somewhere else.
      if (one && fault.code === 'busy') readOne(one);
      return;
    }
    // Another account signed in meanwhile: this chat isn't its own.
    if (S.chat !== s) return;
    taken();
    accepted({ one, at, key, assistant, text, files, again, ...got });
  });
}
/** CodeMie has the message: it and the answer to come join the thread. */
function accepted({ one: was, at, key, assistant, text, files, again, chat, stream }) {
  const s = S.chat;
  const one = was ?? blankOne(chat, { state: 'ready', project: s.who.get(assistant.id)?.item?.project ?? null, assistants: [startOf(assistant)], isNew: true });
  const user = text === null ? null : { text, files: files.map(({ file, name, type, picture }) => ({ file, name, type, picture })), date: new Date().toISOString() };
  const last = again === null ? null : one.turns.find(t => t.index === again);
  if (last) Object.assign(last, user ? { user } : {}); else one.turns.push({ index: (one.turns.at(-1)?.index ?? -1) + 1, user, answers: [] });
  (last ?? one.turns.at(-1)).answers.push(blankAnswer(assistant.id));
  one.reads.drop();
  Object.assign(one, { stream, live: null, busy: false, losses: 0, trouble: null });
  s.variants.delete(`${one.id}:${(last ?? one.turns.at(-1)).index}`);
  s.running.set(one.id, { stream, state: 'running' });
  keep(one);
  if (!was) moveTo(one, at, key);
  noteChat(one, { now: true });
  if (isShown(one)) { toEnd(); attach(one); } else watch();
  redraw();
}
const startOf = ({ id, name }) => {
  const full = S.chat.who.get(id)?.item;
  return { id, name: name || full?.name || null, hidesSteps: !!full?.hidesSteps, starters: full?.starters ?? [], policy: full?.policy ?? null, policyLocked: !!full?.policyLocked };
};
/** The new chat has its id: what belongs to it moves there, and so does the page if the user is
 *  still where the message was written. */
function moveTo(one, at, key) {
  const s = S.chat;
  s.picks.set(one.id, s.picks.get(key));
  s.picks.delete(key);
  // `ask` was for the messages before the chat could keep a setting of its own.
  const { ask } = picksOf(one.id);
  if (ask) call('chat.policy', { chat: one.id, assistant: one.assistants[0].id, policy: 'ask' }).then(({ policy }) => { one.assistants[0].policy = policy; picksOf(one.id).ask = false; redraw(); }, () => {});
  if (s.at !== at) return;
  s.drafts.set(one.id, draftOf(key));
  s.drafts.delete(key);
  if (!pageOpen()) return;
  s.at = { key: one.id, id: one.id, assistant: null };
  s.one = one;
  showing(one.id);
  go(`chat/${one.id}`, { replace: true });
}

// ---------------------------------------------------------------- changing the last message
/** Takes the last question back into the message box, to change it and send it again. */
export function editLast(one) {
  const last = one?.turns.at(-1);
  if (!last || isGoing(one)) return;
  const d = draftOf(one.id);
  const { text, files, to } = d.edit?.before ?? d;
  Object.assign(d, {
    edit: { turn: last.index, before: { text, files, to } }, trouble: null, held: false, to: null,
    text: last.user.text, files: last.user.files.map(f => ({ ...f, key: f.file, state: 'ready' })),
  });
}
/** What was in the box before comes back. */
export function endEdit() {
  const d = draftOf();
  if (d.edit) Object.assign(d, d.edit.before, { edit: null, trouble: null, held: false });
}
