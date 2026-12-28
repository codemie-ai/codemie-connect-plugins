// The panel for one chat: who answers and what its tools ask first, the model, skills and data, how
// much of the steps is shown, the folder and what the chat has used. The pickers are the message
// box's own (pickers.js); what is chosen here goes with every message of this chat.
import { btn, closeMenu, data, esc, exact, face, facts, handOn, ibtn, link, num, on, once, pick, redraw, S, UNSURE, usd, whyOf } from './kit.js';
import { offerBox } from './box.js';
import { gap, learn, main, nameOf, takesWords } from './chat-state.js';
import { holdSight, paintSides } from './live.js';
import { asksLess, modelName, mustAsk, projectOf, tools, unasked, unkept } from './pickers.js';
import { readOne, readTotals, setPolicy } from './talk.js';
import { asksAll, draftOf, hereKey, picksOf, tryAnew } from './unsent.js';

const POLICIES = [['ask', 'Ask before every tool', 'You see each call first'], ['smart', 'Ask before changes', 'Looking things up runs on its own'], ['auto', 'Never ask', 'For an assistant you trust in this chat']];
const SETS = [['', 'Assistant’s own'], ['on', 'On'], ['off', 'Off']];
const LEVELS = [['hidden', 'Hidden', 'Only the answer'], ['summary', 'Summary', 'One line that opens'], ['full', 'Full', 'Every step of the newest answers']];

/** One of several, as buttons: `list` holds `[id, label, what it means]`. */
const choose = (label, act, list, value, { d = {}, off = [] } = {}) => `<div class="policy" role="group" aria-label="${esc(label)}">${list.map(([id, title, words]) =>
  `<button type="button" data-act="${act}"${data({ ...d, id })} aria-pressed="${id === value}"${off.includes(id) ? ' aria-disabled="true"' : ''}><span>${esc(title)}</span><small>${esc(words)}</small></button>`).join('')}</div>`;
const part = (title, html) => `<section><h3>${title}</h3>${html}</section>`;

const isUnsure = a => a?.policy === null;
const whoHtml = ({ id, name }) => `<button type="button" class="who" data-act="go" data-to="assistants/${exact(id)}">${face(name, { size: 's', id })}<span class="cut">${esc(name || 'Assistant')}</span></button>`;
/** What stands there while no rule is known: nobody is chosen, or it is being read, or that failed. */
function gapHtml(who) {
  const { state, fault } = gap() ?? {};
  const words = !state ? 'Choose an assistant first.' : state === 'loading' ? 'Loading…' : state === 'out' ? 'Sign in to see what its tools ask.'
    : fault.code === 'not_found' ? `This ${S.chat.at.id ? 'chat' : 'assistant'} is gone.` : `${esc(whyOf(fault))} ${link('Try again', 'who-again')}`;
  return `${who ? whoHtml({ id: who.id, name: who.name || nameOf(who.id) }) : ''}<p${state ? ' role="status"' : ''}>${words}</p>`;
}
/** What an assistant asks before its tools run. */
function policyHtml(a, isNew) {
  const who = whoHtml(a);
  const say = words => (words ? `<p>${words}</p>` : '');
  if (a.policyLocked || S.account.features?.approvals === false) return who + say(asksLess(a) || (isUnsure(a) ? UNSURE : 'Ask before every tool. That can’t be changed here.'));
  // A new chat can only ask for more than the assistant does by itself, and only before its first message goes.
  const isGone = isNew && !!draftOf().sending;
  const isAsked = isNew && asksAll();
  // What is chosen stays pressed with a model whose tools can't wait: it counts again with another one.
  const model = a.policy !== 'auto' && unasked(a);
  const free = unkept(a) || (model && `With ${esc(model)} its tools run without asking, whatever is chosen here.`);
  const off = isNew ? POLICIES.filter(([id]) => isGone || (id !== 'ask' && id !== a.policy)) : [];
  return `${who}${choose(`Before ${a.name || 'the assistant'} uses a tool`, 'policy', POLICIES, isAsked || (isUnsure(a) && asksAll()) ? 'ask' : a.policy, { d: { assistant: a.id }, off: off.map(([id]) => id) })}
    ${say(off.length && `${isGone ? 'These' : off.length > 1 ? 'The others' : `“${off[0][1]}”`} can be chosen once the chat has begun.`)}`
    + `${say([free || (isUnsure(a) && UNSURE), isUnsure(a) && isAsked && 'Press “Ask before every tool” again to take it back.'].filter(Boolean).join(' '))}`;
}
/** What is chosen of a kind. Its place stays when nothing is, or the button after it would become another one. */
const chosen = (list, kind) => `<div class="slot">`
  + `${list.length ? `<ul class="chosen">${list.map(x => `<li><span class="cut grow">${esc(x.name)}</span>`
    + `${ibtn('close', `Remove ${x.name}`, 'unpick', { cls: 'sm', data: { id: x.id, kind } })}</li>`).join('')}</ul>` : ''}</div>`;
const add = (label, kind, disabled) => btn(label, 'open-picker', { ic: 'plus', cls: 'sm', data: { kind }, opens: 'dialog', disabled });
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
    ${part('Before a tool runs', people.map(a => policyHtml(a, isNew)).join('') || gapHtml(first))}
    ${own(part('Model', `${btn(modelName() || 'The assistant’s own', 'open-picker', { cls: 'sm wide', data: { kind: 'model' }, opens: 'dialog', end: 'chevron-down' })}`
      + `${unasked(first) && !mustAsk(first) ? '<p>Its tools run without asking.</p>' : ''}`
      + `${p.model && full?.model ? `<p>${esc(full.name)} uses ${esc(full.model)} by itself.</p>` : ''}`))}
    ${own(part('Skills', chosen(p.skills, 'skill') + add(p.skills.length ? 'Add another' : 'Add a skill', 'skill')))}
    ${part('Data sources', `${chosen(p.sources, 'source')}${add(p.sources.length ? 'Add another' : 'Add a source', 'source', !project)}${full?.sources?.length ? `<p>Always on: ${esc(full.sources.map(s => s.name).join(', '))}</p>` : ''}`)}
    ${own(part('Tools', tools().map(tool).join('')))}
    ${part('What it did before it answered', hides ? '<p>The author of this assistant hides its steps. A tool that needs your OK is still shown.</p>' : choose('What it did before it answered', 'level', LEVELS, p.level ?? S.settings.steps))}
    ${one ? part('Folder', `${btn(one.folder || 'No folder', 'folder-menu', { ic: 'folder', cls: 'sm wide', data: { id: one.id } })}`) : ''}
    ${full?.helpers?.length ? part('Assistants it can ask', `<div class="chips">`
      + `${full.helpers.map(h => `<button type="button" class="chip" data-act="go" data-to="assistants/${exact(h.id)}">`
        + `${face(h.name, { size: 's', id: h.id })}<span>${esc(h.name || 'Untitled')}</span></button>`).join('')}</div>`) : ''}
    ${one ? part('Used so far', totalsHtml(one.totals)) : ''}</aside>`;
}

on('toggle-panel', () => {
  holdSight();
  S.chat.panel = !S.chat.panel;
  // Its own Close button goes with it.
  if (S.chat.panel) { learn(main()?.id); freshTotals(); } else document.querySelector('.cmx .head-acts [data-act=toggle-panel]')?.focus({ preventScroll: true });
  redraw();
});
// The link goes: the keyboard goes on in the message box.
on('who-again', async () => {
  const { one } = S.chat;
  offerBox();
  if (one) await readOne(one);
  const reading = learn(main()?.id);
  redraw();
  return reading;
});
on('show-panel', () => { closeMenu(); holdSight(); S.chat.panel = true; learn(main()?.id); freshTotals(); redraw(); });
const freshTotals = () => { const { one } = S.chat; if (one?.state === 'ready') readTotals(one).then(paintSides, () => {}); };
on('unpick', el => {
  const { kind, id } = el.dataset;
  const p = picksOf();
  // Not to the next one's Remove, which a second Return would press.
  handOn(el, () => document.querySelector(`.config [data-act=open-picker][data-kind=${kind}]`));
  p[`${kind}s`] = p[`${kind}s`].filter(x => x.id !== id);
  redraw();
});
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
  tryAnew();
  // Where nobody knows what applies no other button is on, so the same one takes it back.
  if (!one) { p.ask = policy === 'ask' && !(p.ask && isUnsure(S.chat.who.get(assistant)?.item)); redraw(); return undefined; }
  return once('policy', () => setPolicy(one, assistant, policy));
});
