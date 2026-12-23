// The panel for one chat: who answers and what its tools ask first, the model, skills and data, how
// much of the steps is shown, the folder and what the chat has used. The pickers are the message
// box's own (pickers.js); what is chosen here goes with every message of this chat.
import { btn, closeMenu, data, esc, face, facts, ibtn, icon, num, on, once, pick, redraw, S, UNSURE, usd } from './kit.js';
import { isOutside, learn, main, nameOf, takesWords } from './chat-state.js';
import { modelName, models, projectOf, tools, unasked, unkept } from './pickers.js';
import { readTotals, setPolicy } from './talk.js';
import { hereKey, isAskOf, picksOf } from './unsent.js';

const POLICIES = [['ask', 'Ask before every tool', 'You see each call first'], ['smart', 'Ask before changes', 'Looking things up runs on its own'], ['auto', 'Never ask', 'For an assistant you trust in this chat']];
const SETS = [['', 'Assistant’s own'], ['on', 'On'], ['off', 'Off']];
const LEVELS = [['hidden', 'Hidden', 'Only the answer'], ['summary', 'Summary', 'One line that opens'], ['full', 'Full', 'Every step']];

/** One of several, as buttons: `list` holds `[id, label, what it means]`. */
const choose = (label, act, list, value, { d = {}, off = [] } = {}) => `<div class="policy" role="group" aria-label="${esc(label)}">${list.map(([id, title, words]) =>
  `<button type="button" data-act="${act}"${data({ ...d, id })} aria-pressed="${id === value}"${off.includes(id) ? ' aria-disabled="true"' : ''}><span>${esc(title)}</span><small>${esc(words)}</small></button>`).join('')}</div>`;
const part = (title, html) => `<section><h3>${title}</h3>${html}</section>`;

/** What an assistant asks before its tools run. */
function policyHtml(a, isNew) {
  const who = `<button type="button" class="who" data-act="go" data-to="assistants/${esc(a.id)}">${face(a.name, { size: 's', key: a.id })}<span class="cut">${esc(a.name || 'Assistant')}</span></button>`;
  if (isOutside(a)) return `${who}<p>It runs outside CodeMie: its tools run without asking.</p>`;
  if (S.account.features?.approvals === false) return `${who}<p>Your company’s CodeMie can’t hold a tool back: they run without asking.</p>`;
  const p = picksOf();
  const isOwn = isAskOf(p, S.chat.one, a.id);
  const now = isOwn ? 'ask' : a.policy;
  const first = p.ask && !isOwn && now !== 'ask' && S.chat.one.assistants.find(x => x.id === p.ask);
  const but = [now === null && UNSURE, unkept(a), first && `Every message here asks before every tool until this chat keeps what you chose for ${esc(first.name || nameOf(first.id) || 'another assistant')}.`].filter(Boolean).map(x => `<p>${x}</p>`).join('');
  if (a.policyLocked) {
    if (a.policy === null) return who + but;
    // Not the author's doing: what applies is what its own model allows.
    const free = a.policy === 'auto' && unasked(a, null);
    if (a.policy === 'auto' && !free && !models()?.items) return `${who}${but || '<p>Its tools run without asking.</p>'}`;
    if (free) return `${who}${but || `<p>With ${esc(free)} its tools run without asking.</p>`}`;
    return `${who}<p>${esc(POLICIES.find(([id]) => id === a.policy)?.[1] ?? 'It asks as its author decided')}. The author has fixed this.</p>${but}`;
  }
  // A new chat can only ask for more than the assistant does by itself: each message says so.
  const off = isNew ? POLICIES.filter(([id]) => id !== 'ask' && id !== a.policy) : [];
  return `${who}${choose(`Before ${a.name || 'the assistant'} uses a tool`, 'policy', POLICIES, now, { d: { assistant: a.id }, off: off.map(([id]) => id) })}
    ${off.length ? `<p>${off.length > 1 ? 'The others' : `“${off[0][1]}”`} can be chosen once the chat has begun.</p>` : ''}${but}`;
}
const chosen = (list, act) => (list.length ? `<ul class="chosen">${list.map(x => `<li><span class="cut grow">${esc(x.name)}</span>${ibtn('close', `Remove ${x.name}`, act, { cls: 'sm', data: { id: x.id, name: x.name } })}</li>`).join('')}</ul>` : '');
const opens = html => html.replace(' data-act=', ' aria-haspopup="dialog" data-act=');
const add = (label, kind, disabled) => opens(btn(label, 'open-picker', { ic: 'plus', cls: 'sm', data: { kind }, disabled }));
/** What a chat has used so far, as rows; CodeMie may not know a part of it. */
export function totalsHtml(totals) {
  if (!totals) return '<p>Nothing yet.</p>';
  const { input, output, cost, partial } = totals;
  const least = partial ? 'at least ' : '';
  const tokens = n => (n === null ? 'not known' : `${least}${num(n)} tokens`);
  return facts([['Sent to the model', tokens(input)], ['Answers', tokens(output)], ['Cost', cost === null ? 'not known' : `${least}${usd(cost)}`]]);
}

export function settingsHtml() {
  const { one, at, who } = S.chat;
  const p = picksOf();
  const isNew = !at.id;
  const first = main();
  const full = who.get(first?.id)?.item;
  const people = one ? one.assistants : full ? [full] : [];
  const hides = people.length > 0 && people.every(a => a.hidesSteps);
  const project = projectOf();
  // Connect draws by position: a part that isn't there leaves its place.
  const own = html => `<div class="slot">${takesWords(first) ? '' : html}</div>`;
  // Another chat's field is another one, with the chat in its id: a used field keeps its own choice.
  const tool = ([key, name, words]) => `<div class="opt" id="${esc(`cm-tool-${key}-${hereKey()}`)}"><div class="grow"><b>${name}</b><p>${words}</p></div>${pick('tool', name, SETS, p[key] === null ? '' : p[key] ? 'on' : 'off', { key })}</div>`;
  return `<aside class="config" aria-label="Chat settings"><header><h2>This chat</h2>${ibtn('close', 'Close', 'toggle-panel')}</header>
    ${part('Before a tool runs', people.map(a => policyHtml(a, isNew)).join('') || '<p>Choose an assistant first.</p>')}
    ${own(part('Model', `${opens(btn(modelName() || 'The assistant’s own', 'open-picker', { cls: 'sm wide', data: { kind: 'model' } })).replace('</button>', `${icon('chevron-down')}</button>`)}${unasked(first) ? '<p>Its tools run without asking.</p>' : ''}${p.model && full?.model ? `<p>${esc(full.name)} uses ${esc(full.model)} by itself.</p>` : ''}`))}
    ${own(part('Skills', chosen(p.skills, 'pick-skill') + add(p.skills.length ? 'Add another' : 'Add a skill', 'skill')))}
    ${part('Data sources', `${chosen(p.sources, 'pick-source')}${add(p.sources.length ? 'Add another' : 'Add a source', 'source', !project)}${full?.sources?.length ? `<p>Always on: ${esc(full.sources.map(s => s.name).join(', '))}</p>` : ''}`)}
    ${own(part('Tools', tools().map(tool).join('')))}
    ${part('What it did before it answered', hides ? '<p>The author of this assistant hides its steps. A tool that needs your OK is still shown.</p>' : choose('What it did before it answered', 'level', LEVELS, p.level ?? S.settings.steps))}
    ${one ? part('Folder', `${btn(one.folder || 'No folder', 'folder-menu', { ic: 'folder', cls: 'sm wide', data: { id: one.id } })}`) : ''}
    ${full?.helpers?.length ? part('Assistants it can ask', `<div class="chips">${full.helpers.map(h => `<button type="button" class="chip" data-act="go" data-to="assistants/${esc(h.id)}">${face(h.name, { size: 's', key: h.id })}<span>${esc(h.name || 'Untitled')}</span></button>`).join('')}</div>`) : ''}
    ${one ? part('Used so far', totalsHtml(one.totals)) : ''}</aside>`;
}

on('toggle-panel', () => {
  S.chat.panel = !S.chat.panel;
  // Its own Close button goes with it.
  if (S.chat.panel) { learn(main()?.id); freshTotals(); } else document.querySelector('.cmx .head-acts [data-act=toggle-panel]')?.focus({ preventScroll: true });
  redraw();
});
on('show-panel', () => { closeMenu(); S.chat.panel = true; learn(main()?.id); freshTotals(); redraw(); });
const freshTotals = () => { const { one } = S.chat; if (one?.state === 'ready') readTotals(one).then(redraw, () => {}); };
on('level', el => {
  const { chat } = S;
  picksOf().level = el.dataset.id;
  // What was opened by hand was opened against the old level.
  for (const key of chat.folds) if (chat.one && key.startsWith(`${chat.one.id}:`)) chat.folds.delete(key);
  redraw();
});
on('policy', el => {
  const { id: policy, assistant } = el.dataset;
  const { one } = S.chat;
  const p = picksOf();
  // A new chat has nothing to keep it in: every message then says it itself.
  if (!one) { p.ask = policy === 'ask'; redraw(); return undefined; }
  return once('policy', () => setPolicy(one, p, assistant, policy));
});
