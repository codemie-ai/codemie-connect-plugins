// The skills Connect put on this Mac: where each went, its state, and what the user may do with it.
// Connect asks before it installs, updates or removes; the plugin only says which one.
import { blank, btn, busy, call, closeMenu, day, esc, go, guard, item, mark, more, note, on, once, openMenu, redraw, S, SEPARATOR, tag, toast, waiting } from './kit.js';
import { signInButton, trouble } from './account.js';

const AGENTS = { claude: 'Claude Code', copilot: 'GitHub Copilot', both: 'Claude Code and GitHub Copilot' };
const STATES = {
  ok: ['Up to date', 'ok'], update: ['Update ready', 'warn'], edited: ['Changed on this Mac', 'acc'], missing: ['Folder is gone', 'bad'],
};
/** One for both agents has a folder for each. */
const isTwo = i => i.agent === 'both';
/** Any other state is one of a folder Connect can't look into: nobody knows what became of it. */
export const stateTag = i => (isTwo(i) && i.state === 'missing' ? tag('Folders are gone', 'bad') : tag(...(STATES[i.state] ?? ['Can’t be checked', 'warn'])));
/** Where one went: “Claude Code · all projects”. */
export const placeText = i => `${AGENTS[i.agent] ?? 'A coding agent'} · ${i.scope === 'user' ? 'all projects' : i.folder || 'one project'}${isTwo(i) ? ', a folder for each' : ''}`;
export const placesOf = (kind, id) => (S.skills.installed.items ?? []).filter(i => i.kind === kind && i.id === id);
/** One dialog is open at a time in Connect, so one Install button works at a time. */
export const installButton = (id, label, cls = '') => btn(label, 'install', { ic: 'download', cls, data: { id }, disabled: busy('install') });

const turn = guard();
/** Reads the list; `check` asks CodeMie which ones changed there. */
export async function loadInstalled({ check = false } = {}) {
  const s = S.skills.installed;
  const mine = turn.take();
  Object.assign(s, { state: 'loading', fault: null });
  redraw();
  try {
    let items = await call('skills.installed', {});
    if (mine()) { Object.assign(s, { items, state: check ? 'checking' : 'ready' }); redraw(); }
    if (check) {
      // The list is this Mac's own: it stays when CodeMie can't be asked.
      items = await call('skills.installed', { check: true }).catch(() => items);
      if (mine()) Object.assign(s, { items, state: 'ready' });
    }
  } catch (fault) {
    if (mine()) Object.assign(s, { state: 'error', fault });
  }
  redraw();
}
const set = items => { turn.drop(); Object.assign(S.skills.installed, { items, state: 'ready', fault: null }); };

const row = i => `<div>${mark(i.kind === 'assistant' ? 'chat' : 'skill', 's')}<div class="grow"><button type="button" class="link name" data-act="open" data-page="${i.kind === 'assistant' ? 'assistants' : 'skills'}" data-id="${esc(i.id)}">${esc(i.name || 'Untitled')}</button>
  <div class="small muted">${esc([placeText(i), day(i.installed) && `installed ${day(i.installed)}`].filter(Boolean).join(' · '))}</div></div>${stateTag(i)}
  ${i.state === 'update' ? btn('See changes…', 'skill-update', { cls: 'sm primary', data: { key: i.key }, disabled: busy('install') }) : ''}${more(`More for ${i.name || 'this skill'}`, 'installed-menu', { data: { key: i.key } })}</div>`;

/** The tab “On this Mac”. */
export function installedTab() {
  const { items, state, fault } = S.skills.installed;
  const signedOut = ['out', 'expired'].includes(S.account.state) ? note('warn', 'lock', `<b>${S.account.state === 'expired' ? 'Your CodeMie sign-in has ended.</b> Sign in again' : 'You are not signed in.</b> Sign in'} to see which skills have an update. ${signInButton('sm')}`) : '';
  if (!items) return state === 'error' ? trouble(fault) : waiting('Looking at the skills on this Mac…');
  if (!items.length) return signedOut + blank('download', 'Nothing installed yet', 'Skills you install from CodeMie are listed here with the place they went to.', btn('Browse skills', 'tab', { cls: 'primary', data: { page: 'skills', id: 'project' } }));
  return `${signedOut}${note('info', 'info', 'These are the skills Connect put on this Mac. Skills you made yourself, or added another way, are not listed and never touched.')}
    <div class="rows">${items.map(row).join('')}</div>`;
}

const find = key => S.skills.installed.items?.find(i => i.key === key);
/** Runs one of Connect's dialogs and keeps the list it ends with. */
const change = (op, args, done) => {
  closeMenu();
  return once('install', async () => { set(await call(op, args)); toast(done); });
};
on('install', el => change('skills.install', { id: el.dataset.id }, 'Installed. Start a new session of your coding agent to use it.'));
on('install-assistant', el => change('skills.install', { assistant: el.dataset.id }, 'Installed. Start a new session of your coding agent to use it.'));
on('skill-update', el => change('skills.update', { key: el.dataset.key }, 'Updated.'));
on('skill-remove', el => change('skills.remove', { key: el.dataset.key }, 'Removed.'));
on('skill-reveal', async el => { closeMenu(); await call('skills.reveal', { key: el.dataset.key }); });
on('installed-menu', el => {
  const i = find(el.dataset.key);
  if (!i) return;
  const data = { key: i.key };
  const again = i.state === 'missing' && item('Install again…', i.kind === 'assistant' ? 'install-assistant' : 'install', { ic: 'download', data: { id: i.id } });
  openMenu(el, `${again || item('Show in Finder', 'skill-reveal', { ic: 'folder', note: isTwo(i) && 'One of its two folders', data })}
    ${i.state === 'edited' ? item('Compare with CodeMie…', 'skill-update', { ic: 'refresh', data }) : ''}
    ${SEPARATOR}${item(i.state === 'missing' ? 'Take off this list…' : 'Remove…', 'skill-remove', { ic: 'trash', data, danger: true })}`, { label: i.name || 'Skill', right: true, width: 220 });
});
on('on-this-mac', () => { S.skills.tab = 'installed'; go('skills'); });
