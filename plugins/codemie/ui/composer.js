// The message box: what is typed, the files and choices that go with it, and the keys. What was sent
// comes back into it when CodeMie doesn't take it.
import { btn, busy, esc, exact, face, ibtn, icon, link, listenTo, on, onFiles, paint, redraw, S, safe, toast, whyOf } from './kit.js';
import { chipHtml, drop, hasPictures, MOST_FILES, paste, picking, put } from './attach.js';
import { box, fitBox, focusBox, showDraft } from './box.js';
import { gap, isGoing, isOutside, lastAnswer, main, nameOf, noFiles, pageOpen, takesWords } from './chat-state.js';
import { stay } from './live.js';
import { seen } from './onway.js';
import { modelName, mustAsk, openPicker, projectOf, sightless, unasked, unkept } from './pickers.js';
import { editLast, endEdit, say, sendDraft, whyNot } from './send.js';
import { answerer, awaitsNotes, draftOf, isAdding, joined, MOST_SKILLS, nowOf, picksOf, stepAside, unitOf } from './unsent.js';

// ---------------------------------------------------------------- drawing
const choice = (label, kind, { ic, n = 0, on: isOn = n > 0, act = 'open-picker', title = label, disabled = false } = {}) =>
  `<button type="button" class="choice${isOn ? ' on' : ''}" data-act="${act}"`
    + `${kind ? ` data-kind="${kind}"` : ''} aria-haspopup="${kind ? 'dialog' : 'menu'}"`
    + ` title="${esc(title)}" aria-label="${esc(title === label ? label : `${title}: ${label}`)}${n ? `, ${n} chosen` : ''}"${disabled ? ' aria-disabled="true"' : ''}>`
    + `${ic ? icon(ic) : ''}<span class="cut">${esc(label)}</span>${n ? `<span class="n">${n}</span>` : ''}${ic ? '' : icon('chevron-down')}</button>`;
/** Send, or Stop from the moment a message goes: always this one button, so that the keyboard stays on it. */
function goButton() {
  const { one } = S.chat;
  const { sending } = draftOf();
  const go = (label, act, cls, inner, isOff) => `<button type="button" class="icon-btn go${cls}" data-act="${act}" title="${label}" aria-label="${label}"${isOff ? ' aria-disabled="true"' : ''}>${inner}</button>`;
  if (!sending && !isGoing(one)) return go('Send', 'send', '', icon('send'), !!whyNot());
  const stopping = !!sending?.isStopped || busy(`stop:${one?.id}`);
  return go(stopping ? 'Stopping…' : 'Stop the answer', 'stop', ' stop', icon('stop'), stopping);
}
/** What became of the search for a message that CodeMie may have. */
function lookedFor({ doubt }) {
  const [chat, shows] = S.chat.at.id ? ['the chat', 'This chat doesn’t'] : ['your chats', 'Your chats don’t'];
  return { running: 'Looking for it…', done: `${shows} show it, so it is still here.` }[doubt?.look] ?? `It is still here: look into ${chat} before you send it again.`;
}
/** Why the message can't go now, for a Return that did nothing, and for what is worth knowing. */
function hint() {
  const { draft: d, check } = unitOf();
  const why = whyNot();
  if (d.trouble?.isOpen) return [`<b>It isn’t known whether CodeMie has your message. ${esc(whyOf(d.trouble))}</b> ${lookedFor(d)} ${unkept()}`, true];
  // Connect's reason says it already, where that is why.
  const isSaid = d.trouble?.code === 'bad' && mustAsk(answerer()) && unasked(answerer());
  if (d.trouble) return [`<b>Not sent. ${esc(whyOf(d.trouble))}</b> Your message is still here. ${isSaid ? '' : unkept()}`, true];
  if (why === 'account') return [S.account.state === 'expired' ? 'Sign in to send. What you typed is kept.' : ''];
  // Said without a try: Send is off, and a click on it says nothing.
  if (why === 'files' && isAdding(unitOf())) return ['Files are still being added. You can send once they are here, or once the window where you choose them is closed.', true];
  const held = d.held && {
    looking: 'Looking whether CodeMie has this message already. Send it in a moment.',
    answering: `${esc(nameOf(lastAnswer(seen())?.assistant) || 'The assistant')} is still answering. Your message stays here: send it when the answer is done, or stop the answer.`,
    waiting: 'A tool waits for your OK. Decide that first, or stop the answer; your message stays here.',
    assistant: `Choose an assistant first. ${link('Find one', 'mention')}`,
    files: 'Your files are still on their way. Send it when they are here.', bad: 'Take out the file that couldn’t be added, then send.',
    many: `A message takes up to ${MOST_FILES} files. Take some out, then send.`,
    checking: `${check === 'failed' ? 'Couldn’t find out' : 'Finding out'} what ${esc(answerer()?.name || 'the assistant')} takes. Send it ${check === 'failed' ? 'again' : 'in a moment'}.`,
    nofiles: `${esc(noFiles(answerer()))}. Take them out, or let another assistant answer.`,
    words: 'Write a few words to go with the files.', loading: 'The chat is still loading. Send it in a moment.',
    gone: 'This chat is gone. Copy your message into a new one.', closed: 'This chat couldn’t be opened. Try again above; your message stays here.',
  }[why];
  if (held) return [held, true];
  const blind = sightless();
  const known = [unkept(), blind && `${esc(blind)} can’t read pictures. Choose another model, or send it without them.`].filter(Boolean);
  return known.length ? [known.join(' '), true] : ['Return sends, Shift+Return starts a new line.'];
}
const hintLine = () => { const [words, now] = hint(); return `<p class="hint${now ? ' now' : ''}"${now ? ' role="status"' : ''}>${words}</p>`; };
const hintHtml = () => safe(hintLine);
export function composerHtml() {
  const d = draftOf();
  const p = picksOf();
  const who = answerer();
  const words = takesWords(who);
  // A button that isn't there leaves its place: Connect draws by position.
  const slot = html => `<span class="slot">${html}</span>`;
  const unit = unitOf();
  const coming = words => `<span class="file up"><span class="spin"></span><span class="cut">${words}</span></span>`;
  const chips = d.files.map(chipHtml).join('') + (awaitsNotes(unit) ? coming('Meeting notes<small>Reading…</small>') : '') + (isAdding(unit) ? coming('Adding files…') : '');
  const isUnread = gap()?.state === 'loading';
  const model = modelName() || (isUnread ? 'Loading…' : 'Model');
  // The slots are always there: Connect draws by position, and the box must stay the same element.
  return `<div class="overs">`
    + `${d.edit ? `<div class="over">${icon('edit')}<span class="grow">You are changing your last message. Sent again, it gets another answer.</span>`
      + `${btn('Cancel', 'end-edit', { cls: 'sm ghost' })}</div>` : ''}`
    + `${d.to ? `<div class="over">${face(d.to.name, { size: 's', id: d.to.id })}`
      + `<span class="grow"><b>${esc(d.to.name)}</b> answers this message.${isOutside(d.to) && !unkept() ? ' It runs outside CodeMie, so its tools don’t ask you first.' : ''}</span>`
      + `${ibtn('close', 'Let the usual assistant answer', 'drop-to', { cls: 'sm' })}</div>` : ''}</div>
    <div class="composer"><div class="files">${chips}</div>`
    + `<textarea rows="1" dir="auto" data-input="draft" aria-label="${esc(who?.name ? `Message to ${who.name}` : 'Message')}"`
      + ` placeholder="${esc(who?.name ? `Message ${who.name}` : 'Write a message, or type @ to choose an assistant')}">${exact(d.text)}</textarea>
      <div class="composer-bar">${slot(noFiles(who) ? '' : ibtn('paperclip', picking() ? 'Choosing files…' : 'Attach files, or drop them here', 'attach', { disabled: picking() }))}
        ${slot(words ? '' : choice('Tools', '', { ic: 'tools', act: 'tools-menu', on: ['web', 'code', 'images'].some(k => p[k] !== null) }))}`
        + `${slot(words ? '' : choice('Skills', 'skill', { ic: 'skill', n: p.skills.length }))}`
        + `${choice('Data', 'source', { ic: 'table', n: p.sources.length, disabled: !projectOf(), title: projectOf() || isUnread ? 'Data' : 'Data sources belong to a project, and this chat has none' })}
        <span class="grow"></span>${slot(words ? '' : choice(model, 'model', { on: !!p.model, title: 'Model' }))}<span class="go-slot">${goButton()}</span></div></div>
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
/** Takes what `newChat()` left in `S.draft` for the new chat it asked for: words and skills at once, files
 *  when they came, wherever that chat's message box is by then. */
export function takeDraft() {
  const s = S.chat;
  const given = S.draft;
  let isChanged = false;
  // Until the page has the new address, the box on screen is another one's.
  if (given && !s.at.id && s.at.assistant === given.assistant && S.account.state === 'in') {
    S.draft = null;
    isChanged = true;
    // A starter is sent as it is: what was typed or chosen here before isn't part of it, but for “ask”.
    if (given.send && given.text && main()) stepAside(main().id);
    const unit = unitOf();
    const { draft: d, picks: p } = unit;
    const skills = [...p.skills, ...given.skills.filter(x => !p.skills.some(y => y.id === x.id))];
    if (skills.length > MOST_SKILLS) toast(`A message takes up to ${MOST_SKILLS} skills.`);
    p.skills = skills.slice(0, MOST_SKILLS);
    // What was typed for this assistant before stays in front.
    if (given.text && !given.send) d.text = joined(d.text, given.text);
    if (given.reading || given.files.length || given.trouble) s.coming.push({ given, unit, doubt: d.doubt });
    if (given.send && given.text) say(given.text);
  }
  for (const c of s.coming.filter(x => !x.given.reading)) {
    s.coming = s.coming.filter(x => x !== c);
    if (c.given.trouble) toast(c.given.trouble);
    if (c.given.files.length) put(nowOf(c.unit), c.given.files, c.doubt);
    isChanged = true;
  }
  if (isChanged) { showDraft(); redraw(); }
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
