// The chat page: the list of chats, the thread with its bar and message box, and the panel, put
// together. What is behind them is in talk.js; this file has the bar and its menus.
import {
  atEnd, btn, busy, call, closeMenu, copy, count, esc, exact, face, fileIcon, hasSheet, ibtn, icon, item, link, listenTo, mark, more, on, once, openMenu, page, paint, paintMenu, plain, redraw, S, safe, SEPARATOR, sheet, toast,
} from './kit.js';
import { gate, projectTitle, signInButton } from './account.js';
import { offerBox, showDraft } from './box.js';
import { settingsHtml, totalsHtml } from './chat-settings.js';
import { fresh, itemOf, main, setOpen, titleOf } from './chat-state.js';
import { firstWords, seenAgain } from './chats.js';
import { composerHtml, startComposer, takeDraft } from './composer.js';
import { drawSides, newestHtml, paintSides, startLive, stay } from './live.js';
import { projectOf, wantLists } from './pickers.js';
import { chatItems, chatMenu, leaveRail, railHtml } from './rail.js';
import { unfollowAll, wakeAll } from './stream.js';
import { closeChat, emptied, isShown, openChat, readTotals } from './talk.js';
import { exportAs, exportItems, threadHtml } from './thread.js';
import { draftOf, hasUnsent, tell, tellRest } from './unsent.js';

/** The chat was just opened: the message box gets the focus once it is there. */
let wantsBox = false;

// ---------------------------------------------------------------- the bar
function headHtml() {
  const { one, at, panel } = S.chat;
  const who = main();
  const project = projectOf();
  // The first message is on its way: the bar is as it will be, and what needs the chat waits for it.
  const { sending } = draftOf();
  const isComing = !at.id && !!sending;
  const isReady = isComing || one?.state === 'ready';
  const title = isComing ? titleOf({ words: firstWords(sending.text) }) : !at.id ? 'New chat' : titleOf(itemOf(at.id) ?? (one?.state === 'ready' ? one : { name: 'Chat' }));
  const others = (one?.assistants.length ?? 0) - 1;
  const under = who ? `${link(who.name || 'Assistant', 'go', { to: `assistants/${who.id}` })}${others > 0 ? ` and ${count(others, 'other')}` : ''}${project ? ` · ${esc(projectTitle(project))}` : ''}` : !at.id ? 'Choose an assistant to start' : '';
  const menu = (ic, label, act) => ibtn(ic, label, act, { opens: 'menu', disabled: isComing });
  return `${who ? face(who.name, { size: 'm', id: who.id }) : mark('chat')}`
    + `<div class="grow"><h1 class="cut" title="${esc(title)}">${esc(title)}</h1><div class="under-title cut">${under}</div></div>
    <div class="head-acts">${isReady ? `${menu('coins', 'What this chat used', 'usage')}${menu('paperclip', 'Files in this chat', 'chat-files')}`
      + `${ibtn('share', busy('share') ? 'Waiting for Connect…' : 'Share…', 'share-chat', { disabled: isComing || busy('share') })}`
      + `${menu('download', 'Export', 'export-chat')}` : ''}`
    + `${ibtn('sliders', panel ? 'Hide the chat’s settings' : 'Chat settings', 'toggle-panel', { on: panel })}`
    + `${isReady ? more('More', 'head-menu', { disabled: isComing }) : ''}</div>`;
}
/** The sign-in ended while something is here: it stays readable, and what was typed stays. */
const bannerHtml = () => (S.account.state === 'in' ? '' : `<div class="banner" role="status">${icon('alert')}<span class="grow">Your CodeMie sign-in has ended. What you typed is kept.</span>${signInButton('sm')}</div>`);
const hasSomething = () => [...S.chat.kept.values()].some(one => one.state === 'ready') || S.chat.rail.items.length > 0 || hasUnsent();

const panelHtml = () => (S.chat.panel ? safe(settingsHtml) : '');

function view() {
  const { panel, narrow, said } = S.chat;
  const closed = S.account.state !== 'in' && !(['expired', 'out'].includes(S.account.state) && hasSomething());
  if (closed) return `<section class="cmx page">${gate()}</section>`;
  return `<section class="cmx full chat${panel ? ' with-panel' : ''}${narrow ? ' with-rail' : ''}" aria-label="CodeMie chat">
    <div class="rail">${railHtml()}</div>
    <div class="thread"><header class="thread-head">${ibtn('list', 'Your chats', 'toggle-rail', { cls: 'only-narrow' })}${safe(headHtml)}</header><div class="banner-slot">${bannerHtml()}</div>
      <div class="msgs" role="region" aria-label="Messages" tabindex="0"><div class="msgs-in">${safe(threadHtml)}</div></div>
      <div class="newest-slot">${newestHtml()}</div><div class="composer-wrap">${safe(composerHtml)}</div></div>
    <div class="config-slot">${panelHtml()}</div>
    <p class="sr said" role="status">${esc(said)}</p></section>`;
}
drawSides(() => {
  if (!document.querySelector('.cmx .config-slot')) return;
  paint('.cmx .config-slot', panelHtml());
  paint('.cmx .composer-wrap', safe(composerHtml));
  showDraft();
});
function after() {
  showDraft();
  stay();
  if (wantsBox && document.querySelector('.cmx .composer')) {
    wantsBox = false;
    offerBox();
  }
  wantLists();
  takeDraft();
  tellRest();
}

export function addChat() {
  startLive();
  startComposer();
  unfollowAll();
  // The new chat on screen gets its address with CodeMie's id: nothing on the page moves for that.
  const isAt = route => !!S.chat.one?.isNew && S.chat.one.id === route;
  page('chat', { label: 'Chat', state: fresh, view, after, isAt, open(route) { wantsBox ||= !isAt(route); openChat(route); }, close() { closeChat(); leaveRail(); } });
  listenTo('visibilitychange', () => { wakeAll(); seenAgain(); });
  // In a narrow window the list of chats lies over the rest: a click beside it, whatever it does, closes it.
  listenTo('click', ({ target }) => {
    if (S.chat.narrow && target.closest?.('.cmx .thread, .cmx .config-slot') && !target.closest('[data-act=toggle-rail]')) { S.chat.narrow = false; redraw(); }
  });
  // Return in a sheet with one field is its main button.
  listenTo('keydown', event => {
    const act = event.key === 'Enter' && !event.isComposing && event.keyCode !== 229 && event.target.dataset?.enter;
    if (act) { event.preventDefault(); document.querySelector(`.plug-sheet [data-act=${act}]`)?.click(); }
  });
  atEnd(() => { setOpen(false); unfollowAll(); leaveRail(); });
}

// ---------------------------------------------------------------- its menus
on('toggle-rail', () => { S.chat.narrow = !S.chat.narrow; redraw(); });
on('usage', async el => {
  const { one } = S.chat;
  const html = () => `<div class="pop-title">This chat so far</div>${totalsHtml(one.totals)}<p class="pop-foot">It counts against your budget in CodeMie. ${link('Analytics', 'go', { to: 'analytics' })}</p>`;
  const menu = openMenu(el, html(), { label: 'What this chat used', role: 'dialog', right: true, width: 290 });
  if (!menu) return;
  // The figures change with each answer; what is known shows at once.
  await readTotals(one).catch(() => {});
  paintMenu(menu, html());
  paintSides();
});
on('chat-files', el => {
  const { one } = S.chat;
  const of = (x, who) => (Array.isArray(x?.files) ? x.files.map(f => [f, who]) : []);
  const all = one.turns.flatMap(t => [...of(t.user, 'You'), ...t.answers.flatMap(a => of(a, 'Assistant'))]);
  const files = [...new Map(all.map(x => [x[0].file, x])).values()];
  openMenu(el, `<div class="pop-title">Files in this chat</div><div class="pop-list">`
    + `${files.map(([f, who]) => item(plain(f.name) || 'File', 'file', {
      ic: f.picture ? 'picture' : fileIcon(f.name), note: `${who} · ${f.picture ? 'opens here' : 'saves to this Mac'}`,
      data: { file: f.file, name: plain(f.name) || 'File', picture: f.picture ? 'true' : null },
    })).join('') || '<p class="pop-none">No files yet.</p>'}</div>`
    + `${one.earlier === null ? '' : '<p class="pop-foot">Files of earlier messages are listed once those are shown.</p>'}`, { label: 'Files in this chat', right: true, width: 320 });
});
on('share-chat', () => once('share', async () => {
  const s = S.chat;
  const { one } = s;
  const { url } = await call('chat.share', { chat: one.id });
  // Another account signed in meanwhile, or the chat was deleted.
  if (S.chat !== s || s.rail.gone.has(one.id)) return;
  const name = titleOf(itemOf(one.id) ?? one);
  // The user has gone on: over another chat the link would pass for that one's.
  if (!isShown(one) || hasSheet()) { tell(`The link to “${name}” is ready. To copy it, press Share… in that chat once more.`); return; }
  sheet('Link to this chat', `<p>${esc(name)}</p><p class="muted">It opens for anyone who can sign in to your company’s CodeMie.</p>`
    + `<label class="form"><span>Link</span><input class="field" type="text" readonly value="${exact(url)}"></label>`,
    { foot: btn('Done', 'close-sheet') + btn('Copy the link', 'copy-share', { cls: 'primary', ic: 'copy' }) });
}));
on('copy-share', () => copy(document.querySelector('.plug-sheet input')?.value));
on('export-chat', el => openMenu(el, `<div class="pop-title">Save this chat as</div>${exportItems('export-chat-as')}`, { label: 'Export', right: true, width: 200 }));
on('export-chat-as', el => exportAs({ format: el.dataset.format }));
on('head-menu', el => {
  const { one } = S.chat;
  const who = main();
  chatMenu(el, `${who ? item('New chat with this assistant', 'new-with', { ic: 'plus', data: { id: who.id } }) : ''}${item('Clear messages…', 'clear-chat', { ic: 'minus' })}${SEPARATOR}${chatItems(one)}`, { label: 'More', right: true, width: 290 });
});
on('clear-chat', () => {
  const { one } = S.chat;
  closeMenu(true);
  return once('clear', async () => { await call('chat.clear', { chat: one.id }); emptied(one); toast('The messages were deleted.'); });
});
