// One assistant and one skill, opened: what it does, what it is made of, who sees it, and what the
// user can do with it. Its state is `S.assistants.one` and `S.skills.one`.
import {
  ask, back as backTo, blank, btn, busy, call, closeMenu, compact, copy, count, day, esc, face, facts, fileIcon, guard, ibtn, icon, isId, item, kb, link, mark, more, note, on, openMenu, panel, plain, plainText, prose, redraw, S, tag, toast, UNSURE, waiting,
} from './kit.js';
import { codemieUrl, projectTitle, trouble, webItem } from './account.js';
import { isForeign } from './chat-state.js';
import { installButton, orGetting, placesOf, placeText, stateTag } from './installed.js';
import { newChat } from './draft.js';

/** The most of a file or of instructions that is drawn. */
const LONG_MAX = 200_000;
const turns = { assistants: guard(), skills: guard() };
const GONE = { assistants: 'This assistant is gone', skills: 'This skill is gone' };
const ALL = { assistants: ['All assistants', 'assistants'], skills: ['All skills', 'skills'] };

/** Reads the one a route names. What its card said shows at once. */
export async function openOne(id, route) {
  const which = route.split('/')[0];
  const mine = turns[id].take();
  const s = S[id];
  if (s.one?.id !== which) s.one = { id: which, item: s.list.items.find(x => x.id === which) ?? null, full: false, state: 'loading', fault: null, path: 'SKILL.md', texts: new Map() };
  const { one } = s;
  const valid = isId(which);
  Object.assign(one, valid ? { state: 'loading', fault: null } : { state: 'error', fault: { code: 'not_found' } });
  redraw();
  if (!valid) return;
  try {
    const got = await call(`${id}.get`, { id: which });
    if (mine()) Object.assign(one, { item: got, full: true, state: 'ready' });
  } catch (fault) {
    if (mine()) Object.assign(one, { state: 'error', fault });
  }
  if (mine()) redraw();
}
export const closeOne = id => turns[id].drop();

// ---------------------------------------------------------------- pieces both have
export const by = who => (who ? `<div class="card-by">by ${esc(who)}</div>` : '');
/** The star of an assistant or a skill; nothing on a server without favorites. */
export const star = (id, x, cls = '') => (S.account.features?.favorites === false ? ''
  : ibtn('star', x.favorite ? `Remove ${x.name || 'it'} from favorites` : `Add ${x.name || 'it'} to favorites`, 'fav', { cls: `star ${cls}`.trim(), on: !!x.favorite, data: { page: id, id: x.id } }));
const back = id => backTo(id === 'skills' ? 'Skills' : 'Assistants', id);
const head = (face_, x, actions) => `<header class="detail-head">${face_}<div class="grow"><h1 tabindex="-1">${esc(x.name || 'Untitled')}</h1>
  <div class="small muted">${esc([x.by && `by ${x.by}`, day(x.updated) && `updated ${day(x.updated)}`].filter(Boolean).join(' · '))}</div></div><div class="acts">${actions}</div></header>`;
const known = n => (n === null || n === undefined ? null : compact(n));
const kits = rows => `<div class="kits">${rows.map(([name, what]) => `<div><b>${esc(plain(name) || 'Untitled')}</b>${what ? `<p>${esc(plainText(what))}</p>` : ''}</div>`).join('')}</div>`;
const chips = (id, list) => `<div class="chips">`
  + `${list.map(x => `<button type="button" class="chip" data-act="open" data-page="${id}" data-id="${esc(x.id)}">`
    + `${id === 'skills' ? icon('skill') : face(x.name, { size: 's', id: x.id })}<span>${esc(x.name || 'Untitled')}</span></button>`).join('')}</div>`;
/** A long text in full view, up to a length that is still drawn at once. */
const long = text => `<pre class="long" tabindex="0">${esc(plainText(text.slice(0, LONG_MAX)))}</pre>${text.length > LONG_MAX ? '<div class="file-note"><span>Only the beginning is shown.</span></div>' : ''}`;
/** A menu's rows for its page in CodeMie; none when there is no address to open. An assistant that is
 *  reached over A2A has a form of its own there. */
const inCodeMie = (id, which, type) => (codemieUrl() ? `${webItem('Open in CodeMie', '', id, which)}
    ${webItem('Edit in CodeMie', 'If you may change it', id, ...(type === 'A2A' ? ['remote'] : []), which, 'edit')}
    ${item('Copy link', 'copy-link', { ic: 'copy', data: { page: id, id: which } })}` : '');
on('copy-link', el => { closeMenu(); copy(codemieUrl(el.dataset.page, el.dataset.id)); });
const about = x => panel('What it does', `<p class="prose">${esc(prose(x.about) || 'Its author wrote nothing about it.')}</p>`);

/** The page of `S[id].one`: waiting, a failure, or what `draw` makes of it. */
function detail(id, draw) {
  const { one } = S[id];
  if (!one) return back(id) + waiting('Loading…');
  const { item: x, full, state, fault } = one;
  if (state === 'error' && !full) {
    if (fault.code === 'not_found') return back(id) + blank('search', GONE[id], 'It was deleted, or your account can no longer see it.', btn(ALL[id][0], 'go', { data: { to: id } }));
    return back(id) + trouble(fault, { back: ALL[id] });
  }
  if (!x) return back(id) + waiting('Loading…');
  const stale = state === 'error' ? note('warn', 'alert', `<b>${esc(fault.title)}.</b> This is what was read before. ${link('Try again', 'again')}`) : '';
  return `${back(id)}${draw(x, full, stale)}`;
}

// ---------------------------------------------------------------- an assistant
const POLICY = {
  ask: 'Asks before every tool', smart: 'Asks before tools that change something', auto: 'Uses its tools without asking',
};
/** What is known about the tools of an assistant that lists none: it may still run some. */
const noTools = (a, brings) => (isForeign(a) ? 'It runs outside CodeMie. Its tools aren’t known here and run without asking.'
  : brings ? 'None of its own. Its skills, its data and the assistants it can ask may bring some.' : 'None listed.');
export const assistantDetail = () => detail('assistants', (a, full, stale) => {
  const actions = `${star('assistants', a)}`
    + `${more('More', 'assistant-menu', { data: { id: a.id } })}`
    + `${btn(orGetting(a.id, 'Use in Claude Code…', 'assistant'), 'install-assistant', { ic: 'terminal', data: { id: a.id }, disabled: busy('install') })}`
    + `${btn('Chat', 'chat-with', { ic: 'chat', cls: 'primary', data: { id: a.id } })}`;
  const top = `${head(face(a.name, { size: 'l', id: a.id }), a, actions)}${stale}`;
  if (!full) return `${top}<div class="detail"><div class="detail-main">${about(a)}${waiting('Loading the rest…')}</div></div>`;
  const tools = [...a.tools.map(t => [t.kit, t.tools.join(', ')]), ...a.mcp.map(name => [name, 'MCP server'])];
  const brings = a.skills.length > 0 || a.sources.length > 0 || a.helpers.length > 0;
  // Of one that has nothing to run it says nothing, whatever its rule is.
  const runs = tools.length > 0 || brings || isForeign(a);
  const seen = a.global ? 'Everyone' : a.shared === null ? null : a.shared ? 'The project' : 'Only you';
  const here = placesOf('assistant', a.id);
  return `${top}<div class="detail"><div class="detail-main">
      ${a.variables.length ? note('warn', 'plug', `<b>It uses values of your own.</b> Set them once in CodeMie; Connect never sees them.${kits(a.variables.map(v => [v.key, v.about]))}`) : ''}
      ${about(a)}
      ${a.starters.length ? panel('Start with', `<div class="starters">`
        + `${a.starters.map(s => `<button type="button" class="starter" data-act="starter" data-id="${esc(a.id)}" data-text="${esc(s)}"><span>${esc(prose(s))}</span>${icon('arrow')}</button>`).join('')}</div>`) : ''}
      ${a.instructions ? panel('Instructions', long(a.instructions), btn('Copy', 'copy-instructions', { ic: 'copy', cls: 'ghost sm' })) : ''}
    </div><div class="detail-side">
      ${panel('Overview', facts([['Project', a.project && projectTitle(a.project)], ['Visible to', seen], ['Model', a.model], ['Tools', runs ? POLICY[a.policy] ?? UNSURE : null], ['Steps', a.hidesSteps ? 'Hidden by its author' : null],
    ['Files', a.takesFiles === false ? 'Takes none' : null], ['Categories', a.categories.join(', ')], ['Likes', known(a.likes)], ['People', known(a.users)], ['Copies', known(a.copies)], ['Created', day(a.created)]]))}
      ${here.length ? onThisMac(here) : ''}
      ${panel('Tools', tools.length ? kits(tools) : `<p class="small muted">${noTools(a, brings)}</p>`)}
      ${a.sources.length ? panel('Data sources', kits(a.sources.map(s => [s.name, s.kind]))) : ''}
      ${a.skills.length ? panel('Skills', chips('skills', a.skills)) : ''}
      ${a.helpers.length ? panel('Assistants it can ask', chips('assistants', a.helpers)) : ''}
    </div></div>`;
});
const onThisMac = here => panel('On this Mac', `<div class="kits">${here.map(i => `<div><b>${esc(placeText(i))}</b><p>${stateTag(i)}</p></div>`).join('')}</div>${link('Manage', 'on-this-mac')}`);

on('starter', el => newChat({ assistant: el.dataset.id, text: el.dataset.text, send: true }));
on('copy-instructions', () => copy(plainText(S.assistants.one?.item?.instructions)));
on('assistant-menu', el => {
  const { id } = el.dataset;
  const chosen = S.settings.assistant === id;
  openMenu(el, `${item(chosen ? 'Don’t start new chats with it' : 'Start new chats with it', 'assistant-first', { ic: 'chat', data: { id: chosen ? '' : id } })}
    ${inCodeMie('assistants', id, S.assistants.one?.item?.type)}`, { label: 'More', right: true, width: 270 });
});
on('assistant-first', async el => {
  closeMenu();
  Object.assign(S.settings, await ask('set', { key: 'assistant', value: el.dataset.id }));
  toast(el.dataset.id ? 'New chats start with this assistant.' : 'New chats start with the assistant you used last.');
});

// ---------------------------------------------------------------- a skill
export const skillDetail = () => detail('skills', (s, full, stale) => {
  const here = placesOf('skill', s.id);
  const actions = `${star('skills', s)}`
    + `${codemieUrl() ? more('More', 'skill-menu', { data: { id: s.id } }) : ''}`
    + `${btn('Use in a chat', 'skill-chat', { ic: 'chat', data: { id: s.id } })}`
    + `${installButton(s.id, here.length ? 'Install elsewhere…' : 'Install…', 'primary')}`;
  const top = `${head(mark('skill', 'l'), s, actions)}${stale}`;
  if (!full) return `${top}<div class="detail"><div class="detail-main">${about(s)}${waiting('Loading the rest…')}</div></div>`;
  const needs = [...s.kits, ...s.mcp];
  const seen = { public: 'Everyone', project: 'The project', private: 'Only you' }[s.visibility] ?? null;
  return `${top}<div class="detail"><div class="detail-main">
      ${about(s)}
      ${needs.length ? note('warn', 'plug', `<b>It expects these tools:</b> ${esc(plain(needs.join(', ')))}. Your coding agent needs them too.`) : ''}
      ${files(s)}
    </div><div class="detail-side">
      ${here.length ? onThisMac(here) : ''}
      ${panel('Overview', facts([['Project', s.project && projectTitle(s.project)], ['Visible to', seen], ['Categories', s.categories.join(', ')], ['Likes', known(s.likes)], ['Assistants', known(s.usedBy)], ['Created', day(s.created)]]))}
      ${s.assistants.length ? panel('Assistants using it', chips('assistants', s.assistants)) : ''}
    </div></div>`;
});

/** What is read of the file shown: `{text}`, `{binary}`, `{fault}`, or nothing yet. */
const shownFile = () => {
  const { item: s, path, texts } = S.skills.one;
  return path === 'SKILL.md' ? { text: s.content || '' } : texts.get(path);
};
function files(s) {
  const { path } = S.skills.one;
  const list = [{ path: 'SKILL.md', size: null, script: false }, ...s.files];
  const row = f => `<button type="button" class="file-row" data-act="file-text" data-path="${esc(f.path)}" aria-pressed="${f.path === path}">`
    + `${icon(fileIcon(f.path))}<span class="grow cut">${esc(plain(f.path))}</span>${f.script ? tag('Script', 'warn') : ''}`
    + `${f.size === null || f.size === undefined ? '' : `<span class="muted small">${esc(kb(f.size))}</span>`}</button>`;
  const got = shownFile();
  const body = !got ? waiting('Loading the file…')
    : got.fault ? `<div class="file-note">${icon('alert')}<span>${esc(got.fault.message)}</span>${btn('Try again', 'file-text', { cls: 'sm', data: { path } })}</div>`
      : got.binary ? `<div class="file-note">${icon('file')}<span>This file is not text, so it can’t be shown here.</span></div>`
        : long(got.text || 'Empty.');
  return `<section class="panel files-panel">`
    + `<div class="panel-head"><h2>${esc(count(list.length, 'file'))}</h2>${got?.text ? btn('Copy', 'copy-file', { ic: 'copy', cls: 'ghost sm' }) : ''}</div>`
    + `<div class="file-rows">${list.map(row).join('')}</div>${body}</section>`;
}
on('file-text', async el => {
  const { one } = S.skills;
  const { path } = el.dataset;
  one.path = path;
  // “Try again” goes with its click: the file's row takes the keyboard.
  if (!el.matches('.file-row')) [...document.querySelectorAll('.cmx .file-row')].find(r => r.dataset.path === path)?.focus({ preventScroll: true });
  const kept = one.texts.get(path);
  if (path !== 'SKILL.md' && (!kept || kept.fault)) {
    one.texts.delete(path);
    redraw();
    one.texts.set(path, await call('skills.file', { id: one.id, path }).catch(fault => ({ fault })));
  }
  redraw();
});
on('copy-file', () => { const text = shownFile()?.text; if (text) copy(plainText(text)); });
on('skill-menu', el => openMenu(el, inCodeMie('skills', el.dataset.id), { label: 'More', right: true, width: 270 }));
on('skill-chat', el => { const { one } = S.skills; newChat({ skills: [{ id: el.dataset.id, name: one?.item?.name || 'Skill' }] }); });
