// The message box: what is typed, the files and choices that go with it, and the keys. What is
// typed stays until CodeMie has taken it, whatever happens on the way.
import { btn, busy, esc, face, ibtn, icon, link, listenTo, on, onFiles, paint, redraw, S, toast } from './kit.js';
import { chipHtml, drop, hasPictures, paste, picking, put } from './attach.js';
import { box, fitBox, focusBox } from './box.js';
import { answerer, draftOf, isGoing, isOutside, joined, lastAnswer, nameOf, NEW, noFiles, picksOf, takesWords } from './chat-state.js';
import { stay } from './live.js';
import { modelName, openPicker, projectOf, sightless } from './pickers.js';
import { editLast, endEdit, say, sendDraft, whyNot } from './send.js';
import { pageOpen } from './talk.js';

// ---------------------------------------------------------------- drawing
const choice = (label, kind, { ic, n = 0, on: isOn = n > 0, act = 'open-picker', title = label, disabled = false } = {}) =>
  `<button type="button" class="choice${isOn ? ' on' : ''}" data-act="${act}"${kind ? ` data-kind="${kind}"` : ''} aria-haspopup="${kind ? 'dialog' : 'menu'}" title="${esc(title)}" aria-label="${esc(title === label ? label : `${title}: ${label}`)}${n ? `, ${n} chosen` : ''}"${disabled ? ' aria-disabled="true"' : ''}>${ic ? icon(ic) : ''}<span class="cut">${esc(label)}</span>${n ? `<span class="n">${n}</span>` : ''}${ic ? '' : icon('chevron-down')}</button>`;
/** Send, the message on its way, or Stop: always this one button, so that the keyboard stays on it. */
function goButton() {
  const { one } = S.chat;
  const why = whyNot();
  const go = (label, act, cls, inner, isOff) => `<button type="button" class="icon-btn go${cls}" data-act="${act}" title="${label}" aria-label="${label}"${isOff ? ' aria-disabled="true"' : ''}>${inner}</button>`;
  if (why === 'sending') return go('Sending…', 'send', '', '<span class="spin"></span>', true);
  if (!isGoing(one)) return go('Send', 'send', '', icon('send'), !!why);
  const stopping = busy(`stop:${one.id}`);
  return go(stopping ? 'Stopping…' : 'Stop the answer', 'stop', ' stop', icon('stop'), stopping);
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
    nofiles: `${esc(noFiles(answerer()))}. Take them out, or let another assistant answer.`,
    words: 'Write a few words to go with the files.', loading: 'The chat is still loading. Send it in a moment.',
    gone: 'This chat is gone. Copy your message into a new one.', closed: 'This chat couldn’t be opened. Try again above; your message stays here.',
  }[why];
  if (held) return [held, true];
  const blind = sightless();
  return blind ? [`${esc(blind)} can’t read pictures. Choose another model, or send it without them.`, true] : ['Return sends, Shift+Return starts a new line.'];
}
const hintHtml = () => { const [words, now] = hint(); return `<p class="hint${now ? ' now' : ''}"${now ? ' role="status"' : ''}>${words}</p>`; };
export function composerHtml() {
  const d = draftOf();
  const p = picksOf();
  const who = answerer();
  const words = takesWords(who);
  // A button that isn't there leaves its place: Connect draws by position.
  const slot = html => `<span class="slot">${html}</span>`;
  const reading = S.draft?.reading && S.chat.at.key === NEW;
  const chips = d.files.map(chipHtml).join('') + (reading ? `<span class="file up"><span class="spin"></span><span class="cut">Meeting notes<small>Reading…</small></span></span>` : '');
  const model = modelName();
  // The slots are always there: Connect draws by position, and the box must stay the same element.
  return `<div class="overs">${d.edit ? `<div class="over">${icon('edit')}<span class="grow">You are changing your last message. Sent again, it gets another answer.</span>${btn('Cancel', 'end-edit', { cls: 'sm ghost' })}</div>` : ''}${d.to ? `<div class="over">${face(d.to.name, { size: 's', key: d.to.id })}<span class="grow"><b>${esc(d.to.name)}</b> answers this message.${isOutside(d.to) ? ' It runs outside CodeMie, so its tools don’t ask you first.' : ''}</span>${ibtn('close', 'Let the usual assistant answer', 'drop-to', { cls: 'sm' })}</div>` : ''}</div>
    <div class="composer"><div class="files">${chips}</div><textarea rows="1" data-input="draft" aria-label="${esc(who?.name ? `Message to ${who.name}` : 'Message')}" placeholder="${esc(who?.name ? `Message ${who.name}` : 'Write a message, or type @ to choose an assistant')}">${esc(d.text)}</textarea>
      <div class="composer-bar">${slot(noFiles(who) ? '' : ibtn('paperclip', picking() ? 'Choosing files…' : 'Attach files, or drop them here', 'attach', { disabled: picking() }))}
        ${slot(words ? '' : choice('Tools', '', { ic: 'tools', act: 'tools-menu', on: ['web', 'code', 'images'].some(k => p[k] !== null) }))}${slot(words ? '' : choice('Skills', 'skill', { ic: 'skill', n: p.skills.length }))}${choice('Data', 'source', { ic: 'table', n: p.sources.length, disabled: !projectOf(), title: projectOf() ? 'Data' : 'Data sources belong to a project, and this chat has none' })}
        <span class="grow"></span>${slot(words ? '' : choice(model || 'Model', 'model', { on: !!p.model, title: 'Model' }))}<span class="go-slot">${goButton()}</span></div></div>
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
on('send', () => { const sent = sendDraft(); focusBox(); return sent; });
on('end-edit', () => { endEdit(); focusBox(); redraw(); });
on('edit-question', () => edit());

function edit() {
  if (!editLast(S.chat.one)) return;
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
    if (given.text && !given.send) d.text = joined(d.text, given.text);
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
  listenTo('keydown', keys);
  // Whoever answers takes no files: said, and nothing is uploaded.
  const taken = () => { const none = noFiles(answerer()); if (none) toast(`${none}.`); return !none; };
  listenTo('paste', event => {
    if (event.target.dataset?.input !== 'draft' || !hasPictures(event)) return;
    event.preventDefault();
    if (taken()) paste(event);
  });
  onFiles(files => {
    // Connect gives a drop to the plugin, whichever of its pages is open.
    if (S.account.state !== 'in') { toast('Sign in to CodeMie first, then drop the files into a chat.'); return undefined; }
    if (!pageOpen()) { toast('Open a chat first, then drop the files there.'); return undefined; }
    return taken() ? drop(files) : undefined;
  });
}
