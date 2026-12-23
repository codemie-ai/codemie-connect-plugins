// The thread: what was asked and answered, as HTML from the chat's state, and what can be done with
// a message. The answer that arrives is drawn by live.js between two redraws, from the same pieces.
import {
  blank, btn, busy, call, closeMenu, closeSheet, copy, day, esc, face, Fault, fileIcon, ibtn, icon, item, kb, link, mark, note, on, once, openMenu, redraw, S, sheet, toast, usd, waiting,
} from './kit.js';
import { trouble } from './account.js';
import { drawSteps, letGo, putAbove, shownOf, textOf } from './live.js';
import { askHtml, stepsHtml, took } from './steps.js';
import { answerAgain, say } from './send.js';
import { answerCalls, isGoing, lastAnswer, loadEarlier, loadRest, main, nameOf, NEW, picksOf, rate, readOne, stop } from './talk.js';

const pad = n => String(n).padStart(2, '0');
/** 14:20, or with its day when that isn't today. */
function when(iso) {
  const at = new Date(iso ?? NaN);
  if (Number.isNaN(at.getTime())) return '';
  const time = `${pad(at.getHours())}:${pad(at.getMinutes())}`;
  return at.toDateString() === new Date().toDateString() ? time : `${day(iso)}, ${time}`;
}

// ---------------------------------------------------------------- files
/** A file of a message: a picture opens, any other is saved. */
const fileButton = f => `<button type="button" class="file" data-act="file" data-file="${esc(f.file)}" data-name="${esc(f.name || 'File')}"${f.picture ? ' data-picture="true"' : ''} title="${f.picture ? 'Open' : 'Save'} ${esc(f.name || 'the file')}">${icon(f.picture ? 'picture' : fileIcon(f.name))}<span>${esc(f.name || 'File')}</span>${f.size ? `<small>${esc(kb(f.size))}</small>` : ''}</button>`;
const filesRow = files => (files?.length ? `<div class="files">${files.map(fileButton).join('')}</div>` : '');
const save = file => once(`save:${file}`, async () => { const { saved } = await call('files.save', { file }); toast(`Saved as ${saved}.`); });
on('save-file', el => { closeMenu(); return save(el.dataset.file); });
on('file', async el => {
  const { file, name, picture } = el.dataset;
  closeMenu();
  if (!picture) { await save(file); return; }
  const foot = btn('Save…', 'save-file', { ic: 'download', data: { file } }) + btn('Done', 'close-sheet', { cls: 'primary' });
  let open = true;
  const draw = body => { if (open) sheet(name, body, { foot, onClose: () => { open = false; } }); };
  draw(waiting('Loading the picture…'));
  try {
    const { data } = await call('files.picture', { file });
    // The service gives a picture's bytes only; anything else isn't put into the page.
    if (!/^data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+/=]+$/.test(data)) throw new Fault('server');
    if (open && document.querySelector('.plug-sheet')) draw(`<img class="picture" src="${data}" alt="${esc(name)}">`);
  } catch (fault) {
    if (open && document.querySelector('.plug-sheet')) draw(`<p>${esc(fault.message)}</p>`);
  }
});

// ---------------------------------------------------------------- messages
/** The steps of the answer on screen, above its text. */
function did(one, turn, n = shownOf(one, turn)) {
  const answer = turn.answers[n];
  const { folds, whole, loading } = S.chat;
  return stepsHtml(answer, {
    key: `${one.id}:${turn.index}:${n}`, level: picksOf(one.id).level ?? S.settings.steps, hidden: !!one.assistants.find(a => a.id === answer.assistant)?.hidesSteps,
    open: folds, whole, loading, stored: !['running', 'waiting'].includes(answer.state),
  });
}
/** The calls it waits with, under its text. */
const asks = (one, turn, n = shownOf(one, turn)) => askHtml(turn.answers[n], { busy: busy(`calls:${one.id}`) });
drawSteps({ did, asks });

function question(one, turn, isLast) {
  const { user } = turn;
  const again = isLast && !isGoing(one);
  return `<article class="msg user" id="cm-q-${turn.index}" aria-label="You">${filesRow(user.files)}${user.text ? `<div class="bubble">${esc(user.text)}</div>` : ''}
    <div class="msg-acts">${when(user.date) ? `<small>${esc(when(user.date))}</small>` : ''}${again ? ibtn('edit', 'Edit and send again', 'edit-question', { cls: 'sm' }) : ''}${ibtn('copy', 'Copy', 'copy-question', { cls: 'sm', data: { turn: turn.index } })}</div></article>`;
}
/** How an answer that isn't whole ended, in words. */
function ending(answer, isLast) {
  if (answer.state === 'stopped') return '<p class="faint small">Stopped before it was done.</p>';
  if (answer.state === 'error') {
    const fault = new Fault(answer.error?.code ?? 'server', answer.error?.message);
    return note('warn', 'alert', `<b>The answer ended with an error.</b> ${esc(fault.detail || fault.text)}${isLast ? ` ${link('Answer again', 'answer-again')}` : ''}`);
  }
  return answer.state === 'done' && !answer.text && !answer.files.length ? '<p class="faint small">This answer has no text.</p>' : '';
}
function answerHtml(one, turn, isLast) {
  const n = shownOf(one, turn);
  const answer = turn.answers[n];
  if (!answer) return '';
  const going = ['running', 'waiting'].includes(answer.state);
  const { past, now } = textOf(answer, going && one.live && answer === lastAnswer(one) ? one.live : null);
  const name = nameOf(answer.assistant) || 'Assistant';
  const d = { turn: turn.index, n };
  const variants = turn.answers.length > 1 ? `<span class="variants">${ibtn('chevron-left', 'The answer before', 'variant', { cls: 'sm', data: { ...d, to: n - 1 }, disabled: n === 0 })}<small aria-label="Answer ${n + 1} of ${turn.answers.length}">${n + 1}/${turn.answers.length}</small>${ibtn('chevron-right', 'The next answer', 'variant', { cls: 'sm', data: { ...d, to: n + 1 }, disabled: n === turn.answers.length - 1 })}</span>` : '';
  const spent = [answer.seconds ? took(answer.seconds) : '', answer.cost === null ? '' : usd(answer.cost)].filter(Boolean).join(' · ');
  return `<article class="msg bot" id="cm-a-${turn.index}" aria-label="${esc(name)}"${going ? ' aria-busy="true"' : ''}>${face(name, { key: answer.assistant })}<div class="msg-in">
    <div class="msg-name">${esc(name)}${when(answer.date) ? `<small>${esc(when(answer.date))}</small>` : ''}</div>
    <div class="did">${did(one, turn, n)}</div>
    <div class="answer${answer.state === 'running' ? ' live' : ''}"><div class="md">${past.join('')}</div><div class="md now">${now}</div></div>
    <div class="asks">${asks(one, turn, n)}</div>
    ${going ? '' : `${filesRow(answer.files)}${ending(answer, isLast)}`}
    ${going ? variants && `<div class="msg-acts">${variants}</div>` : `<div class="msg-acts">${variants}${answer.text ? ibtn('copy', 'Copy', 'copy-answer', { cls: 'sm', data: d }) : ''}${isLast && !isGoing(one) ? ibtn('refresh', 'Answer again', 'answer-again', { cls: 'sm' }) : ''}${ibtn('download', 'Export this answer', 'export-answer', { cls: 'sm', data: d })}${ibtn('thumb-up', 'Good answer', 'rate', { cls: 'sm', on: answer.mark === 'up', data: { ...d, mark: 'up' } })}${ibtn('thumb-down', 'Something is wrong', 'rate', { cls: 'sm', on: answer.mark === 'down', data: { ...d, mark: 'down' } })}${spent ? `<small>${esc(spent)}</small>` : ''}</div>`}
  </div></article>`;
}
const turnHtml = (one, turn, isLast) => question(one, turn, isLast) + answerHtml(one, turn, isLast);

// ---------------------------------------------------------------- the whole thread
const starters = list => (list?.length ? `<div class="starters">${list.slice(0, 6).map(s => `<button type="button" class="starter" data-act="say" data-text="${esc(s)}"><span>${esc(s)}</span>${icon('arrow')}</button>`).join('')}</div>` : '');
const chips = list => `<div class="chips">${list.map(a => `<button type="button" class="chip" data-act="new-with" data-id="${esc(a.id)}">${face(a.name, { size: 's', key: a.id })}<span>${esc(a.name || 'Untitled')}</span></button>`).join('')}${btn('All assistants', 'go', { cls: 'ghost sm', data: { to: 'assistants' } })}</div>`;
/** Before the first message: the assistant and what to ask it, or the ones used lately. */
function welcome() {
  const who = main();
  if (who === undefined) return waiting('Loading…');
  const { rail, who: known, at } = S.chat;
  const recent = [...new Map(rail.items.filter(c => c.assistant?.id && c.assistant.id !== who?.id).map(c => [c.assistant.id, c.assistant])).values()].slice(0, 6);
  if (!who) {
    return `<div class="welcome">${mark('chat', 'l')}<h2>Ask CodeMie</h2><p>${recent.length ? 'Start with an assistant you used lately, or find another one.' : 'Choose an assistant to start with.'}</p>${chips(recent)}</div>`;
  }
  const { item: full, fault } = known.get(who.id) ?? {};
  if (fault) return trouble(fault, fault.code === 'not_found' ? { title: 'This assistant is gone', back: ['All assistants', 'assistants'] } : {});
  return `<div class="welcome">${face(who.name, { size: 'l', key: who.id })}<h2>${esc(who.name || 'New chat')}</h2>${full?.about ? `<p>${esc(full.about)}</p>` : ''}
    ${starters(full?.starters)}
    ${full?.variables?.length ? note('warn', 'plug', `<b>It uses values of your own:</b> ${esc(full.variables.map(v => v.key).join(', '))}. Set them once in CodeMie before the first message.`) : ''}
    ${!at.assistant && recent.length ? `<p class="small">Or start with another one</p>${chips(recent)}` : ''}</div>`;
}
/** Something is wrong with the chat itself, under its last message. */
function warning(one) {
  const { fault, final } = one.trouble;
  return `<div role="status">${note('warn', 'alert', final ? `<b>${esc(fault.title)}.</b> ${isGoing(one) ? 'The answer goes on in CodeMie, and this page can’t follow it.' : 'This is what was read before.'} ${link('Try again', 'read-again')}` : '<b>The answer can’t be followed just now.</b> It goes on in CodeMie; this page keeps trying.')}</div>`;
}
export function threadHtml() {
  const { one, at } = S.chat;
  if (at.key === NEW) return welcome();
  if (!one || (one.state === 'loading' && !one.turns.length)) return S.account.state === 'in' ? waiting('Opening the chat…') : blank('lock', 'Sign in to read this chat', 'It hasn’t been opened here yet.');
  if (one.state === 'error') return trouble(one.fault, one.fault.code === 'not_found' ? { title: 'This chat is gone', back: ['New chat', 'chat/new'] } : {});
  const { turns, earlier, assistants } = one;
  if (!turns.length) return `<div class="welcome">${face(assistants[0]?.name, { size: 'l', key: assistants[0]?.id })}<h2>${esc(assistants[0]?.name || 'No messages')}</h2><p>There are no messages in this chat.</p>${starters(assistants[0]?.starters)}</div>`;
  const loading = busy(`earlier:${one.id}`);
  return `<div class="earlier">${earlier === null ? '' : btn(loading ? 'Loading…' : 'Show earlier messages', 'earlier', { cls: 'sm', disabled: loading })}</div><div class="turns">${turns.map((t, i) => turnHtml(one, t, i === turns.length - 1)).join('')}</div>${one.trouble ? warning(one) : ''}`;
}

// ---------------------------------------------------------------- what a click does
const turnOf = el => S.chat.one.turns.find(t => t.index === Number(el.dataset.turn));
on('say', el => say(el.dataset.text));
// Who asks for them is up there, whether the scrolling was heard yet or not.
on('earlier', () => { const { one } = S.chat; letGo(); return loadEarlier(one, older => putAbove(older.map(t => turnHtml(one, t, false)).join(''))); });
on('read-again', () => readOne(S.chat.one));
on('step-open', el => { const { folds } = S.chat; letGo(); if (!folds.delete(el.dataset.key)) folds.add(el.dataset.key); redraw(); });
on('step-rest', el => {
  const { key, step } = el.dataset;
  // The key names the answer: `chat:turn:n/step`.
  const [index, n] = key.slice(0, key.length - step.length - 1).split(':').slice(-2).map(Number);
  return loadRest(S.chat.one, { turn: index, answer: n, step, key });
});
on('review', () => answerCalls(S.chat.one, 'chat.review'));
on('deny', () => answerCalls(S.chat.one, 'chat.deny'));
on('stop', () => stop(S.chat.one));
on('variant', el => { letGo(); S.chat.variants.set(`${S.chat.one.id}:${el.dataset.turn}`, Number(el.dataset.to)); redraw(); });
on('copy-question', el => copy(turnOf(el)?.user.text));
on('copy-answer', el => copy(turnOf(el)?.answers[Number(el.dataset.n)]?.text));
on('answer-again', () => answerAgain(S.chat.one));

/** What a chat or an answer can be saved as. */
export const exportItems = (act, d = {}) => [['Word', 'docx'], ['PDF', 'pdf'], ...(act === 'export-chat-as' ? [['JSON', 'json']] : [])].map(([label, format]) => item(label, act, { ic: format === 'json' ? 'file-code' : 'file', data: { ...d, format } })).join('');
on('export-answer', el => openMenu(el, `<div class="pop-title">Save this answer as</div>${exportItems('export-answer-as', { turn: el.dataset.turn, n: el.dataset.n })}`, { label: 'Export', width: 200 }));
/** Connect asks where to; a Cancel there needs no words. */
export function exportAs(args) {
  closeMenu(true);
  return once('export', async () => { const { saved } = await call('chat.export', { chat: S.chat.one.id, ...args }); toast(`Saved as ${saved}.`); });
}
on('export-answer-as', el => exportAs({ format: el.dataset.format, turn: Number(el.dataset.turn), answer: Number(el.dataset.n) }));

on('rate', async el => {
  const { one } = S.chat;
  const { turn, n, mark: want } = el.dataset;
  const value = turnOf(el)?.answers[Number(n)]?.mark === want ? null : want;
  await rate(one, Number(turn), Number(n), value);
  if (value !== 'down') return;
  sheet('What went wrong?', '<label class="form"><span>Tell the assistant’s author, if you like</span><textarea class="field" rows="4" maxlength="2000" placeholder="For example: it missed two of the issues"></textarea></label>',
    { foot: btn('Skip', 'close-sheet') + btn('Send', 'send-comment', { cls: 'primary', data: { chat: one.id, turn, n } }) });
});
on('send-comment', async el => {
  const comment = document.querySelector('.plug-sheet textarea')?.value.trim();
  const { chat, turn, n } = el.dataset;
  const one = S.chat.kept.get(chat);
  if (!comment || !one) { closeSheet(); return; }
  // The words stay in the sheet until CodeMie has them.
  await rate(one, Number(turn), Number(n), 'down', comment);
  closeSheet();
  toast('Your comment was sent.');
});
