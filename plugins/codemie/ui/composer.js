// The message box: what is typed, the files and choices that go with it, and the keys. What is
// typed stays until CodeMie has taken it, whatever happens on the way.
import { btn, busy, esc, face, ibtn, icon, link, listenTo, on, onFiles, paint, redraw, S, toast } from './kit.js';
import { chipHtml, drop, noFiles, paste, picking, put } from './attach.js';
import { stay } from './live.js';
import { boxIs, modelName, openPicker, projectOf } from './pickers.js';
import { editLast, endEdit, say, sendDraft, whyNot } from './send.js';
import { draftOf, isGoing, lastAnswer, main, nameOf, NEW, picksOf } from './talk.js';

const box = () => document.querySelector('.cmx .composer textarea');
const TALLEST = 220;
/** As high as its text, up to a height; a redraw takes the height away, so it is set again. */
function fitBox() {
  const el = box();
  if (!el) return;
  el.style.height = 'auto';
  el.style.height = `${Math.min(TALLEST, el.scrollHeight)}px`;
}
/** Puts a text into the box, with the caret at `at` or at its end. */
function setBox(text, at) {
  draftOf().text = text;
  showDraft(at);
}
/** The box shows the draft of the chat on screen. A redraw leaves the field that has the focus as
 *  it is, so after each one, and after every change that wasn't typed, this puts it right. */
export function showDraft(at) {
  const el = box();
  if (!el) return;
  const d = draftOf();
  // As the field itself has it: a line ends with \n there.
  d.text = d.text.replace(/\r\n?/g, '\n');
  if (el.value !== d.text) {
    el.value = d.text;
    el.setSelectionRange(at ?? d.text.length, at ?? d.text.length);
  }
  fitBox();
}
export const focusBox = () => box()?.focus({ preventScroll: true });

// ---------------------------------------------------------------- drawing
const choice = (label, kind, { ic, n = 0, on: isOn = n > 0, act = 'open-picker', title = label, disabled = false } = {}) =>
  `<button type="button" class="choice${isOn ? ' on' : ''}" data-act="${act}"${kind ? ` data-kind="${kind}"` : ''} aria-haspopup="${kind ? 'dialog' : 'menu'}" title="${esc(title)}" aria-label="${esc(title === label ? label : `${title}: ${label}`)}${n ? `, ${n} chosen` : ''}"${disabled ? ' aria-disabled="true"' : ''}>${ic ? icon(ic) : ''}<span class="cut">${esc(label)}</span>${n ? `<span class="n">${n}</span>` : ''}${ic ? '' : icon('chevron-down')}</button>`;
function goButton() {
  const { one } = S.chat;
  if (isGoing(one)) { const stopping = busy(`stop:${one.id}`); return ibtn('stop', stopping ? 'Stopping…' : 'Stop the answer', 'stop', { cls: 'go stop', disabled: stopping }); }
  const why = whyNot();
  return why === 'sending' ? '<span class="go"><span class="spin"></span></span>' : ibtn('send', 'Send', 'send', { cls: 'go', disabled: !!why });
}
/** Why the message can't go now, for a Return that did nothing, and for what is worth knowing. */
function hint() {
  const d = draftOf();
  const why = whyNot();
  if (why === 'sending') return ['Sending…'];
  if (d.trouble) return [`<b>Not sent. ${esc(d.trouble.title)}.</b> Your message is still here.`, true];
  if (why === 'account') return [S.account.state === 'expired' ? 'Sign in to send. What you typed is kept.' : ''];
  const held = d.held && {
    answering: `${esc(nameOf(lastAnswer(S.chat.one)?.assistant) || 'The assistant')} is still answering. Your message stays here: send it when the answer is done, or stop the answer.`,
    waiting: 'A tool waits for your OK. Decide that first, or stop the answer; your message stays here.',
    assistant: `Choose an assistant first. ${link('Find one', 'mention')}`,
    files: 'Your files are still on their way. Send it when they are here.', bad: 'Take out the file that couldn’t be added, then send.',
    words: 'Write a few words to go with the files.', loading: 'The chat is still loading. Send it in a moment.',
  }[why];
  return held ? [held, true] : ['Return sends, Shift+Return starts a new line.'];
}
const hintHtml = () => { const [words, now] = hint(); return `<p class="hint${now ? ' now' : ''}"${now ? ' role="status"' : ''}>${words}</p>`; };
export function composerHtml() {
  const d = draftOf();
  const p = picksOf();
  const who = d.to ?? main();
  const none = noFiles(who);
  const reading = S.draft?.reading && S.chat.at.key === NEW;
  const chips = d.files.map(chipHtml).join('') + (reading ? `<span class="file up"><span class="spin"></span><span class="cut">Meeting notes<small>Reading…</small></span></span>` : '');
  const model = modelName();
  // The slots are always there: Connect draws by position, and the box must stay the same element.
  return `<div class="overs">${d.edit ? `<div class="over">${icon('edit')}<span class="grow">You are changing your last message. Sent again, it gets another answer.</span>${btn('Cancel', 'end-edit', { cls: 'sm ghost' })}</div>` : ''}${d.to ? `<div class="over">${face(d.to.name, { size: 's', key: d.to.id })}<span class="grow"><b>${esc(d.to.name)}</b> answers this message.</span>${ibtn('close', 'Let the usual assistant answer', 'drop-to', { cls: 'sm' })}</div>` : ''}</div>
    <div class="composer"><div class="files">${chips}</div><textarea rows="1" data-input="draft" aria-label="${esc(who?.name ? `Message to ${who.name}` : 'Message')}" placeholder="${esc(who?.name ? `Message ${who.name}` : 'Write a message, or type @ to choose an assistant')}">${esc(d.text)}</textarea>
      <div class="composer-bar">${ibtn('paperclip', none || (picking() ? 'Choosing files…' : 'Attach files, or drop them here'), 'attach', { disabled: !!none || picking() })}
        ${choice('Tools', '', { ic: 'tools', act: 'tools-menu', on: ['web', 'code', 'images'].some(k => p[k]) })}${choice('Skills', 'skill', { ic: 'skill', n: p.skills.length })}${choice('Data', 'source', { ic: 'table', n: p.sources.length, disabled: !projectOf(), title: projectOf() ? 'Data' : 'Data sources belong to a project, and this chat has none' })}
        <span class="grow"></span>${choice(model || 'Model', 'model', { on: !!p.model, title: 'Model' })}<span class="go-slot">${goButton()}</span></div></div>
    <div class="hint-slot">${hintHtml()}</div>`;
}

// ---------------------------------------------------------------- typing
on('draft', (el, event) => {
  const d = draftOf();
  d.text = el.value;
  Object.assign(d, { held: false, trouble: null });
  fitBox();
  // A higher box leaves less of the thread.
  stay();
  // Only what depends on the text is drawn at each key.
  paint('.cmx .go-slot', goButton());
  paint('.cmx .hint-slot', hintHtml());
  if ((event?.inputType ?? 'insertText') !== 'insertText') return;
  const at = el.selectionStart - 1;
  if (el.value[at] === '@' && (at === 0 || /\s/.test(el.value[at - 1]))) openPicker('assistant', el, { box: { at } });
  else if (el.value === '/') openPicker('skill', el, { box: { at } });
});
on('mention', () => { const el = document.querySelector('.cmx .composer'); if (el) openPicker('assistant', box()); });
on('send', () => sendDraft());
on('end-edit', () => { endEdit(); focusBox(); redraw(); });
on('edit-question', () => edit());

function edit() {
  editLast(S.chat.one);
  focusBox();
  redraw();
}
function keys(event) {
  if (event.target.dataset?.input !== 'draft') return;
  // The Return that ends an input method's composition is not for sending; Safari says so by its code only.
  if (event.isComposing || event.keyCode === 229) return;
  if (event.key === 'Enter' && !event.shiftKey && !event.altKey) {
    event.preventDefault();
    if (!event.repeat) sendDraft();
  } else if (event.key === 'ArrowUp' && !event.target.value && !draftOf().edit && S.chat.one?.turns.length && !isGoing(S.chat.one)) {
    event.preventDefault();
    edit();
  } else if (event.key === 'Escape' && draftOf().edit) {
    event.preventDefault();
    endEdit();
    redraw();
  }
}

// ---------------------------------------------------------------- what other pages bring
/** Takes what `newChat()` left in `S.draft`: its words and skills at once, its files when they came. */
export async function takeDraft() {
  const given = S.draft;
  if (!given || S.chat.at.key !== NEW || S.account.state !== 'in') return;
  const d = draftOf(NEW);
  if (!given.begun) {
    given.begun = true;
    const p = picksOf(NEW);
    p.skills = [...p.skills, ...given.skills.filter(s => !p.skills.some(x => x.id === s.id))].slice(0, 10);
    // What was typed for a new chat before stays in front.
    if (given.text && !given.send) d.text = d.text.trim() ? `${d.text.trimEnd()}\n\n${given.text}` : given.text;
    redraw();
  }
  if (given.reading) return;
  S.draft = null;
  if (given.trouble) toast(given.trouble);
  if (given.files.length) put(d, given.files);
  if (given.send && given.text) say(given.text);
  redraw();
}

/** Listens for the message box's keys, pasted pictures and dropped files; once, at the start. */
export function startComposer() {
  boxIs(setBox);
  listenTo('keydown', keys);
  listenTo('paste', event => { if (event.target.dataset?.input === 'draft' && !noFiles(main())) paste(event); });
  onFiles(files => {
    const none = noFiles(draftOf().to ?? main());
    if (S.account.state !== 'in') return undefined;
    if (none) { toast(`${none}.`); return undefined; }
    return drop(files);
  });
}
