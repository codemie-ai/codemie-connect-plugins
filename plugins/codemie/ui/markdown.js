// Markdown to a fixed set of elements. The text is somebody else's: it is escaped piece by piece,
// HTML in it is text, a link is `https:` or it is no link, a picture from another site is a link to it,
// and characters nobody sees show as codes (parts.js). One pass over a line finds what pairs with what, so the time grows with the length of
// the text whatever it holds; nesting stops at a depth.
import { esc, exact, fileButton, icon, plain, plainText, prose } from './parts.js';

const DEPTH = 8;
/** The longest address of a link; a longer one stays text. */
const ADDRESS = 2000;
const TOKEN = /^(?!\/)[A-Za-z0-9+/=._~-]{1,4096}$/;
const FILE = 'sandbox:/v1/files/';

/** Safe HTML for `text`. `files` are the answer's `File`s, for their names and kinds: a link to one
 *  is a button `data-act="file"` with `data-file`, `data-name` and, for a picture, `data-picture`.
 *  `diagram(code)` gives the HTML of a Mermaid block; without it, that is code like any other. */
export function md(text, { files = [], diagram } = {}) {
  const known = Object.assign(new Map((files ?? []).map(f => [f.file, f])), { diagram });
  return blocks(String(text ?? '').split(LINE), known, 0).join('');
}
const LINE = /\r\n?|\n/;

/**
 * For a text that grows at its end: `const read = growing(); read(text)` gives `{past, now}`, where
 * `past` are the finished blocks, each one element that never changes again, and `now` is the rest.
 * `past` in one string and `now` after it are `md(text)`. Only what follows `past` is parsed.
 */
export function growing() {
  let past = [];
  let at = 0;
  return text => {
    if (text.length < at) { past = []; at = 0; }
    const tail = text.slice(at);
    const lines = tail.split(LINE);
    const starts = [];
    const out = blocks(lines, new Map(), 0, false, starts);
    // Where a block begins is certain once its first two lines are there: the second may still make
    // a table of them, and that would end the paragraph before.
    let sure = 0;
    for (let k = 1; k < starts.length; k += 1) if (starts[k] <= lines.length - 3) sure = k;
    if (sure) {
      past = [...past, ...out.slice(0, sure)];
      const ends = new RegExp(LINE, 'g');
      for (let n = 0; n < starts[sure]; n += 1) ends.exec(tail);
      at += ends.lastIndex;
    }
    return { past, now: out.slice(sure).join('') };
  };
}

/** An address that may be opened: `https:`, and not one that hides its host behind a name. */
function webAddress(raw) {
  if (raw.length > ADDRESS || !/^https:\/\/[^\s<>"`\\]+$/i.test(raw)) return null;
  try {
    const url = new URL(raw);
    return url.protocol === 'https:' && url.host && !url.username && !url.password ? url : null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------- blocks
const indentOf = line => { let n = 0; for (const c of line) { if (c === ' ') n += 1; else if (c === '\t') n += 4; else break; } return n; };
/** The line without its first `n` columns of white space. */
function dedent(line, n) {
  let i = 0;
  let at = 0;
  while (at < n && (line[i] === ' ' || line[i] === '\t')) { at += line[i] === '\t' ? 4 : 1; i += 1; }
  return line.slice(i);
}
/** A list item's mark: where its text starts, and whether it is numbered. */
function itemOf(line) {
  const m = /^[ \t]*([-*+]|\d{1,9}[.)])(?=[ \t]|$)/.exec(line);
  if (!m) return null;
  const indent = indentOf(line);
  return { indent, width: indent + m[1].length + 1, ordered: m[1].length > 1, start: parseInt(m[1], 10), rest: line.slice(m[0].length + 1) };
}
/** A code fence's marks and language, or null. */
function fenceOf(line) {
  const m = /^[ \t]*(`{3,}|~{3,})/.exec(line);
  if (!m) return null;
  const rest = line.slice(m[0].length).trim();
  if (m[1][0] === '`' && rest.includes('`')) return null;
  const stop = rest.search(/\s/);
  return { marks: m[1], lang: stop < 0 ? rest : rest.slice(0, stop) };
}
/** `---`, `***`, `_ _ _`: three or more of one mark and nothing else. */
function isRule(line) {
  const t = line.trim();
  const c = t[0];
  if (t.length < 3 || (c !== '-' && c !== '*' && c !== '_')) return false;
  let n = 0;
  for (const x of t) { if (x === c) n += 1; else if (x !== ' ' && x !== '\t') return false; }
  return n >= 3;
}
const quoted = line => /^ {0,3}>/.test(line);

/** The blocks of `lines`, each as HTML. `inItem`: the first paragraph stands without its `<p>`, as a
 *  list item's text. `starts` gets the line each block begins at. */
function blocks(lines, files, depth, inItem = false, starts = []) {
  const out = [];
  let para = [];
  let begin = 0;
  const flush = () => {
    if (!para.length) return;
    const html = inline(para.join('\n').trimEnd(), files);
    out.push(inItem && !out.length ? html : `<p>${html}</p>`);
    starts.push(begin - para.length);
    para = [];
  };
  const add = html => { flush(); if (inItem && !out.length) out.push(''); out.push(html); starts.push(begin); };
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    begin = i;
    const fence = fenceOf(line);
    if (fence) {
      const { marks, lang } = fence;
      const body = [];
      const indent = indentOf(line);
      i += 1;
      while (i < lines.length && !(lines[i].trim().startsWith(marks) && isRun(lines[i].trim(), marks[0]))) { body.push(dedent(lines[i], indent)); i += 1; }
      // One that never ends may be half a diagram.
      const isWhole = i < lines.length;
      i += 1;
      const text = body.join('\n');
      add((isWhole && lang.toLowerCase() === 'mermaid' && text.trim() && files.diagram?.(text)) || code(text, lang));
      continue;
    }
    if (!line.trim()) { flush(); i += 1; continue; }
    const head = /^ {0,3}(#{1,6})[ \t]/.exec(line);
    if (head) {
      const level = Math.min(6, head[1].length + 2);
      add(`<h${level}>${inline(title(line.slice(head[0].length)), files)}</h${level}>`);
      i += 1;
      continue;
    }
    if (isRule(line)) { add('<hr>'); i += 1; continue; }
    if (depth < DEPTH && quoted(line)) {
      const inner = [];
      while (i < lines.length && quoted(lines[i])) { inner.push(lines[i].slice(lines[i].indexOf('>') + 1).replace(/^ /, '')); i += 1; }
      add(`<blockquote>${blocks(inner, files, depth + 1).join('')}</blockquote>`);
      continue;
    }
    if (line.includes('|') && isDelimiter(lines[i + 1])) {
      const end = tableEnd(lines, i + 2);
      add(table(lines, i, end, files));
      i = end;
      continue;
    }
    const item = depth < DEPTH ? itemOf(line) : null;
    if (item) {
      const [html, end] = list(lines, i, item, files, depth);
      add(html);
      i = end;
      continue;
    }
    para.push(line.trimStart());
    i += 1;
  }
  begin = i;
  flush();
  return out;
}
const isRun = (text, c) => { for (const x of text) if (x !== c) return false; return true; };
/** A heading's text without the `#`s that may close it. */
function title(text) {
  const t = text.trim();
  let end = t.length;
  while (end && t[end - 1] === '#') end -= 1;
  return end === 0 || (end < t.length && t[end - 1] === ' ') ? t.slice(0, end).trimEnd() : t;
}
const code = (text, lang) => `<div class="code"><div class="code-head"><span>${esc(plain(lang) || 'text')}</span><button type="button" class="link" data-act="copy-code">Copy</button></div><pre><code>${esc(plainText(text))}</code></pre></div>`;

/** For a list item or a table whose words begin from the right. `dir="auto"` would have the browser
 *  lay a long table out anew with every piece of the answer. */
const side = text => (/^\P{L}*(?=\p{L})[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/u.test(text) ? ' dir="rtl"' : '');
/** The list that starts at `at`: its HTML and the line after it. A line that is indented under an
 *  item belongs to it, and so does the next line of its paragraph. */
function list(lines, at, first, files, depth) {
  const items = [];
  let i = at;
  while (i < lines.length) {
    const item = itemOf(lines[i]);
    if (!item || item.ordered !== first.ordered || item.indent > first.indent + 1 || isRule(lines[i])) break;
    const body = [item.rest];
    let gap = 0;
    i += 1;
    for (; i < lines.length; i += 1) {
      const line = lines[i];
      if (!line.trim()) { gap += 1; continue; }
      const indent = indentOf(line);
      const inside = indent >= item.indent + 2;
      if (!inside && (gap || itemOf(line) || fenceOf(line) || quoted(line) || isRule(line) || /^ {0,3}#{1,6}[ \t]/.test(line))) break;
      for (; gap; gap -= 1) body.push('');
      body.push(inside ? dedent(line, item.width) : line.trimStart());
    }
    items.push(body);
  }
  const tag = first.ordered ? 'ol' : 'ul';
  const from = first.ordered && first.start !== 1 ? ` start="${first.start}"` : '';
  return [`<${tag}${from}>${items.map(body => {
    const box = /^\[([ xX])\][ \t]/.exec(body[0]);
    if (box) body[0] = `${box[1] === ' ' ? '☐' : '☑'} ${body[0].slice(4)}`;
    return `<li${side(body[0])}>${blocks(body, files, depth + 1, true).join('')}</li>`;
  }).join('')}</${tag}>`, i];
}

// ---------------------------------------------------------------- tables
/** A row's cells: parted by `|`, not by `\|`. */
function cells(line) {
  const t = line.trim();
  const out = [];
  let cell = '';
  for (let i = t[0] === '|' ? 1 : 0; i < t.length; i += 1) {
    if (t[i] === '\\' && t[i + 1] === '|') { cell += '|'; i += 1; } else if (t[i] === '|') { out.push(cell.trim()); cell = ''; } else cell += t[i];
  }
  if (cell.trim()) out.push(cell.trim());
  return out;
}
const isDelimiter = line => line !== undefined && line.includes('-') && line.includes('|') && cells(line).every(c => /^:?-+:?$/.test(c));
function tableEnd(lines, from) {
  let i = from;
  while (i < lines.length && lines[i].trim() && lines[i].includes('|')) i += 1;
  return i;
}
/** No row is wider than the head and none is filled up to it, so a few characters can't ask for a
 *  huge table. */
function table(lines, at, end, files) {
  const head = cells(lines[at]);
  const right = cells(lines[at + 1]).map(c => c.endsWith(':') && !c.startsWith(':'));
  const row = (list, tag) => `<tr>${list.slice(0, head.length).map((c, n) => `<${tag}${right[n] ? ' class="r"' : ''}>${inline(c, files)}</${tag}>`).join('')}</tr>`;
  const body = [];
  for (let i = at + 2; i < end; i += 1) body.push(row(cells(lines[i]), 'td'));
  return `<div class="tbl-wrap"><table class="tbl"${side(head.join(' '))}><thead>${row(head, 'th')}</thead><tbody>${body.join('')}</tbody></table></div>`;
}

// ---------------------------------------------------------------- inside a line
const isSpace = c => c === undefined || c === ' ' || c === '\n' || c === '\t' || c === '\u00a0';
const isWord = c => c !== undefined && /[\p{L}\p{N}_]/u.test(c);
const isMark = c => /[!-/:-@[-`{-~]/.test(c);
/** How many times the character at `i` repeats. */
const runAt = (s, i) => { let n = 1; while (s[i + n] === s[i]) n += 1; return n; };

/** One pass over `s`: the code spans, which `[` and `(` close where, and the runs of `*`, `_` and
 *  `~~` that may close. What is inside a code span or behind a backslash is no mark. */
function scan(s) {
  const spans = new Map();
  const ends = new Map();
  const ticks = [];
  for (let i = 0; i < s.length; i += 1) if (s[i] === '`') { const n = runAt(s, i); ticks.push([i, n]); i += n - 1; }
  // The nearest later run of the same length closes a span: found from the back.
  const later = new Map();
  for (let k = ticks.length - 1; k >= 0; k -= 1) { const [i, n] = ticks[k]; if (later.has(n)) spans.set(i, [n, later.get(n)]); later.set(n, i); }
  const runs = { '*': [], _: [], '~': [] };
  const square = [];
  const round = [];
  for (let i = 0; i < s.length; i += 1) {
    const c = s[i];
    if (c === '\\') i += 1;
    else if (c === '`') { const span = spans.get(i); i = span ? span[1] + span[0] - 1 : i + runAt(s, i) - 1; } else if (c === '[') square.push(i);
    else if (c === '(') round.push(i);
    else if (c === ']') { if (square.length) ends.set(square.pop(), i); } else if (c === ')') { if (round.length) ends.set(round.pop(), i); } else if (runs[c]) {
      const n = runAt(s, i);
      if (!isSpace(s[i - 1]) && !(c === '_' && isWord(s[i + n]))) runs[c].push([i, n]);
      i += n - 1;
    }
  }
  return { spans, ends, runs, next: {} };
}
/** The first run after `from` that closes `want` marks. The pointers only move on, since `from`
 *  only grows. */
function closing(s, found, c, want, from) {
  const key = `${c}${want}`;
  const runs = found.runs[c];
  let k = found.next[key] ?? 0;
  const fits = n => (want === 1 ? n !== 2 : n >= want);
  while (k < runs.length && (runs[k][0] < from || !fits(runs[k][1]))) k += 1;
  found.next[key] = k;
  return k < runs.length ? runs[k] : null;
}

const TAGS = { 1: ['<i>', '</i>'], 2: ['<b>', '</b>'], 3: ['<b><i>', '</i></b>'] };
/** `linked`: inside a link, where another link would be none. */
function inline(s, files, depth = 0, linked = false) {
  const found = scan(s);
  let out = '';
  let done = 0;
  let i = 0;
  const say = to => { if (to > done) out += esc(s.slice(done, to)); };
  /** Puts `html` in place of the characters from `i` to `to`. */
  const put = (html, to) => { say(i); out += html; i = to; done = to; };
  while (i < s.length) {
    const c = s[i];
    if (c === '\\' && s[i + 1] !== undefined && isMark(s[i + 1])) { put(esc(s[i + 1]), i + 2); continue; }
    if (c === '\n' && (s[i - 1] === '\\' || (s[i - 1] === ' ' && s[i - 2] === ' '))) {
      let end = i - 1;
      while (end > done && s[end - 1] === ' ') end -= 1;
      const at = i + 1;
      i = end;
      put('<br>', at);
      continue;
    }
    if (c === '`') {
      const span = found.spans.get(i);
      if (span) {
        const text = s.slice(i + span[0], span[1]);
        put(`<code>${esc(plainText(text.length > 2 && text.startsWith(' ') && text.endsWith(' ') ? text.slice(1, -1) : text))}</code>`, span[1] + span[0]);
      } else i += runAt(s, i);
      continue;
    }
    if (c === '*' || c === '_' || c === '~') {
      const n = runAt(s, i);
      const want = c === '~' ? 2 : Math.min(n, 3);
      const opens = depth < DEPTH && n <= 3 && !(c === '~' && n !== 2) && !isSpace(s[i + n]) && !(c === '_' && isWord(s[i - 1]));
      const close = opens ? closing(s, found, c, want, i + n + 1) : null;
      if (close) {
        const end = close[0] + close[1] - want;
        const [open, shut] = c === '~' ? ['<del>', '</del>'] : TAGS[want];
        put(`${open}${inline(s.slice(i + want, end), files, depth + 1, linked)}${shut}`, end + want);
      } else i += n;
      continue;
    }
    if (c === '!' && s[i + 1] === '[') {
      const target = targetOf(s, found, i + 1);
      const html = target && picture(s.slice(i + 2, target.text), target.address, files, linked);
      if (html) put(html, target.end); else i += 1;
      continue;
    }
    if (c === '[' && !linked) {
      const target = targetOf(s, found, i);
      const html = target && linkTo(s.slice(i + 1, target.text), target.address, files, depth);
      if (html) put(html, target.end); else i += 1;
      continue;
    }
    if (c === 'h' && !linked && !isWord(s[i - 1]) && s.startsWith('https://', i)) {
      const end = addressEnd(s, i);
      const url = webAddress(s.slice(i, end));
      if (url) put(anchor(url, esc(plain(s.slice(i, end)))), end); else i = end;
      continue;
    }
    i += 1;
  }
  say(s.length);
  return out;
}

/** What follows `[text]`: `(address "title")`. `text` is where the text ends, `end` what comes after. */
function targetOf(s, found, open) {
  const text = found.ends.get(open);
  if (text === undefined || s[text + 1] !== '(') return null;
  const close = found.ends.get(text + 1);
  if (close === undefined) return null;
  // Only what may become a link is looked at: another address costs nothing more.
  let from = text + 2;
  while (s[from] === ' ') from += 1;
  if (s[from] === '<') from += 1;
  const scheme = ['https://', FILE, 'data:'].find(x => s.slice(from, from + x.length).toLowerCase() === x);
  if (!scheme) return null;
  if (scheme === 'data:') return { text, address: 'data:', end: close + 1 };
  const inside = s.slice(from, Math.min(close, from + 4200));
  const stop = inside.search(/[\s>]/);
  return { text, address: stop < 0 ? inside : inside.slice(0, stop), end: close + 1 };
}
/** Where a bare address ends: at white space or a mark no address holds, without the sentence's
 *  own full stop or bracket. */
function addressEnd(s, from) {
  let end = from;
  let open = 0;
  while (end < s.length && !isSpace(s[end]) && !'<>"`|*'.includes(s[end])) {
    if (s[end] === '(') open += 1;
    if (s[end] === ')' && (open -= 1) < 0) break;
    end += 1;
  }
  while (end > from + 8 && '.,;:!?\'_~'.includes(s[end - 1])) end -= 1;
  return end;
}
const anchor = (url, html, cls = '') => `<a${cls ? ` class="${cls}"` : ''} href="${exact(url.href)}" title="${esc(url.href)}">${html}</a>`;
function linkTo(text, address, files, depth) {
  if (address.startsWith(FILE)) return fileOf(text, address, files, false);
  const url = webAddress(address);
  return url && depth < DEPTH ? anchor(url, inline(text, files, depth + 1, true) || esc(url.host)) : '';
}
function picture(alt, address, files, linked) {
  const words = prose(alt.trim());
  if (address === 'data:') return `<span class="remote">${icon('picture')}<span>Picture left out${words ? `: ${esc(words)}` : ''}</span></span>`;
  if (address.startsWith(FILE)) return linked ? `<span class="remote">${icon('picture')}<span>${esc(words || 'Picture')}</span></span>` : fileOf(words, address, files, true);
  const url = webAddress(address);
  if (!url) return '';
  const inner = `${icon('picture')}<span>Picture on ${esc(url.host)}${words ? `: ${esc(words)}` : ''}</span>`;
  return linked ? `<span class="remote">${inner}</span>` : anchor(url, inner, 'remote');
}
function fileOf(text, address, files, isPicture) {
  const file = address.slice(FILE.length);
  if (!TOKEN.test(file) || file.split('/').some(part => part === '.' || part === '..')) return '';
  const known = files.get(file);
  return fileButton({ file, name: known?.name || text.trim(), picture: known ? known.picture : isPicture }, { isOwn: !!known });
}
