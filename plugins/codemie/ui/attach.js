// Files for a message: picked in the system's dialog, dropped on the page, pasted as a picture, or a
// meeting's notes. Connect uploads them; the page keeps their names and CodeMie's tokens.
import { busy, call, esc, Fault, fileIcon, ibtn, icon, kb, on, once, plain, redraw, S, whyOf } from './kit.js';
import { offerBox } from './box.js';
import { noFiles, pageOpen } from './chat-state.js';
import { base64 } from './draft.js';
import { takeFiles } from './doubt.js';
import { draftOf, fillsNow, nowOf, tell, unitOf } from './unsent.js';

export const MOST_FILES = 20;
const MOST_BYTES = 100 * 1_048_576;
/** What `files.paste` takes at most: its text goes through Connect's window. */
const MOST_PASTED = 8 * 1_048_576;
let made = 0;

/** A file in the message box, `{key, name, size, state, message}`: `kept` (here until the message
 *  is sent), `up` (on its way), `ready` (with `file`, its token) or `bad` (it can't go, `message` says why). `again` is the call that uploads
 *  it alone, for as long as that makes sense. */
const chip = (name, size, more) => ({ key: `f-${made += 1}`, name, size, state: 'up', ...more });
/** Adds chips to a draft as far as a message takes them, and says when some are left out. `then` is the doubt
 *  (doubt.js) there was when the user asked for them. */
function add(d, chips, then = d.doubt) {
  const room = Math.max(0, MOST_FILES - d.files.length);
  const taken = chips.slice(0, room);
  if (chips.length > room) tell(`A message takes up to ${MOST_FILES} files. ${chips.length - room === 1 ? 'One was' : `${chips.length - room} were`} left out.`);
  takeFiles(d, taken, then);
  return taken;
}
/** Names the files of these that weren't taken, for who isn't at their message: there each says it itself. */
function tellBad(unit, chips) {
  const { draft: d } = nowOf(unit);
  const bad = chips.filter(c => c.state === 'bad' && [...d.files, ...(d.edit?.before.files ?? [])].includes(c)).map(c => `“${plain(c.name)}”`);
  if (!bad.length || (pageOpen() && unitOf() === nowOf(unit))) return;
  tell(`${bad.slice(0, 3).join(', ')}${bad.length > 3 ? ` and ${bad.length - 3} more` : ''} ${bad.length > 1 ? 'weren’t' : 'wasn’t'} added to your message.`);
}
/** Uploads a unit's chips with one call; each then becomes the file CodeMie made of it, or says what is wrong. */
async function upload(unit, chips, op, args) {
  const s = S.chat;
  redraw();
  try {
    const { files, failed } = await call(op, args);
    const open = [...chips];
    // By name, since a failed one is missing from the list; a name CodeMie changed goes by the order.
    const next = name => { const i = Math.max(0, open.findIndex(c => c.name === name)); return open.splice(i, 1)[0]; };
    for (const f of failed) { const c = next(f.name); if (c) Object.assign(c, { state: 'bad', message: f.message || 'CodeMie didn’t take it.', again: null }); }
    for (const f of files) { const c = next(f.name); if (c) Object.assign(c, { ...f, size: f.size ?? c.size, state: 'ready', again: null }); }
    for (const c of open) Object.assign(c, { state: 'bad', message: 'CodeMie didn’t take it.', again: null });
  } catch (fault) {
    for (const c of chips) Object.assign(c, { state: 'bad', message: whyOf(fault) }, fault.code === 'not_found' && { again: null });
  }
  if (S.chat === s) tellBad(unit, chips);
  redraw();
}

/** Files dropped on the page, as Connect's handles. */
export async function drop(files) {
  const unit = unitOf();
  const taken = add(unit.draft, files.map(f => chip(f.name, f.size, f.size > MOST_BYTES ? { state: 'bad', message: 'It is over 100 MB.' } : { again: ['files.upload', { handles: [f.file] }] })));
  const good = taken.filter(c => c.state === 'up');
  if (good.length) await upload(unit, good, 'files.upload', { handles: good.flatMap(c => c.again[1].handles) }); else redraw();
}
on('file-again', el => {
  const unit = unitOf();
  const c = unit.draft.files.find(f => f.key === el.dataset.key);
  if (c?.state !== 'bad' || !c.again) return undefined;
  c.state = 'up';
  offerBox();
  return upload(unit, [c], ...c.again);
});
on('attach', () => {
  if (picking()) return undefined;
  const s = S.chat;
  const unit = unitOf();
  // Connect chooses and uploads in one call: until it is back the message waits for its files (`isAdding`).
  const adding = { unit, isChange: !!unit.draft.edit, isOff: false, doubt: unit.draft.doubt };
  s.adding = adding;
  return once('attach', async () => {
    try {
      const got = await call('files.pick', {}).catch(fault => ({ fault }));
      // Meanwhile the message may be in another assistant's new chat, or behind a question that is being changed.
      const to = S.chat === s && fillsNow(adding);
      if (!to) return;
      if (got.fault) {
        // None of them came, and Connect doesn't say their names.
        if (got.fault.code !== 'cancelled') tell(`The files you chose weren’t added to your message. ${whyOf(got.fault)}`);
        return;
      }
      const { files, failed } = got;
      tellBad(unit, add(to, [...files.map(f => chip(f.name, f.size, { ...f, state: 'ready' })), ...failed.map(f => chip(f.name, null, { state: 'bad', message: f.message || 'CodeMie didn’t take it.' }))], adding.doubt));
    } finally {
      s.adding = null;
    }
  });
});

const picturesOf = event => [...event.clipboardData?.files ?? []].filter(f => f.type.startsWith('image/'));
/** Whether a paste brings pictures. A copied text wins: a table is copied as both. */
export const hasPictures = event => picturesOf(event).length > 0 && !event.clipboardData.getData('text/plain');
/** Pictures from the clipboard. */
export function paste(event) {
  const pictures = picturesOf(event);
  const unit = unitOf();
  redraw();
  return Promise.all(add(unit.draft, pictures.map(f => chip(f.name || 'Picture.png', f.size, f.size > MOST_PASTED ? { state: 'bad', message: 'A pasted picture can have 8 MB. Drop the file here instead.' } : { from: f })))
    .filter(c => c.state === 'up').map(async c => {
      const { from } = c;
      delete c.from;
      c.again = ['files.paste', { name: c.name, type: from.type, data: base64(new Uint8Array(await from.arrayBuffer())) }];
      await upload(unit, [c], ...c.again);
    }));
}
/** A meeting's notes, `[{name, type, data}]`. The user handed over no file, so they stay in the page until the
 *  message is sent. Whoever answers there takes no files: said at once; another one may take them. `then` as for `add`. */
export function put({ assistant, draft: d }, files, then) {
  add(d, files.map(f => chip(f.name, null, { state: 'kept', again: ['files.paste', f] })), then);
  d.held = !!noFiles(d.to ?? { id: assistant });
}
/** Uploads the kept ones among a message's files, before it is sent; fails when one of them can't go. */
export async function bringUp(files) {
  const s = S.chat;
  for (const c of files.filter(f => f.state === 'kept')) {
    // Another account signed in meanwhile: nothing more of this message goes up.
    if (S.chat !== s) return;
    c.state = 'up';
    redraw();
    try {
      const { files: [file], failed: [bad] } = await call(...c.again);
      const message = bad?.message || 'CodeMie didn’t take the notes';
      Object.assign(c, file ? { ...file, state: 'ready' } : { state: 'bad', message }, { again: null });
      if (!file) throw new Fault('bad', message);
    } finally {
      // Nothing came of it: the next Send tries again.
      if (c.state === 'up') c.state = 'kept';
    }
  }
}

on('drop-file', el => {
  const d = draftOf();
  Object.assign(d, { files: d.files.filter(f => f.key !== el.dataset.key), held: false, trouble: null });
  offerBox();
  redraw();
});

export function chipHtml(f) {
  const name = plain(f.name);
  return `<span class="file ${f.state}">`
    + `${f.state === 'up' ? '<span class="spin"></span>' : icon(f.state === 'bad' ? 'alert' : f.picture ? 'picture' : fileIcon(f.name))}`
    + `<span class="cut">${esc(name || 'File')}<small>${esc(f.state === 'kept' ? 'Uploaded when you send' : f.state === 'up' ? 'Uploading…' : f.state === 'bad' ? f.message : f.size ? kb(f.size) : '')}</small></span>`
    + `${f.state === 'bad' && f.again ? ibtn('refresh', `Upload ${name || 'the file'} again`, 'file-again', { cls: 'sm', data: { key: f.key } }) : ''}`
    + `${ibtn('close', `Remove ${name || 'the file'}`, 'drop-file', { cls: 'sm', data: { key: f.key } })}</span>`;
}
export const picking = () => busy('attach');
