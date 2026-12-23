// The menus that choose what a message goes with: the model, tools, skills, data sources, and the
// assistant that answers. The panel for one chat (chat-settings.js) opens the same ones.
import { atEnd, call, closeMenu, esc, go, guard, item, link, listenTo, on, openMenu, paintMenu, redraw, S, search, SEPARATOR, toast } from './kit.js';
import { offerBox, setBox, showDraft } from './box.js';
import { isFirst, isOutside, learn, main, modelsKey, NEW, takesWords } from './chat-state.js';
import { answerer, draftOf, letGo, MOST_SKILLS, picksOf, takeAlong } from './unsent.js';

const TYPING = 250;

// ---------------------------------------------------------------- what can be chosen
/** The project of the chat, or of the assistant a new one starts with; null when there is none. */
export function projectOf() {
  const { one, who } = S.chat;
  return one?.project ?? who.get(main()?.id)?.item?.project ?? null;
}
/** Reads a list once and keeps it: `{items}`, `{fault}`, or nothing while it is on its way. */
export async function listOf(key, read) {
  const s = S.chat;
  const kept = s.lists.get(key);
  if (kept?.items || kept?.reading) return;
  s.lists.set(key, { reading: true });
  const got = await read().then(items => ({ items }), fault => ({ fault }));
  s.lists.set(key, got);
  if (S.chat === s) { redraw(); paintPicker(); paintTools(); }
}
const sourcesKey = () => `sources:${projectOf()}`;
export const models = () => S.chat.lists.get(modelsKey(projectOf()));
export const loadModels = () => listOf(modelsKey(projectOf()), () => call('models.list', projectOf() ? { project: projectOf() } : {}));
/** The models that make pictures; `[]` when CodeMie has none. */
const makersKey = () => `makers:${projectOf() ?? ''}`;
const loadMakers = () => listOf(makersKey(), () => call('models.list', { ...(projectOf() ? { project: projectOf() } : {}), makes: 'images' }));
const loadSources = () => (projectOf() ? listOf(sourcesKey(), () => call('sources.list', { project: projectOf() })) : null);

/** The model the next message goes to, by name; '' when nobody said it yet. */
export function modelName(id = picksOf().model ?? S.chat.one?.model) {
  if (id) return models()?.items?.find(m => m.id === id)?.name ?? id;
  return S.chat.who.get(main()?.id)?.item?.model ?? '';
}
/** The model that answers for `who`, as far as the list of models has it; `chosen`: the one that was
 *  chosen here. */
function modelOf(who, chosen = picksOf().model) {
  if (!who || takesWords(who)) return null;
  const name = chosen ?? (who.id === main()?.id ? S.chat.one?.model : null) ?? S.chat.who.get(who.id)?.item?.model;
  return models()?.items?.find(m => m.id === name || m.name === name) ?? null;
}
/** The model the message in the box goes to, by its name, when it has pictures and that model is known
 *  not to read them; else ''. */
export function sightless() {
  const model = draftOf().files.some(f => f.picture) ? modelOf(answerer()) : null;
  return model?.images === false ? model.name || model.id : '';
}
/** The model that answers for `who`, by its name, when its tools can't be made to wait; else ''. */
export function unasked(who, chosen) {
  const model = isOutside(who) ? null : modelOf(who, chosen);
  return model?.waits === false ? model.name || model.id : '';
}
/** What to say when “Ask before every tool” is on for `who` and such a model answers; else ''. */
export function unkept(who = answerer()) {
  const { one, who: known } = S.chat;
  const { policy } = one?.assistants.find(a => a.id === who?.id) ?? known.get(who?.id)?.item ?? {};
  const model = policy === 'ask' || (picksOf().ask && isFirst(one, who?.id)) ? unasked(who) : '';
  return model && `“Ask before every tool” can’t be kept with ${esc(model)}: its tools run without asking.`;
}
/** Reads the lists that what is on screen needs, once each: after a failure only a menu asks again. */
export function wantLists() {
  if (S.account.state !== 'in') return;
  const { lists, panel } = S.chat;
  if ((panel || picksOf().ask || draftOf().files.some(f => f.picture)) && !lists.has(modelsKey(projectOf()))) loadModels();
  if (panel && !lists.has(makersKey())) loadMakers();
}
const TOOLS = [
  ['web', 'Web search', 'Look things up online', () => S.account.features?.webSearch !== false],
  ['code', 'Run code', 'For tables, charts and calculations', () => S.account.features?.codeInterpreter !== false],
  ['images', 'Make images', 'Draw pictures with an image model', () => S.chat.lists.get(makersKey())?.items?.length > 0],
];
/** The tools this account can turn on for a chat, as `[key, name, what for]`. */
export const tools = () => TOOLS.filter(([, , , has]) => has());

// ---------------------------------------------------------------- one menu with a search
/** The open picker: `{kind, el, q, items, of, fault, box}`; `of`: the search its rows belong to; `box`:
 *  it was opened by a character typed in the message box, `{at, text}`, which goes once something is picked. */
let picker = null;
const turn = guard();
let typing = null;

const both = (op, more, q) => Promise.allSettled([call(op, { scope: 'project', ...q }), call(op, { scope: 'marketplace', ...more, ...q })]).then(all => {
  if (all.every(r => r.status === 'rejected')) throw all[0].reason;
  return [...new Map(all.flatMap(r => r.value?.items ?? []).map(x => [x.id, x])).values()];
});
const matches = (list, q) => list.filter(x => `${x.name} ${x.kind ?? ''}`.toLowerCase().includes(q.toLowerCase()));
const noteOf = (words, isFree) => [words, isFree && 'Its tools run without asking'].filter(Boolean).join(' · ');
/** Each kind: its words, where its rows come from (`read` for the server's search, `here` for a list
 *  that is read whole) and how a row looks. */
const KINDS = {
  skill: {
    label: 'Skills', find: 'Find a skill', none: 'No skill matches.', foot: () => `Up to ${MOST_SKILLS}, for this chat only.`,
    read: q => both('skills.list', {}, q),
    row: s => item(s.name || 'Untitled', 'pick-skill', { ic: 'skill', note: s.about, on: picksOf().skills.some(x => x.id === s.id), many: true, data: { id: s.id, name: s.name || 'Untitled' } }),
  },
  source: {
    label: 'Data sources', find: 'Find a data source', none: 'No data source matches.', foot: () => 'Searched besides the assistant’s own data.',
    here: () => S.chat.lists.get(sourcesKey()), load: loadSources,
    row: s => item(s.name || 'Untitled', 'pick-source', { ic: 'table', note: s.kind, on: picksOf().sources.some(x => x.id === s.id), many: true, data: { id: s.id, name: s.name || 'Untitled' } }),
  },
  assistant: {
    label: 'Assistants', find: 'Which assistant answers?', none: 'No assistant matches.', foot: () => (!S.chat.at.id ? '' : 'It answers this one message.'),
    read: q => both('assistants.list', { sort: 'usage' }, q),
    row: a => item(a.name || 'Untitled', 'pick-assistant', { ic: 'chat', note: a.about, data: { id: a.id, name: a.name || 'Untitled' } }),
  },
  model: {
    label: 'Model', find: 'Find a model', none: 'No model matches.', foot: () => '',
    here: models, load: loadModels,
    first: () => { const set = S.chat.one?.model; return item(set ? 'As this chat is set' : 'The assistant’s own', 'pick-model', { note: noteOf(set ? modelName(set) : S.chat.who.get(main()?.id)?.item?.model, unasked(main(), null)), on: !picksOf().model, data: { id: '' } }) + SEPARATOR; },
    row: m => item(m.name || m.id, 'pick-model', { on: picksOf().model === m.id, note: noteOf(m.default && 'The default', m.waits === false), data: { id: m.id } }),
  },
};
function pickerHtml() {
  const { kind, q } = picker;
  const k = KINDS[kind];
  const got = k.here ? k.here() : picker;
  const items = got?.items && (k.here ? matches(got.items, q.trim()) : got.items);
  const rows = got?.fault ? `<p class="pop-none">${esc(got.fault.title)}. ${link('Try again', 'pick-again')}</p>`
    : !items ? '<p class="pop-none" role="status">Loading…</p>'
      : items.slice(0, 100).map(k.row).join('') || `<p class="pop-none" role="status">${q.trim() ? k.none : 'There is nothing to pick yet.'}</p>`;
  return `${search('find-pick', k.find, q)}<div class="pop-list">${q ? '' : k.first?.() ?? ''}${rows}</div>${k.foot() ? `<p class="pop-foot">${esc(k.foot())}</p>` : ''}`;
}
function paintPicker() {
  if (!picker?.el) return;
  const row = picker.el.contains(document.activeElement) ? document.activeElement : null;
  const { act, id } = row?.dataset ?? {};
  paintMenu(picker.el, pickerHtml());
  // The row under the keyboard is another one now: Return must not pick that.
  if (act && (!row.isConnected || row.dataset.act !== act || row.dataset.id !== id)) picker.el.querySelector('input')?.focus({ preventScroll: true });
}
async function readPicker() {
  const k = KINDS[picker.kind];
  const mine = turn.take();
  if (k.here) { if (k.here()?.fault) S.chat.lists.clear(); k.load(); paintPicker(); return; }
  const q = picker.q.trim();
  picker.fault = null;
  const got = await k.read(q ? { search: q } : {}).then(items => ({ items }), fault => ({ fault }));
  if (!mine() || !picker) return;
  Object.assign(picker, got, { of: q });
  paintPicker();
}
/** Opens the menu of a kind at `anchor`; `box`: a character in the message box opened it. */
export function openPicker(kind, anchor, { box = false, ...opts } = {}) {
  picker = { kind, q: '', items: null, of: null, fault: null, box: box && { ...box, text: draftOf().text }, el: null };
  const mine = picker;
  picker.el = openMenu(anchor, pickerHtml(), { label: KINDS[kind].label, role: 'dialog', width: 340, above: true, ...opts, onClose: () => { if (picker === mine) { picker = null; turn.drop(); clearTimeout(typing); } } });
  if (!mine.el) { picker = null; return; }
  readPicker();
}
on('find-pick', el => {
  if (!picker) return;
  picker.q = el.value;
  clearTimeout(typing);
  if (KINDS[picker.kind].here) { paintPicker(); return; }
  typing = setTimeout(readPicker, TYPING);
});
on('pick-again', () => { if (picker) { picker.el.querySelector('input')?.focus(); readPicker(); } });
/** Picks the first row, of what is typed: rows of an older search are read anew before. */
async function pickFirst() {
  const mine = picker;
  const q = mine.q.trim();
  if (!KINDS[mine.kind].here && mine.of !== q) {
    clearTimeout(typing);
    await readPicker();
    if (picker !== mine || mine.q.trim() !== q || mine.of !== q) return;
  }
  mine.el.querySelector('.pop-list .menu-item')?.click();
}
/** Return in the search picks the first row; called once, when the plugin starts. */
export function startPickers() {
  listenTo('keydown', event => {
    if (!picker || event.key !== 'Enter' || event.isComposing || event.keyCode === 229 || event.target.dataset?.input !== 'find-pick') return;
    event.preventDefault();
    if (!event.repeat) pickFirst();
  });
  atEnd(() => { clearTimeout(typing); turn.drop(); picker = null; });
}

/** The character that opened the picker goes. A message that wasn't taken may have come in front of it
 *  meanwhile, or a starter behind it: it is found by the words on its other side. */
function picked() {
  if (!picker?.box) return false;
  const { at, text: was } = picker.box;
  const { text } = draftOf();
  const [upTo, from, whole] = [was.slice(0, at + 1).trimStart(), was.slice(at).trimEnd(), text.trimEnd()];
  const now = whole.endsWith(from) ? whole.length - from.length : text.startsWith(upTo) ? upTo.length - 1 : -1;
  closeMenu(true);
  if (now >= 0) setBox(text.slice(0, now) + text.slice(now + 1), now);
  return true;
}

on('open-picker', el => openPicker(el.dataset.kind, el, { right: el.dataset.kind === 'model' }));
function flip(list, { id, name, project }) { return list.some(x => x.id === id) ? list.filter(x => x.id !== id) : [...list, { id, name, project }]; }
on('pick-skill', el => {
  const p = picksOf();
  const next = flip(p.skills, el.dataset);
  if (next.length > MOST_SKILLS) { toast(`A message takes up to ${MOST_SKILLS} skills.`); return; }
  p.skills = next;
  if (!picked()) paintPicker();
  redraw();
});
on('pick-source', el => { const p = picksOf(); p.sources = flip(p.sources, { id: el.dataset.id, name: el.dataset.name, project: projectOf() }); paintPicker(); redraw(); });
on('pick-model', el => { picksOf().model = el.dataset.id || null; closeMenu(true); redraw(); });
on('pick-assistant', el => {
  const { id, name } = el.dataset;
  const s = S.chat;
  if (!picked()) closeMenu(true);
  learn(id);
  // While the first message is on its way, the choice is for the one after it.
  if (!s.at.id && draftOf().sending === null) { takeAlong(id, name); showDraft(); go(`chat/${NEW}/${id}`, { replace: true }); return; }
  draftOf().to = id === main()?.id ? null : { id, name };
  redraw();
});
on('new-with', el => { S.chat.narrow = false; letGo(); go(`chat/${NEW}/${el.dataset.id}`); });
on('drop-to', () => { draftOf().to = null; offerBox(); redraw(); });

// ---------------------------------------------------------------- tools
let toolsMenu = null;
const LEVELS = { hidden: 'Hidden', summary: 'Summary', full: 'Full' };
const SET = new Map([[true, 'On in this chat'], [false, 'Off in this chat']]);
const toolsHtml = () => `${tools().map(([key, name, note]) => item(name, 'flip', { note: SET.get(picksOf()[key]) ?? note, on: picksOf()[key] === true, many: true, data: { key } })).join('')}
  <p class="pop-foot">What you leave alone stays as the assistant is set.</p>
  ${SEPARATOR}${item('What it did', 'show-panel', { ic: 'eye', note: LEVELS[picksOf().level ?? S.settings.steps] })}${item('Before a tool runs', 'show-panel', { ic: 'shield', note: 'What it asks you first' })}`;
function paintTools() { if (toolsMenu) paintMenu(toolsMenu, toolsHtml()); }
on('tools-menu', el => { toolsMenu = openMenu(el, toolsHtml(), { label: 'Tools', above: true, width: 280 }); loadMakers(); });
// As the assistant is set, on, off, and so on.
on('flip', el => { const p = picksOf(); const { key } = el.dataset; p[key] = p[key] === null ? true : p[key] ? false : null; paintTools(); redraw(); });
on('tool', el => { picksOf()[el.dataset.key] = { on: true, off: false }[el.value] ?? null; redraw(); });
