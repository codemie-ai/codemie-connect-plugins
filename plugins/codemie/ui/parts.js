// The small pieces of the plugin's pages, as HTML: every text they are given is escaped here.
// Pure functions, no DOM. An action is `data-act="name"`, answered by `on('name', …)` in kit.js.
import { icon } from './icons.js';

export { icon };

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
/** Text as HTML, for an element's content and for a quoted attribute. This one is for what the page reads back as
 *  it is: a `data-…` value, a field's value, an address. */
export const exact = v => String(v ?? '').replace(/[&<>"']/g, c => ESCAPES[c]);
/** The same for every text the user reads, whoever wrote it: nothing in it hides, or turns around the words
 *  after it (`prose`). A name stands in the page's own sentences. */
export const esc = v => exact(prose(v));

const coded = c => `\\u{${c.codePointAt(0).toString(16)}}`;
/** What nobody sees; the last four are signs that no font draws. */
const UNSEEN = /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}\ufffc\u{110b1}\u{11d45}\u{11d97}]/gu;
/** England, Scotland and Wales have a flag made of such characters. */
const RUNS = /\u{1f3f4}\u{e0067}\u{e0062}(?:\u{e0065}\u{e006e}\u{e0067}|\u{e0073}\u{e0063}\u{e0074}|\u{e0077}\u{e006c}\u{e0073})\u{e007f}|\p{Default_Ignorable_Code_Point}+/gu;
const TURNS = /[\u202a-\u202e\u2066-\u2069\u{e0000}-\u{e007f}]/u;
/** In a name also the empty braille letter; a longer text may have a picture made of such letters. */
const IN_NAME = new RegExp(`${UNSEEN.source}|\\u2800`, 'gu');
/** What says whether an emoji is drawn as a picture or as a sign. */
const isStyle = c => c === '\ufe0e' || c === '\ufe0f';
const EMOJI = /\p{Extended_Pictographic}$/u;
/** Whether such a one, at `at`, follows an emoji or stands in a key (1️⃣). Anywhere else it shows nothing. */
const styles = (all, at) => isStyle(all[at]) && (EMOJI.test(all.slice(Math.max(0, at - 2), at)) || (/[0-9#*]/.test(all[at - 1] ?? '') && all[at + 1] === '\u20e3'));
/** A name that somebody else wrote, as text: characters nobody sees, or that turn what follows them
 *  around, become codes (`\u{202e}`), as in Connect's own dialogs. */
export const plain = v => String(v ?? '').replace(IN_NAME, (c, at, all) => (styles(all, at) ? c : coded(c)));
/** Scripts in which U+200C keeps two letters apart, or U+200D joins them. */
const JOINING = ['Arabic', 'Syriac', 'Devanagari', 'Bengali', 'Gurmukhi', 'Gujarati', 'Oriya', 'Tamil', 'Telugu', 'Kannada', 'Malayalam', 'Sinhala', 'Khmer', 'Myanmar'];
/** Two letters of one of them; a sign above or below a letter counts as one. */
const LETTERS = new RegExp(`^(?:${JOINING.map(script => `(?:(?=[\\p{L}\\p{M}])(?!\\p{Default_Ignorable_Code_Point})\\p{Script_Extensions=${script}}){2}`).join('|')})$`, 'u');
const EMOJI_END = /(?:(?=\p{Extended_Pictographic})\p{Emoji_Presentation}|\p{Extended_Pictographic}[\ufe0f\p{Emoji_Modifier}])$/u;
const EMOJI_START = /^\p{Extended_Pictographic}/u;
/** Whether the character at `at`, which nobody sees, belongs to what is written on both sides of it: to two
 *  letters or, U+200D, to two parts of an emoji. Next to anything else, such as a command's letters, it doesn't. */
function joins(all, at) {
  const c = all[at];
  if (c !== '\u200c' && c !== '\u200d') return false;
  const [before, after] = [all.slice(Math.max(0, at - 4), at), all.slice(at + 1, at + 3)];
  return LETTERS.test(([...before].at(-1) ?? '') + ([...after][0] ?? '')) || (c === '\u200d' && EMOJI_END.test(before) && EMOJI_START.test(after));
}
/** The same for a longer text, such as code, a file or a tool's answer: its lines and tabs stay, and what joins
 *  the letters of some scripts and the parts of an emoji. */
export const plainText = v => String(v ?? '').replace(UNSEEN, (c, at, all) => ('\n\t\r'.includes(c) || joins(all, at) || styles(all, at) ? c : coded(c)));
/** The same for running text: only what turns it around, the characters that nobody but a machine can read, and
 *  what follows two others that nobody sees: a long run of them is a hidden text. What joins the letters of some
 *  scripts and the parts of an emoji stays, as do the marks of text from right to left, and three flags. */
export const prose = v => String(v ?? '').replace(RUNS, run => (run.startsWith('\u{1f3f4}') ? run : [...run].map((c, i) => (i > 1 || TURNS.test(c) ? coded(c) : c)).join('')));

/** Whether something can be an id of CodeMie's, wherever it comes from. */
export const isId = v => /^[A-Za-z0-9_-]{1,128}$/.test(v ?? '');

/** `data-…` attributes; a value of null or undefined leaves its attribute out. */
export const data = o => Object.entries(o).map(([k, v]) => (v === null || v === undefined ? '' : ` data-${k}="${exact(v)}"`)).join('');

/** A button that is off for now: it keeps the focus (`disabled` would drop it), and kit.js ignores it. */
const off = disabled => (disabled ? ' aria-disabled="true"' : '');
/** What a button opens: a `menu` or a `dialog`. */
const popup = opens => (opens ? ` aria-haspopup="${opens}"` : '');
/** A button. `ic` goes before its words and `end` after them, both icons; `title` says more, `data` are its
 *  `data-…` values, `opens` is what it opens. */
export const btn = (label, act, { ic, end, cls = '', data: d = {}, title, says, opens, disabled } = {}) =>
  `<button type="button" class="btn${cls ? ` ${cls}` : ''}" data-act="${act}"${data(d)}${title ? ` title="${esc(title)}"` : ''}${says ? ` aria-label="${esc(says)}"` : ''}${popup(opens)}${off(disabled)}>${ic ? icon(ic) : ''}<span>${esc(label)}</span>${end ? icon(end) : ''}</button>`;
/** A button that is an icon: `label` is what it says to a screen reader and on hover. `on` makes it a toggle. */
export const ibtn = (ic, label, act, { cls = '', data: d = {}, on, opens, disabled } = {}) =>
  `<button type="button" class="icon-btn${cls ? ` ${cls}` : ''}${on ? ' on' : ''}" data-act="${act}"${data(d)}`
    + ` title="${esc(label)}" aria-label="${esc(label)}"${popup(opens)}${on === undefined ? '' : ` aria-pressed="${!!on}"`}${off(disabled)}>${icon(ic)}</button>`;
/** An icon button that opens a menu. */
export const more = (label, act, opts = {}) => ibtn('dots', label, act, { ...opts, opens: 'menu' });
/** Words that act like a link inside the plugin. */
export const link = (label, act, d = {}, cls = '') => `<button type="button" class="link${cls ? ` ${cls}` : ''}" data-act="${act}"${data(d)}>${esc(label)}</button>`;
/** A row of a menu. `pic` is HTML in the place of the icon; `note` is a second, smaller line; `on` ticks it, one of several or, with `many`,
 *  any of them; `href` makes it a web address. */
export const item = (label, act, { ic, pic, data: d = {}, note, on, many, danger, href } = {}) => {
  const inner = `${pic ?? (ic ? icon(ic) : '')}<span class="mi-text"><span>${esc(label)}</span>${note ? `<small>${esc(note)}</small>` : ''}</span>${on ? icon('check') : ''}`;
  const cls = `menu-item${danger ? ' danger' : ''}`;
  if (href) return `<a class="${cls}" role="menuitem" href="${exact(href)}">${inner}</a>`;
  return `<button type="button" class="${cls}" ${on === undefined ? 'role="menuitem"' : `role="menuitem${many ? 'checkbox' : 'radio'}" aria-checked="${!!on}"`} data-act="${act}"${data(d)}>${inner}</button>`;
};
export const SEPARATOR = '<div class="menu-sep" role="separator"></div>';

/** A small label; `tone`: ok, warn, bad or acc. */
export const tag = (text, tone = '', ic) => `<span class="tag${tone ? ` ${tone}` : ''}">${ic ? icon(ic) : ''}${esc(text)}</span>`;
/** A figure with an icon; nothing when the figure isn't known. */
export const stat = (ic, n, what) => (n === null || n === undefined ? '' : `<span class="stat" title="${esc(what)}">${icon(ic)}<span class="sr">${esc(what)}: </span>${esc(compact(n))}</span>`);

/** One of six colours, the same for the same text. */
const hue = text => { let h = 0; for (const c of String(text ?? '')) h = (h * 31 + c.codePointAt(0)) % 9973; return h % 6 + 1; };
/** The first letters of a name's first two words. */
const initials = name => String(name ?? '').split(/[^\p{L}\p{N}]+/u).filter(Boolean).slice(0, 2).map(w => [...w][0].toUpperCase()).join('') || '?';
/** A square (an assistant, by its `id`) or, with `round`, a circle (a person) with the initials. `size`: s, m
 *  or l. An assistant's icon comes over the initials once it is there: pictures.js. */
export const face = (name, { size = 'm', round, id } = {}) => `<span class="face ${size} h${hue(id ?? name)}${round ? ' round' : ''}"${data({ icon: id })} aria-hidden="true">${esc(initials(name))}</span>`;
/** The same square with an icon. */
export const mark = (ic, size = 'm') => `<span class="face ${size} plain" aria-hidden="true">${icon(ic)}</span>`;

/** A page of the plugin around its content (`full`: it fills the frame and scrolls inside itself). */
export const frame = (html, { full } = {}) => `<section class="cmx ${full ? 'full' : 'page'}">${html}</section>`;
/** A page's title and what it is for. The title takes the keyboard's focus when the page changes, unless
 *  the keyboard `stays` where it is. */
export const heading = (title, intro, actions = '', { stays = false } = {}) => `<header class="page-head"><div class="grow"><h1${stays ? '' : ' tabindex="-1"'}>${esc(title)}</h1><p>${esc(intro)}</p></div>${actions}</header>`;
/** A framed part of a page; `html` is HTML. */
export const panel = (title, html, action = '') => `<section class="panel"><div class="panel-head"><h2>${esc(title)}</h2>${action}</div>${html}</section>`;

/** Rows of a name and its value; one that isn't known has no row. */
export const facts = (rows, cls = '') => `<dl class="facts${cls ? ` ${cls}` : ''}">${rows.filter(([, v]) => v !== null && v !== undefined && v !== '').map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>`;
/** The way back from a page that was opened out of another: that one's name and its route. */
export const back = (label, to) => `<div>${btn(label, 'go', { ic: 'chevron-left', cls: 'ghost sm', data: { to } })}</div>`;

/** A page or part with nothing to show: what, why, and what to do (`actions` is HTML). `isGate`: it stands
 *  for the whole page, and the keyboard goes on from it. */
export const blank = (ic, title, text, actions = '', { isGate = false } = {}) =>
  `<div class="blank${isGate ? ' gate" tabindex="-1' : ''}"><span class="blank-ic">${icon(ic)}</span><b>${esc(title)}</b>${text ? `<p>${esc(text)}</p>` : ''}${actions ? `<div class="blank-act">${actions}</div>` : ''}</div>`;
export const waiting = text => `<div class="blank" role="status"><span class="spin"></span><p>${esc(text)}</p></div>`;
/** A framed remark; `html` is HTML. `tone`: info or warn. */
export const note = (tone, ic, html) => `<div class="note ${tone}">${icon(ic)}<div>${html}</div></div>`;

/** A select: `options` are `[value, label]`. A change runs `act` with the select. */
export const pick = (act, label, options, value, d = {}) =>
  `<span class="pick"><select data-act="${act}"${data(d)} aria-label="${esc(label)}">${options.map(([v, text]) => `<option value="${exact(v)}"${v === value ? ' selected' : ''}>${esc(text)}</option>`).join('')}</select>${icon('chevron-down')}</span>`;
/** A search box: each change runs `act` (`data-input`). Connect takes 300 characters and refuses more. */
export const search = (act, label, value, d = {}) =>
  `<label class="search-box">${icon('search')}<input class="field" type="search" placeholder="${esc(label)}" aria-label="${esc(label)}" value="${exact(value)}" data-input="${act}"${data(d)}`
    + ' maxlength="300" dir="auto" autocomplete="off" spellcheck="false"></label>';
/** A menu's list shows so many rows. */
export const ROWS = 100;
/** What a list says that has more than it shows; `q`: what is searched for already. */
export const cutWords = q => (q ? 'Type more of the name to find others.' : 'Search to see more.');
/** So many a page of the server's lists has. */
const PAGE = 24;
/** Whether an answer of such a list is the last page. How many there are the server may leave out: then a page
 *  that isn't full is the last one. */
export const isLast = ({ items, page, pages }) => (typeof pages === 'number' ? page + 1 >= pages : items.length < PAGE);
/** Tabs: `list` holds `[id, label, count?]`. A click runs `act` with `data-id`. What the chosen one shows goes
 *  into `tabPanel`. */
export const tabs = (act, label, list, value, d = {}) =>
  `<div class="tabs" role="tablist" aria-label="${esc(label)}">`
    + `${list.map(([id, text, n]) => `<button type="button" class="tab" role="tab" id="cm-${act}-${id}"`
      + ` aria-selected="${id === value}"${id === value ? ` aria-controls="cm-${act}-panel"` : ''}`
      + ` tabindex="${id === value ? 0 : -1}" data-act="${act}"${data({ ...d, id })}>`
      + `${esc(text)}${n === null || n === undefined ? '' : `<span class="n">${esc(compact(n))}</span>`}</button>`).join('')}</div>`;

export const tabPanel = (act, value, html) => `<div class="tab-panel" role="tabpanel" id="cm-${act}-panel" aria-labelledby="cm-${act}-${value}">${html}</div>`;

// ---------------------------------------------------------------- figures and names
const short = (n, unit) => `${n.toFixed(1).replace(/\.0$/, '')}${unit}`;
/** 950, 1.5K, 24K, 3.1M. What would round to a thousand is one of the next unit. */
export const compact = n => (n >= 999.95e9 ? short(n / 1e12, 'T') : n >= 999.95e6 ? short(n / 1e9, 'B') : n >= 999_500 ? short(n / 1e6, 'M') : n >= 1e4 ? `${Math.round(n / 1e3)}K` : n >= 1e3 ? short(n / 1e3, 'K') : String(Math.round(n)));
/** 12 400. */
export const num = n => String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g, ' ');
export const kb = n => (n >= 1023.5 * 1024 ? `${(n / 1_048_576).toFixed(1)} MB` : n >= 1024 ? `${Math.round(n / 1024)} KB` : `${n} B`);
/** What is said of an assistant whose `policy` is null. */
export const UNSURE = 'Connect doesn’t know yet whether its tools wait. It checks before each message.';
/** Money: $12.40, $1 234.50, and “under $0.01” for less. */
export const usd = n => (n > 0 && n < 0.01 ? 'under $0.01' : `$${n.toFixed(2).replace(/\d+(?=\.)/, whole => num(Number(whole)))}`);
const pad = n => String(n).padStart(2, '0');
/** The time of a moment on this Mac's clock, as 14:20; '' for none. */
export const clock = at => { const d = new Date(at ?? NaN); return Number.isNaN(d.getTime()) ? '' : `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
/** How long something took: 4.2 s, 38 s, 2 min 5 s, 42 min, 1 h 5 min. */
export function took(seconds) {
  if (seconds < 10) return `${Math.round(seconds * 10) / 10} s`;
  const s = Math.round(seconds);
  if (s < 60) return `${s} s`;
  if (s < 600) return `${Math.floor(s / 60)} min${s % 60 ? ` ${s % 60} s` : ''}`;
  const min = Math.round(s / 60);
  return min < 60 ? `${min} min` : `${num(Math.floor(min / 60))} h${min % 60 ? ` ${min % 60} min` : ''}`;
}
/** “1 file”, “3 files”. */
export const count = (n, one, many = `${one}s`) => `${num(n)} ${n === 1 ? one : many}`;
const KINDS = [[/\.(sh|py|js|mjs|ts|rb|go|sql|json|ya?ml|toml|html|css)$/i, 'file-code'], [/\.(csv|tsv|xlsx?)$/i, 'table'], [/\.(png|jpe?g|gif|webp|svg)$/i, 'picture']];
export const fileIcon = name => KINDS.find(([ends]) => ends.test(String(name)))?.[1] ?? 'file';
/** A file of a message as a button: a picture opens, any other is saved. `isOwn`: CodeMie says that it
 *  belongs there and what it is called; else only the text around it does, and the button says that it is
 *  a file, whatever its name asks for. */
export function fileButton({ file, name, picture, size }, { isOwn = true } = {}) {
  const said = plain(name) || 'File';
  // One that is still on its way to CodeMie has no number there yet.
  const act = file ? ` data-act="file"${data({ file, name: said, picture: picture ? 'true' : null })} title="${picture ? 'Open' : 'Save'} ${esc(said)}"` : ' aria-disabled="true"';
  return `<button type="button" class="file"${act}>`
    + `${icon(picture ? 'picture' : fileIcon(name))}<span>${esc(isOwn || !name ? said : `File: ${said}`)}</span>${size ? `<small>${esc(kb(size))}</small>` : ''}</button>`;
}
