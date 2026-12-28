// The thread: what was asked and answered, as HTML from the chat's state, and what can be done with
// a message. The answer that arrives is drawn by live.js between two redraws, from the same pieces.
import {
  blank, btn, busy, call, clock, closeMenu, closeSheet, copy, day, esc, exact, face, Fault, fileButton, hasSheet, ibtn, icon, isStill, item, link, mark, note, on, once, openMenu, paint, plain, redraw, S, sheet, toast, took, usd, waiting,
} from './kit.js';
import { trouble, webLink } from './account.js';
import { offerBox } from './box.js';
import { hidesSteps, isGoing, isUnderWay, lastAnswer, main, nameOf, usedLately } from './chat-state.js';
import { numberOf } from './ends.js';
import { drawSteps, letGo, putAbove, shownOf, stay, textOf, toEnd } from './live.js';
import { askHtml, stepsHtml } from './steps.js';
import { seen } from './onway.js';
import { answerAgain, say, stopAnswer } from './send.js';
import { answerCalls, isShown, loadEarlier, loadRest, onAnswer, rate, readOne, signAt } from './talk.js';
import { picksOf } from './unsent.js';

/** 14:20, or with its day when that isn't today. */
const when = iso => clock(iso) && (new Date(iso).toDateString() === new Date().toDateString() ? clock(iso) : `${day(iso)}, ${clock(iso)}`);

// ---------------------------------------------------------------- files
const filesRow = files => (files?.length ? `<div class="files">${files.map(f => fileButton(f)).join('')}</div>` : '');
const save = file => once(`save:${file}`, async () => { const { saved } = await call('files.save', { file }); toast(`Saved as ${saved}.`); });
on('save-file', el => { closeMenu(); return save(el.dataset.file); });
on('file', async el => {
  const { file, name, picture } = el.dataset;
  closeMenu();
  if (!picture) { await save(file); return; }
  const foot = btn('Save…', 'save-file', { ic: 'download', data: { file } }) + btn('Done', 'close-sheet', { cls: 'primary' });
  // Its name is somebody else's words: under the sheet's title, not in its place.
  const draw = body => sheet('Picture', `<p class="small muted">${esc(name)}</p>${body}`, { foot });
  const isOpen = draw(waiting('Loading the picture…'));
  try {
    const { data } = await call('files.picture', { file });
    // The service gives a picture's bytes only; anything else isn't put into the page.
    if (!/^data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+/=]+$/.test(data)) throw new Fault('server');
    if (isOpen()) draw(`<img class="picture" src="${data}" alt="${esc(name)}">`);
  } catch (fault) {
    if (isOpen()) draw(`<p>${esc(fault.message)}</p>`);
  }
});

// ---------------------------------------------------------------- messages
/** So many turns show every step at the level Full. A long chat has thousands of them, so an older turn is
 *  one line, which opens all of its own. */
const NEWEST = 3;
/** The steps of the answer on screen, above its text. */
function did(one, turn, n = shownOf(one, turn)) {
  const answer = turn.answers[n];
  const { folds, whole, loading } = S.chat;
  return stepsHtml(answer, {
    key: `${one.id}:${turn.index}:${n}`, level: picksOf(one.id).level ?? S.settings.steps, old: one.turns.indexOf(turn) < one.turns.length - NEWEST,
    // An author's wish counts until it is known that there is none.
    hidden: hidesSteps(one, answer.assistant ?? one.assistants[0]?.id) !== false,
    open: folds, whole, loading, stored: !isUnderWay(answer) && numberOf(turn, n) !== null,
  });
}
/** The calls the turn waits with, under the text: also while an older answer is looked at, since
 *  nothing goes on before they are decided. */
const asks = (one, turn) => askHtml(turn.answers.at(-1), { busy: busy(`calls:${one.id}`) });
drawSteps({ did, asks });

/** Draws a message, or says in its place that it can't be shown: one odd message is no reason to
 *  lose the others. `more` is HTML for the row under it. */
function safely(one, id, who, words, draw, more = () => '') {
  try {
    return draw();
  } catch {
    return `<article class="msg ${who}" id="${id}"><div class="msg-in"><p class="muted small">${words}</p><div class="msg-acts">${more()}${webLink('Open in CodeMie', 'Opens this chat in your browser', 'chats', one.id)}</div></div></article>`;
  }
}
/** The question the answer on screen was given to; null when it is the turn's own. */
const askedOf = (one, turn) => turn.answers[shownOf(one, turn)]?.asked ?? null;
function question(one, turn, isLast) {
  const { user } = turn;
  const before = askedOf(one, turn);
  const text = before ?? user.text;
  // What is changed and sent again is the turn's own question.
  const again = isLast && !isGoing(one) && before === null;
  return `<article class="msg user" id="cm-q-${turn.index}" aria-label="You">${filesRow(user.files)}${text ? `<div class="bubble">${esc(text)}</div>` : ''}
    <div class="msg-acts">${when(user.date) ? `<small>${esc(when(user.date))}</small>` : ''}`
    + `${again ? ibtn('edit', 'Edit and send again', 'edit-question', { cls: 'sm' }) : ''}`
    + `${ibtn('copy', 'Copy', 'copy-question', { cls: 'sm', data: { turn: turn.index } })}</div></article>`;
}
/** How an answer that isn't whole ended, in words. */
function ending(answer, canAsk) {
  if (answer.state === 'stopped') return '<p class="muted small">Stopped before it was done.</p>';
  if (answer.state === 'error') {
    const { detail, text } = answer.error ? new Fault(answer.error.code, answer.error.message) : { text: '' };
    // A reason that CodeMie or the model gave may come without its full stop.
    const why = (detail || text).trim().replace(/([^.!?…])$/, '$1.');
    return note('warn', 'alert', `<b>The answer ended with an error.</b>${why ? ` ${esc(why)}` : ''}${canAsk ? ` ${link('Answer again', 'answer-again')}` : ''}`);
  }
  return answer.state === 'done' && !answer.text && !answer.files.length ? '<p class="muted small">This answer has no text.</p>' : '';
}
/** From one answer of a turn to the next. */
function variantsHtml(one, turn) {
  const n = shownOf(one, turn);
  const all = turn.answers.length;
  if (all < 2) return '';
  const step = (ic, label, to, disabled) => ibtn(ic, label, 'variant', { cls: 'sm', data: { turn: turn.index, n, to }, disabled });
  return `<span class="variants">${step('chevron-left', 'The answer before', n - 1, n === 0)}<small aria-label="Answer ${n + 1} of ${all}">${n + 1}/${all}</small>${step('chevron-right', 'The next answer', n + 1, n === all - 1)}</span>`;
}
function answerHtml(one, turn, isLast) {
  const n = shownOf(one, turn);
  const answer = turn.answers[n];
  if (!answer) return '';
  const going = isUnderWay(answer);
  const { past, now } = textOf(answer, going && one.live && answer === lastAnswer(one) ? one.live : null);
  const name = nameOf(answer.assistant) || 'Assistant';
  const d = { turn: turn.index, n };
  const variants = variantsHtml(one, turn);
  // An answer to an older question can't be asked again: the turn's question is another one now.
  const canAsk = isLast && askedOf(one, turn) === null;
  // One that only this page has can't be rated or saved by CodeMie.
  const isStored = numberOf(turn, n) !== null;
  const spent = [answer.seconds ? took(answer.seconds) : '', answer.costPending ? 'cost follows' : answer.cost === null ? '' : usd(answer.cost)].filter(Boolean).join(' · ');
  return `<article class="msg bot" id="cm-a-${turn.index}" aria-label="${esc(name)}"${going ? ' aria-busy="true"' : ''}>${face(name, { id: answer.assistant })}<div class="msg-in">
    <div class="msg-name">${esc(name)}${when(answer.date) ? `<small>${esc(when(answer.date))}</small>` : ''}</div>
    <div class="did">${did(one, turn, n)}</div>
    <div class="answer${answer.state === 'running' ? ' live' : ''}"><div class="md">${past.join('')}</div><div class="md now">${now}</div></div>
    <div class="asks">${asks(one, turn)}</div>
    ${going ? '' : `${filesRow(answer.files)}${ending(answer, canAsk)}`}
    ${going ? variants && `<div class="msg-acts">${variants}</div>` : `<div class="msg-acts">${variants}`
      + `${answer.text ? ibtn('copy', 'Copy', 'copy-answer', { cls: 'sm', data: d }) : ''}`
      + `${canAsk && !isGoing(one) ? ibtn('refresh', 'Answer again', 'answer-again', { cls: 'sm' }) : ''}`
      + `${isStored ? `${ibtn('download', 'Export this answer', 'export-answer', { cls: 'sm', data: d })}`
        + `${ibtn('thumb-up', 'Good answer', 'rate', { cls: 'sm', on: answer.mark === 'up', data: { ...d, mark: 'up' } })}`
        + `${ibtn('thumb-down', 'Something is wrong', 'rate', { cls: 'sm', on: answer.mark === 'down', data: { ...d, mark: 'down' } })}` : ''}`
      + `${spent ? `<small>${esc(spent)}</small>` : ''}</div>`}
  </div></article>`;
}
const turnHtml = (one, turn, isLast) => safely(one, `cm-q-${turn.index}`, 'user', 'This message can’t be shown here.', () => question(one, turn, isLast))
  + safely(one, `cm-a-${turn.index}`, 'bot', 'This answer can’t be shown here.', () => answerHtml(one, turn, isLast), () => variantsHtml(one, turn));

// ---------------------------------------------------------------- the whole thread
const starters = list => (list?.length ? `<div class="starters">${list.slice(0, 6).map(s => `<button type="button" class="starter" data-act="say" data-text="${exact(s)}"><span>${esc(s)}</span>${icon('arrow')}</button>`).join('')}</div>` : '');
const chips = list => `<div class="chips">`
  + `${list.map(a => `<button type="button" class="chip" data-act="new-with" data-id="${exact(a.id)}">`
    + `${face(a.name, { size: 's', id: a.id })}<span>${esc(a.name)}</span></button>`).join('')}`
  + `${btn('All assistants', 'go', { cls: 'ghost sm', data: { to: 'assistants' } })}</div>`;
/** Before the first message: the assistant and what to ask it, or the ones used lately. */
function welcome() {
  const who = main();
  if (who === undefined) return waiting('Loading…');
  const { who: known, at } = S.chat;
  const recent = usedLately(6, who?.id);
  if (!who) {
    return `<div class="welcome">${mark('chat', 'l')}<h2>Ask CodeMie</h2><p>${recent.length ? 'Start with an assistant you used lately, or find another one.' : 'Choose an assistant to start with.'}</p>${chips(recent)}</div>`;
  }
  const { item: full, fault } = known.get(who.id) ?? {};
  if (fault) return trouble(fault, fault.code === 'not_found' ? { title: 'This assistant is gone', back: ['All assistants', 'assistants'] } : {});
  return `<div class="welcome">${face(who.name, { size: 'l', id: who.id })}<h2>${esc(who.name || 'New chat')}</h2>${full?.about ? `<p>${esc(full.about)}</p>` : ''}
    ${starters(full?.starters)}
    ${full?.variables?.length ? note('warn', 'plug', `<b>It uses values of your own:</b> ${esc(plain(full.variables.map(v => v.key).join(', ')))}. Set them once in CodeMie before the first message.`) : ''}
    ${!at.assistant && recent.length ? `<p class="small">Or start with another one</p>${chips(recent)}` : ''}</div>`;
}
/** Something is wrong with the chat itself, under its last message. */
function warning(one) {
  const { fault, final, isCut } = one.trouble;
  // Which limit it is, only Connect's own words say.
  const title = (fault.code === 'limit' && fault.detail) || fault.title;
  return `<div role="status">${note('warn', 'alert', final
    ? `<b>${esc(title)}.</b> ${isCut ? 'The answer goes on in CodeMie, and this page can’t follow it.' : 'This is what was read before.'} ${link('Try again', 'read-again')}`
    : '<b>The answer can’t be followed just now.</b> It goes on in CodeMie; this page keeps trying.')}</div>`;
}
export function threadHtml() {
  const one = seen();
  if (!one && !S.chat.at.id) return welcome();
  if (!one || (one.state === 'loading' && !one.turns.length)) return S.account.state === 'in' ? waiting('Opening the chat…') : blank('lock', 'Sign in to read this chat', 'It hasn’t been opened here yet.');
  if (one.state === 'error') return trouble(one.fault, one.fault.code === 'not_found' ? { title: 'This chat is gone', back: ['New chat', 'chat/new'] } : {});
  const { turns, earlier, assistants } = one;
  if (!turns.length) return `<div class="welcome">${face(assistants[0]?.name, { size: 'l', id: assistants[0]?.id })}<h2>${esc(assistants[0]?.name || 'No messages')}</h2><p>There are no messages in this chat.</p>${starters(assistants[0]?.starters)}</div>`;
  const loading = busy(`earlier:${one.id}`);
  return `<div class="earlier">${earlier === null ? '' : btn(loading ? 'Loading…' : 'Show earlier messages', 'earlier', { cls: 'sm', disabled: loading })}</div>`
    + `<div class="turns">${turns.map((t, i) => turnHtml(one, t, i === turns.length - 1)).join('')}</div>`
    + `${one.trouble ? warning(one) : ''}`;
}

// ---------------------------------------------------------------- what a click does
const turnOf = el => seen().turns.find(t => t.index === Number(el.dataset.turn));
// A button that goes away with its click hands the keyboard on: mostly to the message box.
on('say', el => { const sent = say(el.dataset.text); offerBox(); return sent; });
on('earlier', async () => {
  const { one } = S.chat;
  // Who asks for them is up there, whether the scrolling was heard yet or not.
  letGo();
  await loadEarlier(one, older => putAbove(older.map(t => turnHtml(one, t, false)).join('')));
  if (one === S.chat.one && one.earlier === null) document.querySelector('.cmx .msgs')?.focus({ preventScroll: true });
});
on('read-again', () => { const { one } = S.chat; one.losses = 0; offerBox(); return readOne(one); });
/** The answer a row of steps belongs to, by its key: `chat:turn:n`, and for a step `/step` after it. */
const answerOf = key => key.split('/', 1)[0].split(':').slice(1, 3).map(Number);
on('step-open', el => {
  const one = seen();
  const { folds } = S.chat;
  const { key } = el.dataset;
  const [index, n] = answerOf(key);
  letGo();
  if (!folds.delete(key)) folds.add(key);
  try { paint(`[id="cm-a-${index}"] .did`, did(one, one.turns.find(t => t.index === index), n)); } catch { redraw(); }
  stay();
});
on('newest', () => { toEnd(); stay(); offerBox(); });
on('step-rest', el => {
  const { key, step } = el.dataset;
  [...document.querySelectorAll('.cmx .step-row')].find(row => row.dataset.key === key)?.focus({ preventScroll: true });
  const [index, n] = answerOf(key);
  return loadRest(S.chat.one, { turn: index, answer: n, step, key });
});
on('review', async () => { await answerCalls(S.chat.one, 'chat.review'); offerBox(); });
on('deny', async () => { await answerCalls(S.chat.one, 'chat.deny'); offerBox(); });
// Stop stands where Send was: the second click of a double click isn't meant for it.
on('stop', (el, event) => (event?.detail > 1 ? undefined : stopAnswer()));
on('variant', el => { letGo(); S.chat.variants.set(`${S.chat.one.id}:${el.dataset.turn}`, Number(el.dataset.to)); redraw(); });
on('copy-question', el => { const turn = turnOf(el); return turn && copy(askedOf(seen(), turn) ?? turn.user.text); });
on('copy-answer', el => copy(turnOf(el)?.answers[Number(el.dataset.n)]?.text));
on('answer-again', async () => { await answerAgain(S.chat.one); offerBox(); });

/** What a chat or an answer can be saved as. */
export const exportItems = (act, d = {}) => [['Word', 'docx'], ['PDF', 'pdf'], ...(act === 'export-chat-as' ? [['JSON', 'json']] : [])]
  .map(([label, format]) => item(label, act, { ic: format === 'json' ? 'file-code' : 'file', data: { ...d, format } })).join('');
on('export-answer', el => openMenu(el, `<div class="pop-title">Save this answer as</div>${exportItems('export-answer-as', { turn: el.dataset.turn, n: el.dataset.n })}`, { label: 'Export', width: 200 }));
/** Connect asks where to; a Cancel there needs no words. */
export function exportAs(args) {
  closeMenu(true);
  const { one } = S.chat;
  const run = () => call('chat.export', { chat: one.id, ...args });
  return once('export', async () => { const { saved } = await (args.answer === undefined ? run() : onAnswer(one, args.turn, args.answer, run)); toast(`Saved as ${saved}.`); });
}
on('export-answer-as', el => exportAs({ format: el.dataset.format, turn: Number(el.dataset.turn), answer: numberOf(turnOf(el), Number(el.dataset.n)) }));

/** The answer that “What went wrong?” is about (`signAt`). */
let about = null;
on('rate', async el => {
  const { one } = S.chat;
  const { turn, n, mark: want } = el.dataset;
  const value = turnOf(el)?.answers[Number(n)]?.mark === want ? null : want;
  await rate(one, Number(turn), Number(n), value);
  // The user may have gone on meanwhile: nothing opens over another chat, page or sheet.
  if (value !== 'down' || !isShown(one) || hasSheet()) return;
  const answer = numberOf(one.turns.find(t => t.index === Number(turn)), Number(n));
  about = signAt(one, Number(turn), answer);
  sheet('What went wrong?', '<label class="form"><span>Tell the assistant’s author, if you like</span><textarea class="field" dir="auto" rows="4" maxlength="2000" placeholder="For example: it missed two of the issues"></textarea></label>',
    { foot: btn('Skip', 'close-sheet') + btn('Send', 'send-comment', { cls: 'primary', data: { chat: one.id, turn, answer } }) });
});
on('send-comment', el => {
  const comment = document.querySelector('.plug-sheet textarea')?.value.trim();
  const { chat, turn, answer } = el.dataset;
  if (!comment) { closeSheet(); return undefined; }
  const { one } = S.chat;
  const isHere = one?.id === chat;
  const place = [Number(turn), Number(answer)];
  const run = () => {
    // The chat was read again under the sheet, and another answer stands there.
    if (isHere && signAt(one, ...place) !== about) throw new Fault('not_found');
    return call('chat.rate', { chat, turn: place[0], answer: place[1], mark: 'down', comment });
  };
  return once('comment', async () => {
    // The words stay in the sheet until CodeMie has them.
    await (isHere ? onAnswer(one, ...place, run) : run());
    toast('Your comment was sent.');
    if (isStill(el, { act: 'send-comment', chat, turn, answer })) closeSheet();
  });
});
