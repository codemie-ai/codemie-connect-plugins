// CodeMie in Connect: the pages (ui/), ⌘K, a meeting's menu and the plugin's part of Settings.
// Everything about CodeMie goes through `ctx.codemie`; the page has no network of its own.
import { go, redraw, start } from './ui/kit.js';
import { css } from './ui/style.js';
import { chatCss } from './ui/chat-style.js';
import { analyticsCss } from './ui/analytics-style.js';
import { addSettings, startAccount } from './ui/account.js';
import { addAssistants, addSkills } from './ui/catalog.js';
import { addChat } from './ui/chat.js';
import { addAnalytics } from './ui/analytics.js';
import { newChat, notesOf } from './ui/draft.js';
import { startDiagrams } from './ui/diagrams.js';
import { holdBlock } from './ui/live.js';
import { startPictures } from './ui/pictures.js';

export function apply(ctx) {
  ctx.ui.style(css);
  ctx.ui.style(chatCss);
  ctx.ui.style(analyticsCss);
  start(ctx);
  startPictures();
  startDiagrams(() => { holdBlock(); redraw(); });
  addChat();
  addAssistants();
  addSkills();
  addAnalytics();
  addSettings();
  startAccount();

  ctx.palette.add({ label: 'New CodeMie chat', keywords: 'ask assistant ai message', run: () => newChat() });
  ctx.palette.add({ label: 'CodeMie assistants', keywords: 'catalogue marketplace', run: () => go('assistants') });
  ctx.palette.add({ label: 'CodeMie skills', keywords: 'install claude code copilot', run: () => go('skills') });
  ctx.palette.add({ label: 'CodeMie analytics', keywords: 'cost spending budget usage insights', run: () => go('analytics') });
  ctx.slots.add('call.menu', {
    label: 'Ask CodeMie',
    when: t => t?.call?.notes === true,
    run: t => newChat({ files: notesOf(t.call) }),
  });
}
