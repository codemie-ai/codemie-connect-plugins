// The menus that choose what a message goes with: the model, tools, skills, data sources, and the
// assistant that answers. The panel for one chat (chat-settings.js) opens the same ones.
import { call, closeMenu, cutWords, esc, face, go, guard, isLast, item, link, on, openMenu, paintMenu, redraw, resting, ROWS, S, search, SEPARATOR, toast, UNSURE } from './kit.js';
import { offerBox, setBox, showDraft } from './box.js';
import { gap, isOutside, learn, main, modelsKey, nameOf, NEW, projectWith, takesWords } from './chat-state.js';
import { paintSides } from './live.js';
import { answerer, asksAll, draftOf, letGo, MOST_SKILLS, MOST_SOURCES, picksOf, takeAlong, tryAnew } from './unsent.js';

const TYPING = 250;

// ---------------------------------------------------------------- what can be chosen
/** The project of the chat, or of the assistant a new one starts with; null when there is none. */
export function projectOf() {
  const { one, who } = S.chat;
  return one?.project ?? projectWith(who.get(main()?.id)?.item);
}
/** Reads a list once and keeps it: `{items}`, `{fault}`, or nothing while it is on its way. */
export async function listOf(key, read) {
  const s = S.chat;
  const kept = s.lists.get(key);
  if (kept?.items || kept?.reading) return;
  s.lists.set(key, { reading: true });
  const got = await read().then(items => ({ items }), fault => ({ fault }));
  s.lists.set(key, got);
  if (S.chat === s) { paintSides(); paintPicker(); paintTools(); }
}
const sourcesKey = () => `sources:${projectOf()}`;
export const models = () => S.chat.lists.get(modelsKey(projectOf()));
const loadModels = () => listOf(modelsKey(projectOf()), () => call('models.list', projectOf() ? { project: projectOf() } : {}));
/** The models that make pictures; `[]` when CodeMie has none. */
const makersKey = () => `makers:${projectOf() ?? ''}`;
const loadMakers = () => listOf(makersKey(), () => call('models.list', { ...(projectOf() ? { project: projectOf() } : {}), makes: 'images' }));
const loadSources = () => (projectOf() ? listOf(sourcesKey(), () => call('sources.list', { project: projectOf() })) : null);

/** The model the next message goes to, by name; '' when nobody said it yet. */
export function modelName(id = picksOf().model ?? S.chat.one?.model) {
  if (id) return models()?.items?.find(m => m.id === id)?.name ?? id;
  return S.chat.who.get(main()?.id)?.item?.model ?? '';
}
/** The model that answers for `who`, as far as the list of models has it: `chosen`, the one that was
 *  chosen here, else the chat's, whoever answers there, else its own. */
function modelOf(who, chosen = picksOf().model) {
  return who && !takesWords(who) ? inList(chosen ?? S.chat.one?.model ?? own(who)?.model) : null;
}
const inList = name => (name && models()?.items?.find(m => m.id === name || m.name === name)) || null;
/** An assistant as read in full: with its own rule and model, whatever this chat has. */
const own = who => S.chat.who.get(who?.id)?.item;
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
const here = who => S.chat.one?.assistants.find(a => a.id === who?.id);
const ruleOf = who => here(who) ?? own(who) ?? {};
/** This chat itself asks before every tool, and for `who` nothing but a model can end that: Connect doesn't send a
 *  message that one would answer whose tools can't wait. It does where the author or the own model of `who`
 *  lets them run already, or the user did. */
export function mustAsk(who) {
  if (!who || !asksAll() || isOutside(who) || S.account.features?.approvals === false) return false;
  const rule = here(who);
  if (rule && !rule.policyLocked && ['smart', 'auto'].includes(rule.policy)) return false;
  return !(own(who)?.policyLocked && own(who).policy === 'auto') && inList(own(who)?.model)?.waits !== false;
}
/** Why `who` can't be made to ask before every tool, as a sentence; '' when it can. */
export function asksLess(who) {
  const name = esc(who.name || nameOf(who.id) || 'This assistant');
  if (isOutside(who)) return `${name} runs outside CodeMie: its tools run without asking.`;
  if (S.account.features?.approvals === false) return 'Your company’s CodeMie can’t hold a tool back: they run without asking.';
  const { policy, policyLocked } = ruleOf(who);
  const isFree = policyLocked && policy === 'auto';
  // What applies is what its model allows, the chat's or its own. For another one nobody knows.
  const isModel = isFree && unasked(who, null);
  if (isFree && !isModel) return `Tools of ${name} run without asking${models()?.items ? ', and that can’t be changed here' : ''}.`;
  const model = unasked(who);
  const isHeld = mustAsk(who);
  if (model) return `“Ask before every tool” can’t be kept with ${esc(model)}${isHeld ? '. Choose another model.' : ': its tools run without asking.'}`;
  // With another model than the chat's its own rule holds again, and in such a chat Connect sees to that.
  const known = !isModel ? ruleOf(who) : (isHeld && own(who)) || {};
  // Its rule is still being read, or couldn't be.
  if (known.policy === undefined) return UNSURE;
  return known.policyLocked && known.policy === 'smart' ? `Tools of ${name} ask before changes only, and that can’t be changed here.` : '';
}
/** The same when `who` is to ask before every tool; else ''. */
export const unkept = (who = answerer()) => (who && (asksAll() || ruleOf(who).policy === 'ask') ? asksLess(who) : '');
/** Reads the lists that what is on screen needs, once each: after a failure only a menu asks again. */
export function wantLists() {
  if (S.account.state !== 'in') return;
  const { at, lists, panel } = S.chat;
  // The one who was to answer proved deleted, and it is another one now.
  if (!at.id && gap()?.state === 'loading') learn(main()?.id);
  if ((panel || asksAll() || draftOf().files.some(f => f.picture)) && !lists.has(modelsKey(projectOf()))) loadModels();
  if ((panel || toolsMenu) && !lists.has(makersKey())) loadMakers();
  // The project may have become known under an open menu: its rows are another list now.
  const k = picker && KINDS[picker.kind];
  if (k?.here && !k.here()) k.load();
}
const TOOLS = [
  ['web', 'Web search', 'Look things up online', () => S.account.features?.webSearch !== false],
  ['code', 'Run code', 'For tables, charts and calculations', () => S.account.features?.codeInterpreter !== false],
  ['images', 'Make images', 'Draw pictures with an image model', () => S.chat.lists.get(makersKey())?.items?.length > 0],
];
/** The tools this account can turn on for a chat, as `[key, name, what for]`. */
export const tools = () => TOOLS.filter(([, , , has]) => has());

// ---------------------------------------------------------------- one menu with a search
/** The open picker: `{kind, el, q, items, lacks, isCut, of, fault, box}`; `lacks`: which half of its rows
 *  couldn't be read; `isCut`: CodeMie has more; `of`: the search its rows belong to; `box`:
 *  it was opened by a character typed in the message box, `{at, text}`, which goes once something is picked. */
let picker = null;
const turn = guard();
const typing = resting();

/** The first ones of the user's projects and of the Marketplace. */
const both = (op, more, q) => Promise.allSettled([call(op, { scope: 'project', ...q }), call(op, { scope: 'marketplace', ...more, ...q })]).then(all => {
  const lost = all.map(r => r.status === 'rejected');
  if (lost[0] && lost[1]) throw all[0].reason;
  return {
    items: [...new Map(all.flatMap(r => r.value?.items ?? []).map(x => [x.id, x])).values()],
    lacks: lost[0] ? 'Your projects' : lost[1] ? 'The Marketplace' : '', isCut: all.some(r => r.value && !isLast(r.value)),
  };
});
const matches = (list, q) => list.filter(x => `${x.name} ${x.kind ?? ''}`.toLowerCase().includes(q.toLowerCase()));
/** What stands under a model's name; `isFree`: its tools can't wait. */
const noteOf = (isFree, ...words) => [...words, isFree && (mustAsk(answerer()) ? 'Not while this chat asks before every tool' : 'Its tools run without asking')].filter(Boolean).join(' · ');
/** The model of the assistant that answers, where the chat has one of its own: it stands first in the list. */
const ownModel = () => (S.chat.one?.model ? inList(own(answerer())?.model) : null);
function modelsHere() {
  const [got, first] = [models(), ownModel()];
  return first ? { ...got, items: [first, ...got.items.filter(m => m !== first)] } : got;
}
/** Each kind: its words, where its rows come from (`read` for the server's search, `here` for a list
 *  that is read whole) and how a row looks. */
const KINDS = {
  skill: {
    label: 'Skills', find: 'Find a skill', none: 'No skill matches.', foot: () => `Up to ${MOST_SKILLS}, for this chat only.`,
    read: q => both('skills.list', {}, q),
    row: s => item(s.name || 'Untitled', 'pick-skill', { ic: 'skill', note: s.about, on: picksOf().skills.some(x => x.id === s.id), many: true, data: { id: s.id, name: s.name || 'Untitled' } }),
  },
  source: {
    label: 'Data sources', find: 'Find a data source', none: 'No data source matches.', foot: () => `Up to ${MOST_SOURCES}, searched besides the assistant’s own data.`,
    here: () => S.chat.lists.get(sourcesKey()), load: loadSources,
    row: s => item(s.name || 'Untitled', 'pick-source', { ic: 'table', note: s.kind, on: picksOf().sources.some(x => x.id === s.id), many: true, data: { id: s.id, name: s.name || 'Untitled' } }),
  },
  assistant: {
    label: 'Assistants', find: 'Which assistant answers?', none: 'No assistant matches.', foot: () => (!S.chat.at.id ? '' : 'It answers this one message.'),
    read: q => both('assistants.list', { sort: 'usage' }, q),
    row: a => item(a.name || 'Untitled', 'pick-assistant', { pic: face(a.name, { size: 's', id: a.id }), note: a.about, data: { id: a.id, name: a.name || 'Untitled' } }),
  },
  /** The “+” of “Recent assistants”: a new chat with any other. */
  begin: {
    label: 'New chat with an assistant', find: 'Find an assistant', none: 'No assistant matches.', foot: () => '',
    read: q => both('assistants.list', { sort: 'usage' }, q),
    row: a => item(a.name || 'Untitled', 'new-with', { pic: face(a.name, { size: 's', id: a.id }), note: a.about, data: { id: a.id } }),
  },
  model: {
    label: 'Model', find: 'Find a model', none: 'No model matches.', foot: () => '',
    here: modelsHere, load: loadModels,
    first: () => {
      const set = S.chat.one?.model;
      return item(set ? 'As this chat is set' : 'The assistant’s own', 'pick-model', { note: noteOf(unasked(main(), null), set ? modelName(set) : own(main())?.model), on: !picksOf().model, data: { id: '' } }) + SEPARATOR;
    },
    row: m => item(m.name || m.id, 'pick-model', { on: picksOf().model === m.id, note: noteOf(m.waits === false, m === ownModel() && 'The assistant’s own', m.default && 'The default'), data: { id: m.id } }),
  },
};
function pickerHtml() {
  const { kind, q } = picker;
  const k = KINDS[kind];
  const got = k.here ? k.here() : picker;
  const items = got?.items && (k.here ? matches(got.items, q.trim()) : got.items);
  const rows = got?.fault ? `<p class="pop-none">${esc(got.fault.title)}. ${link('Try again', 'pick-again')}</p>`
    : !items ? '<p class="pop-none" role="status">Loading…</p>'
      : items.slice(0, ROWS).map(k.row).join('') || `<p class="pop-none" role="status">${q.trim() ? k.none : 'There is nothing to pick yet.'}</p>`;
  const lacks = items && !got.fault && got.lacks ? `<p class="pop-none">${got.lacks} couldn’t be read. ${link('Try again', 'pick-again')}</p>` : '';
  const foot = [k.foot(), items && (got.isCut || items.length > ROWS) && cutWords(q.trim())].filter(Boolean).join(' ');
  return `${search('find-pick', k.find, q)}<div class="pop-list">${q ? '' : k.first?.() ?? ''}${rows}${lacks}</div>${foot ? `<p class="pop-foot">${esc(foot)}</p>` : ''}`;
}
function paintPicker() { if (picker?.el) paintMenu(picker.el, pickerHtml()); }
async function readPicker() {
  const k = KINDS[picker.kind];
  const mine = turn.take();
  if (k.here) { if (k.here()?.fault) S.chat.lists.clear(); k.load(); paintPicker(); return; }
  const q = picker.q.trim();
  Object.assign(picker, { fault: null, of: null });
  const got = await k.read(q ? { search: q } : {}).catch(fault => ({ fault }));
  if (!mine() || !picker) return;
  Object.assign(picker, got, { of: q });
  paintPicker();
}
/** Opens the menu of a kind at `anchor`; `box`: a character in the message box opened it. */
export function openPicker(kind, anchor, { box = false, ...opts } = {}) {
  picker = { kind, q: '', items: null, of: null, fault: null, box: box && { ...box, text: draftOf().text }, el: null };
  const mine = picker;
  picker.el = openMenu(anchor, pickerHtml(), {
    label: KINDS[kind].label, role: 'dialog', width: 340, above: true, ...opts,
    onClose: () => { if (picker === mine) { picker = null; turn.drop(); typing.drop(); } },
    find: { state: found, now: typing.now, any: !!box },
  });
  if (!mine.el) { picker = null; return; }
  readPicker();
}
on('find-pick', el => {
  if (!picker) return;
  picker.q = el.value;
  typing.drop();
  if (KINDS[picker.kind].here) { paintPicker(); return; }
  typing.set(readPicker, TYPING);
});
on('pick-again', () => { if (picker) { picker.el.querySelector('input')?.focus(); readPicker(); } });
/** Whether the rows are the ones of what is typed, for `openMenu`. */
function found() {
  const k = KINDS[picker.kind];
  const got = k.here ? k.here() : picker;
  if (k.here ? !got?.items && !got?.fault : got.of !== got.q.trim()) return 'looking';
  return got.fault ? 'failed' : '';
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

on('open-picker', el => openPicker(el.dataset.kind, el, { right: el.dataset.kind === 'model', above: el.dataset.kind !== 'begin' }));
function flip(list, { id, name, project }) { return list.some(x => x.id === id) ? list.filter(x => x.id !== id) : [...list, { id, name, project }]; }
on('pick-skill', el => {
  const p = picksOf();
  const next = flip(p.skills, el.dataset);
  if (next.length > MOST_SKILLS) { toast(`A message takes up to ${MOST_SKILLS} skills.`); return; }
  p.skills = next;
  if (!picked()) paintPicker();
  redraw();
});
on('pick-source', el => {
  const p = picksOf();
  const next = flip(p.sources, { id: el.dataset.id, name: el.dataset.name, project: projectOf() });
  if (next.length > MOST_SOURCES) { toast(`A message takes up to ${MOST_SOURCES} data sources.`); return; }
  p.sources = next;
  paintPicker();
  redraw();
});
on('pick-model', el => { picksOf().model = el.dataset.id || null; tryAnew(); closeMenu(true); redraw(); });
on('pick-assistant', el => {
  const { id, name } = el.dataset;
  const s = S.chat;
  if (!picked()) closeMenu(true);
  learn(id);
  // While the first message is on its way, the choice is for the one after it.
  if (!s.at.id && !draftOf().sending) { takeAlong(id, name); showDraft(); go(`chat/${NEW}/${id}`, { replace: true }); return; }
  draftOf().to = id === main()?.id ? null : { id, name };
  redraw();
});
on('new-with', el => { closeMenu(); S.chat.narrow = false; letGo(); go(`chat/${NEW}/${el.dataset.id}`); });
on('drop-to', () => { draftOf().to = null; offerBox(); redraw(); });

// ---------------------------------------------------------------- tools
let toolsMenu = null;
const LEVELS = { hidden: 'Hidden', summary: 'Summary', full: 'Full' };
const SET = new Map([[true, 'On in this chat'], [false, 'Off in this chat']]);
const toolsHtml = () => `${tools().map(([key, name, note]) => item(name, 'flip', { note: SET.get(picksOf()[key]) ?? note, on: picksOf()[key] === true, many: true, data: { key } })).join('')}
  <p class="pop-foot">What you leave alone stays as the assistant is set.</p>
  ${SEPARATOR}${item('What it did', 'show-panel', { ic: 'eye', note: LEVELS[picksOf().level ?? S.settings.steps] })}${item('Before a tool runs', 'show-panel', { ic: 'shield', note: 'Whether it asks you first' })}`;
function paintTools() { if (toolsMenu) paintMenu(toolsMenu, toolsHtml()); }
on('tools-menu', el => { toolsMenu = openMenu(el, toolsHtml(), { label: 'Tools', above: true, width: 280, onClose: () => { toolsMenu = null; } }); loadMakers(); });
// As the assistant is set, on, off, and so on.
on('flip', el => { const p = picksOf(); const { key } = el.dataset; p[key] = p[key] === null ? true : p[key] ? false : null; paintTools(); redraw(); });
on('tool', el => { picksOf()[el.dataset.key] = { on: true, off: false }[el.value] ?? null; redraw(); });
