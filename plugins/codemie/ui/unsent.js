// What isn't sent yet: the text and files in each message box, and what they go with. Both are one
// unit. A chat has one under its id. A new chat belongs to its assistant and has one under
// `new:<assistant>`, so that nothing typed or chosen for one assistant is sent to another. A unit
// moves only as a whole, and only by what is in this file.
import { call, redraw, S, toast } from './kit.js';
import { isGone, learn, main, modelsKey, nameOf, NEW, projectWith, takesWords } from './chat-state.js';
import { boxOf, isCopy, mayLeave } from './doubt.js';
import { isSame } from './ends.js';

export const MOST_SKILLS = 10;
export const MOST_SOURCES = 20;
const SWITCHES = { web: 'Web search', code: 'Run code', images: 'Make images' };
const NOTHING = { model: null, skills: [], sources: [], web: null, code: null, images: null, ask: false, level: null };
/** `draft` is what is in the box: `to` is another assistant for this one message; `edit` the turn that
 *  is asked anew and its question, with the draft it stands in front of; `sending` the message that is on its way
 *  (onway.js), null when none is: what is in the box then is the next one; `doubt` a message that came back
 *  though CodeMie may have it (doubt.js). `picks` is what each message goes with; null means that the user chose nothing. `ask` is for a
 *  new chat only: Connect makes it as one that asks before every tool, and from then on the chat has it
 *  (`one.asks`). `check`: whether the assistant takes these choices is being found out (`running`), or
 *  couldn't be (`failed`).
 *  `into`: this unit has become part of that one. A message holds on to its unit, not to a key. */
const blank = assistant => ({
  assistant, draft: { text: '', files: [], to: null, edit: null, trouble: null, held: false, sending: null, doubt: null }, picks: { ...NOTHING }, check: null, into: null,
});
const keyOf = assistant => `${NEW}:${assistant ?? ''}`;
const isSending = unit => !!unit?.draft.sending;
const isUntouched = p => Object.keys(NOTHING).every(k => (Array.isArray(p[k]) ? !p[k].length : p[k] === NOTHING[k]));
function isBlank(unit) {
  const { draft: d, picks } = unit;
  return !d.text.trim() && !d.files.length && !awaitsFiles(unit) && !d.sending && isUntouched(picks);
}
/** Two texts of a message box in one. */
export const joined = (...texts) => texts.map(t => t.trim()).filter(Boolean).join('\n\n');
/** The unit that has this one's content now. */
export function nowOf(unit) { let u = unit; while (u.into) u = u.into; return u; }
/** What the files go into that are being chosen (attach.js), `{unit, isChange, isOff, doubt}`: the question that was
 *  being changed at the click, or the next message, also while that stands behind a changed question. Null when the
 *  change was given up. */
export function fillsNow({ unit, isChange, isOff }) {
  const { draft: d } = nowOf(unit);
  return isOff ? null : isChange ? d : d.edit?.before ?? d;
}
/** Files are being chosen and uploaded for what is in this unit's box, or the window for that is still open. */
export const isAdding = unit => !!S.chat.adding && fillsNow(S.chat.adding) === unit.draft;

// ---------------------------------------------------------------- the one on screen
/** The key of the place on screen; a new chat's names its assistant, once that is known. */
export const hereKey = () => S.chat.at.id ?? keyOf(main()?.id);
/** The unit of a chat, or of the place on screen. */
export function unitOf(chat = S.chat.at.id) {
  const { units, at } = S.chat;
  if (!chat) return newUnit(main()?.id ?? null, at);
  if (!units.has(chat)) units.set(chat, blank(null));
  return units.get(chat);
}
function newUnit(id, at) {
  const { units } = S.chat;
  // Typed before it was known who answers, or for one that turned out to be gone: the user sees it
  // in this box, so it goes to who answers here now.
  const { who } = at;
  const isLost = !!who && who !== id && isGone(who);
  const isKnown = main() !== undefined;
  at.who = id;
  if (isLost) at.gone = who;
  for (const was of [...(id || (at.gone && isKnown) ? [null] : []), ...(isLost ? [who] : [])]) {
    const unit = units.get(keyOf(was));
    if (!unit || isSending(unit)) continue;
    bring(unit, id, at.gone && isKnown && !isBlank(unit) ? [`${nameOf(at.gone) || 'Your usual assistant'} is gone. What you typed and chose ${id ? `goes to ${nameFor(id)} now` : 'is kept: choose another assistant for it'}.`] : []);
  }
  if (isKnown) at.gone = null;
  if (!units.has(keyOf(id))) units.set(keyOf(id), blank(id));
  return units.get(keyOf(id));
}
export const draftOf = chat => unitOf(chat).draft;
export const picksOf = chat => unitOf(chat).picks;
/** The chat on screen asks before every tool, whoever answers, as far as an assistant allows that. */
export const asksAll = () => (S.chat.one ? S.chat.one.asks : picksOf().ask);
/** Who answers the message in the box. */
export const answerer = () => draftOf().to ?? main();
/** Something else is chosen for the message in the box: why it wasn't sent before may not hold any more. */
export function tryAnew() { const d = draftOf(); if (!d.trouble?.isOpen) d.trouble = null; }
/** The new chat this unit belongs to is the one on screen (or was, when the page was left). */
export const isHere = unit => !S.chat.at.id && unitOf() === nowOf(unit);

// ---------------------------------------------------------------- moving
const nameFor = id => nameOf(id) || (main()?.id === id && main().name) || 'This assistant';
/** A page of a plugin is on screen, and not one of Connect's own. */
const onScreen = () => ['activity', 'card'].includes(document.body.getAttribute('data-view'));
/** Says what became of a message. Connect shows no notice of a plugin that isn't on screen, so then the
 *  words wait for the chat page (`tellRest`). */
export function tell(words) { if (onScreen()) toast(words); else S.chat.untold.push(words); }
export const tellRest = () => { for (const words of S.chat.untold.splice(0)) toast(words); };
const tellAll = words => { if (words.length) tell(words.join(' ')); };
const modelNamed = id => [...S.chat.lists].filter(([key]) => key.startsWith('models:')).flatMap(([, list]) => list.items ?? []).find(m => m.id === id)?.name ?? id;
const more = (list, others) => [...list, ...others.filter(x => !list.some(y => y.id === x.id))];
/** Two boxes become one, `a` in front: a copy in either that CodeMie may have (doubt.js) can still leave it. Of two
 *  copies one was looked for, and not found (`comeBack`). */
function doubtOfBoth(a, b) {
  const { doubt } = [b, a].find(mayLeave) ?? [b, a].find(isCopy) ?? {};
  if (!doubt) return null;
  const [first, then] = doubt === b.doubt ? [a, doubt.was] : [doubt.was, b];
  return Object.assign(doubt, { isJoined: true, was: { text: joined(first.text, then.text), files: [...first.files, ...then.files], to: b.to ?? a.to, edit: b.edit } });
}
/** Two units in one, `newer`: the older words come first, “ask” stays if either has it, and of two
 *  choices the newer one. Gives the names of what had to go. */
function join(older, newer) {
  const [a, b, p, q] = [older.draft, newer.draft, older.picks, newer.picks];
  const left = [];
  for (const k of ['model', ...Object.keys(SWITCHES)]) {
    if (q[k] === null) q[k] = p[k];
    else if (p[k] !== null && p[k] !== q[k]) left.push(k === 'model' ? modelNamed(p[k]) : `${SWITCHES[k]} ${p[k] ? 'on' : 'off'}`);
  }
  const skills = more(q.skills, p.skills);
  const sources = more(q.sources, p.sources);
  left.push(...[...skills.slice(MOST_SKILLS), ...sources.slice(MOST_SOURCES)].map(x => x.name));
  Object.assign(q, { skills: skills.slice(0, MOST_SKILLS), sources: sources.slice(0, MOST_SOURCES), ask: q.ask || p.ask, level: q.level ?? p.level });
  const doubt = doubtOfBoth(a, b);
  Object.assign(b, { doubt, text: joined(a.text, b.text), files: [...a.files, ...b.files], trouble: b.trouble ?? a.trouble, to: b.to ?? a.to, held: false });
  if (doubt) doubt.put = boxOf(b);
  older.into = newer;
  return left;
}
/** Puts a unit into its assistant's place, together with what is unsent there; `isOlder`: this unit
 *  is the older one. Gives the words for what had to go. */
function settle(unit, isOlder) {
  const { units } = S.chat;
  const key = keyOf(unit.assistant);
  const there = units.get(key);
  if (!there || there === unit || isBlank(there)) {
    if (there && there !== unit) there.into = unit;
    units.set(key, unit);
    return [];
  }
  const [older, newer] = isOlder ? [unit, there] : [there, unit];
  const left = join(older, newer);
  units.set(key, newer);
  return left.length ? [`Two unsent messages to ${nameFor(unit.assistant)} are one now. Left out: ${left.join(', ')}.`] : [];
}
/** The unit goes to another assistant, as the user sees it in the box: the text, the files and “ask”
 *  go along, any other choice as far as that assistant takes it. `words` are said with what had to go. */
function bring(unit, assistant, words = []) {
  const { units, aside } = S.chat;
  units.delete(keyOf(unit.assistant));
  // A message that is on its way from there isn't touched.
  const there = units.get(keyOf(assistant));
  if (isSending(there)) { units.delete(keyOf(assistant)); aside.push(there); }
  unit.assistant = assistant;
  // For another assistant it is another message.
  unit.draft.doubt = null;
  const left = settle(unit, false);
  fit(nowOf(unit), [...words, ...left]);
}
/** Another assistant is chosen in the box of a new chat. */
export function takeAlong(assistant, name) {
  const unit = unitOf();
  // The place is that one's at once: what is typed until the page has the new address goes there too.
  S.chat.at = { id: null, assistant, name };
  if (unit.assistant !== assistant) bring(unit, assistant);
}
/** A new chat is asked for: messages that are on their way leave their place to it. */
export function letGo() {
  const { units, aside } = S.chat;
  const going = [...units].filter(([key, unit]) => key.startsWith(`${NEW}:`) && isSending(unit));
  for (const [key, unit] of going) { units.delete(key); aside.push(unit); }
  comeAllBack();
}
/** A starter begins a chat of its own with this assistant: what is unsent there waits beside it
 *  (`comeBack`). It goes before anybody sees what it asks, so it asks no less than the user wanted for
 *  this assistant; every other choice stays with its message. */
export function stepAside(assistant) {
  const { units, aside } = S.chat;
  const unit = units.get(keyOf(assistant));
  if (unit && !isBlank(unit)) { units.delete(keyOf(assistant)); aside.push(unit); }
  if (aside.some(u => u.assistant === assistant && u.picks.ask)) picksOf().ask = true;
}
/** The same on the page of the new chat itself, for a message that CodeMie may have: it was to begin another chat.
 *  What is chosen there goes with both. Gives the unit that has the place now. */
export function leaveBeside(unit) {
  const { units, aside } = S.chat;
  units.delete(keyOf(unit.assistant));
  aside.push(unit);
  const { picks } = unitOf();
  Object.assign(picks, unit.picks, { skills: [...unit.picks.skills], sources: [...unit.picks.sources] });
  return unitOf();
}
/** What waits beside an assistant's place goes back into it, unless a message is on its way from there:
 *  then it isn't clear yet whether that one stays. Of the messages that CodeMie may have only one goes into a
 *  box, and the others wait until they were looked for: each has to leave by itself. */
export function comeBack(assistant) {
  const s = S.chat;
  const there = s.units.get(keyOf(assistant));
  if (isSending(there)) return;
  let isTaken = !!there && mayLeave(there.draft);
  const back = s.aside.filter(u => {
    if (u.assistant !== assistant || isSending(u) || (isTaken && mayLeave(u.draft))) return false;
    isTaken ||= mayLeave(u.draft);
    return true;
  });
  s.aside = s.aside.filter(u => !back.includes(u));
  // The oldest last: it comes in front.
  tellAll(back.reverse().flatMap(u => settle(u, true)));
  // What was being found out for one of them is found out for all they have now.
  if (back.some(u => u.into && u.check)) fit(s.units.get(keyOf(assistant)));
}
export const comeAllBack = () => { for (const assistant of new Set(S.chat.aside.map(u => u.assistant))) comeBack(assistant); };
/** CodeMie made a chat of a first message: its unit is the chat's from now on, joined with what was
 *  typed there already if the chat was opened from the list. */
export function becomeChat(unit, chat) {
  const s = S.chat;
  const { assistant } = unit;
  if (s.units.get(keyOf(assistant)) === unit) s.units.delete(keyOf(assistant));
  s.aside = s.aside.filter(u => u !== unit);
  unit.assistant = null;
  const there = s.units.get(chat);
  const left = there && !isBlank(there) ? join(unit, there) : [];
  if (there && isBlank(there)) there.into = unit;
  s.units.set(chat, nowOf(unit));
  nowOf(unit).picks.ask = false;
  if (left.length) tell(`Left out in this chat: ${left.join(', ')}.`);
  comeBack(assistant);
}
/** A message wasn't taken, and its chat was deleted meanwhile: it is one of a new chat with who should have
 *  answered it, which asks before every tool if that chat did. */
export function startAnew(unit, assistant, asks) {
  const { draft: d, picks } = unit;
  if (d.edit) Object.assign(d, { text: joined(d.edit.before.text, d.text), files: [...d.edit.before.files, ...d.files], edit: null });
  // What CodeMie had of an older one is gone with the chat.
  if (d.doubt) Object.assign(d, { doubt: null, trouble: null });
  d.to = null;
  picks.ask = asks;
  unit.assistant = assistant;
  S.chat.aside.push(unit);
  comeBack(assistant);
  fit(nowOf(unit));
}

// ---------------------------------------------------------------- what the next assistant takes
/** The models of a project, by the list the menus use; null when they can't be read. */
async function modelsFor(project) {
  const { lists } = S.chat;
  const key = modelsKey(project);
  if (!lists.get(key)?.items) {
    const items = await call('models.list', project ? { project } : {}).catch(() => null);
    if (!items) return null;
    lists.set(key, { items });
  }
  return lists.get(key).items;
}
/** Takes out what the unit's assistant doesn't take, and says so; `words` are said with it. Until that
 *  is known, `check` keeps the message from going. */
export async function fit(unit, words = []) {
  const s = S.chat;
  const { assistant: id, picks: p } = unit;
  const isOff = () => S.chat !== s || unit.assistant !== id || unit.into;
  unit.check = null;
  if (!id || isUntouched({ ...p, level: null })) { tellAll(words); return; }
  unit.check = 'running';
  if (!s.who.get(id)?.item) await learn(id);
  const full = s.who.get(id)?.item;
  const own = p.model && full && !takesWords({ id }) ? await modelsFor(projectWith(full)) : [];
  if (isOff()) { if (S.chat === s) tellAll(words); return; }
  // Who is gone takes nothing, and the page says that already.
  unit.check = s.who.has(id) && own ? null : 'failed';
  const left = [];
  if (full) {
    const only = takesWords({ id });
    if (p.model && own && !own.some(m => m.id === p.model)) { left.push(modelNamed(p.model)); p.model = null; }
    if (only) {
      left.push(...p.skills.map(x => x.name), ...Object.keys(SWITCHES).filter(k => p[k] !== null).map(k => SWITCHES[k]));
      Object.assign(p, { skills: [], web: null, code: null, images: null });
    }
    // Data sources belong to a project.
    const strange = p.sources.filter(x => x.project && x.project !== projectWith(full));
    left.push(...strange.map(x => x.name));
    p.sources = p.sources.filter(x => !strange.includes(x));
  }
  tellAll([...words, ...(left.length ? [`${nameFor(id)} doesn’t take these, so they were left out: ${left.join(', ')}.`] : [])]);
  redraw();
}

// ---------------------------------------------------------------- a meeting's notes, and what waits
/** A meeting's notes are being read for this unit (draft.js). */
export const awaitsNotes = unit => S.chat.coming.some(c => nowOf(c.unit) === unit);
/** Files are on their way to this unit: sent without them, they would come into the next message. */
export const awaitsFiles = unit => awaitsNotes(unit) || isAdding(unit);
export const hasContent = unit => !!unit.draft.text.trim() || unit.draft.files.length > 0 || awaitsFiles(unit);
const all = () => [...S.chat.units.values(), ...S.chat.aside];
/** Something of the user's is only here. */
export const hasUnsent = () => all().some(unit => isSending(unit) || hasContent(unit));
/** The new chats whose first message came back though CodeMie may have it. */
export const inDoubt = () => all().filter(unit => unit.assistant && unit.draft.doubt && !unit.into);
/** The messages that wait in new chats other than the one on screen, as `{assistant, words}`. */
export function unsent() {
  const s = S.chat;
  const here = s.at.id ? null : unitOf();
  const fresh = [...s.units].filter(([key]) => key.startsWith(`${NEW}:`)).map(([, unit]) => unit);
  const wordsOf = ({ text, files }) => text.trim().split('\n')[0].slice(0, 80) || files.map(f => f.name).join(', ');
  return [...fresh, ...s.aside].filter(u => u !== here && !isSending(u) && hasContent(u))
    .map(u => ({ assistant: u.assistant, words: wordsOf(u.draft) || (awaitsNotes(u) ? 'Meeting notes' : 'Files') }));
}

/** The message that was being changed is gone, or isn't the last one any more: under its number there may
 *  be a question that was asked elsewhere. What stood in the box before comes back, and words or files of
 *  the change stay with it. */
export function dropEdit(one) {
  const d = S.chat.units.get(one.id)?.draft;
  const last = one.turns.at(-1);
  if (!d?.edit || (last && (last.was ?? last.index) === d.edit.turn && isSame(last.user, d.edit.user))) return;
  const { before, text, files } = d.edit;
  Object.assign(d, {
    edit: null, held: false, to: before.to, text: d.text === text ? before.text : joined(before.text, d.text),
    files: [...before.files, ...d.files.filter(f => !files.includes(f))],
  });
}
