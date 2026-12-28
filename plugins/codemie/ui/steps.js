// What an assistant did before it answered: its calls as short sentences that fold, and the calls
// that wait for the user's OK. All of it is worked out from a call's name, its input and its state,
// as the service tells them; how a tool's name is spelled is its author's affair, so a name nothing
// is known about is shown as it is.
import { btn, count, data, esc, icon, link, plain, plainText, took } from './parts.js';
import { md } from './markdown.js';

// ---------------------------------------------------------------- one call: what it does, to what
/** Each kind of work: its words when done and while it runs, its icon, and the words in a tool's
 *  name that say so. */
const KINDS = {
  read: ['Read', 'Reading', 'file', 'read get fetch view load open describe show download'],
  search: ['Searched', 'Searching', 'search', 'search find grep query lookup'],
  list: ['Listed', 'Listing', 'list', 'list ls tree'],
  run: ['Ran', 'Running', 'terminal', 'run exec execute bash shell terminal command'],
  edit: ['Edited', 'Editing', 'edit', 'edit patch replace modify write'],
  create: ['Created', 'Creating', 'plus', 'create add post comment publish'],
  send: ['Sent', 'Sending', 'send', 'send reply forward'],
  update: ['Updated', 'Updating', 'edit', 'update set assign move transition'],
  delete: ['Deleted', 'Deleting', 'trash', 'delete remove'],
  web: ['Opened', 'Opening', 'globe', 'browse visit crawl scrape'],
  make: ['Made', 'Making', 'picture', 'generate draw render plot'],
  use: ['Used', 'Using', 'tools', ''],
};
const KIND = new Map(Object.entries(KINDS).flatMap(([kind, [, , , names]]) => names.split(' ').filter(Boolean).map(name => [name, kind])));
/** Words of a tool's name that say nothing about its work. */
const FILLER = new Set(['mcp', 'api', 'tool', 'the', 'a', 'an', 'by', 'in', 'of', 'to', 'from', 'with', 'and', 'all', 'new', 'generic']);
/** What isn't counted: “searched code”, not “searched codes”. */
const MASS = new Set(['code', 'web', 'text', 'content', 'data', 'history', 'mail', 'email', 'documentation', 'knowledge', 'information', 'context', 'metadata', 'python', 'sql', 'javascript']);

const wordsOf = name => String(name ?? '').replace(/([a-z])([A-Z])/g, '$1 $2').split(/[^\p{L}\p{N}]+/u).filter(Boolean).map(w => w.toLowerCase());
const lastOf = noun => noun.split(' ').at(-1);
const one = noun => (/[^aeiou]ies$/.test(noun) ? noun.replace(/ies$/, 'y') : /(ss|us|is)$/.test(noun) ? noun : /(ch|sh|x|ss)es$/.test(noun) ? noun.slice(0, -2) : noun.replace(/s$/, ''));
const many = noun => (MASS.has(lastOf(noun)) || (/s$/.test(noun) && one(noun) !== noun) ? noun : /[^aeiou]y$/.test(noun) ? noun.replace(/y$/, 'ies') : /(ch|sh|x|ss)$/.test(noun) ? `${noun}es` : `${noun}s`);
const a = noun => (MASS.has(lastOf(noun)) ? noun : `${/^[aeiou]/.test(noun) ? 'an' : 'a'} ${noun}`);
const times = n => (n === 1 ? '' : n === 2 ? ' twice' : ` ${n} times`);

/** A call's input as `[name, value]` pairs of text; null when it isn't a list of arguments. */
export function pickedApart(input) {
  const o = objectOf(input);
  return o && Object.entries(o).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]);
}
function objectOf(input) {
  try {
    const o = JSON.parse(input);
    return o && typeof o === 'object' && !Array.isArray(o) ? o : null;
  } catch {
    return null;
  }
}
const short = (text, n = 80) => { const t = text.trim().split('\n')[0]; return t.length > n ? `${t.slice(0, n - 1)}…` : t; };

const senses = new WeakMap();
/** What a call does: `{kind, noun, file, target}`; `noun` may be '' and `target` too. */
function sense(step) {
  let s = senses.get(step);
  if (!s) senses.set(step, s = makeSense(step));
  return s;
}
function makeSense({ name, input }) {
  const o = objectOf(input) ?? {};
  const first = (...keys) => keys.map(k => (Object.hasOwn(o, k) ? o[k] : null)).find(v => typeof v === 'string' && v.trim()) ?? '';
  const words = wordsOf(name);
  const at = words.findIndex(w => KIND.has(w));
  const file = first('file_path', 'path', 'filename', 'file');
  const target = first('command', 'query', 'pattern', 'jql', 'q', 'title', 'summary', 'url', 'key', 'id', 'name', 'message') || file;
  if (at < 0) return { kind: 'use', noun: '', file: '', target };
  const clean = list => list.filter(w => !FILLER.has(w)).join(' ');
  return { kind: KIND.get(words[at]), noun: clean(words.slice(at + 1)) || clean(words.slice(0, at)), file: file.split(/[\\/]/).filter(Boolean).at(-1) ?? '', target };
}

/** One part of a sentence, for `n` calls that do the same: “read 3 files”. */
function part({ kind, noun, file }, n, name) {
  if (kind === 'use') return `${String(name ?? '').trim() ? short(String(name)) : 'a tool'}${times(n)}`;
  if (kind === 'run') {
    const what = noun || 'command';
    // “Ran tests” and “ran code” are said as they are; a command is counted.
    if (MASS.has(lastOf(what)) || one(what) !== what) return `${what}${times(n)}`;
    return n > 1 ? `${n} ${many(what)}` : a(what);
  }
  if (kind === 'search' || kind === 'list') return `${noun ? many(noun) : kind === 'search' ? 'for something' : 'files'}${times(n)}`;
  const thing = noun ? one(noun) : kind === 'web' ? 'page' : kind === 'read' || kind === 'edit' ? 'file' : 'item';
  if (n === 1) return file || a(thing);
  return MASS.has(lastOf(thing)) ? `${thing}${times(n)}` : `${n} ${many(thing)}`;
}
/** What calls did, as a person would say it: “Read 3 files, searched code twice”. `now`: they still
 *  run. `most`: how many parts it has; the calls after them are counted. */
export function sentence(steps, { now = false, most = Infinity } = {}) {
  const parts = [];
  for (const step of steps) {
    const s = sense(step);
    const key = JSON.stringify([s.kind, s.kind === 'use' ? step.name : one(s.noun)]);
    const same = parts.find(p => p.key === key);
    if (same) same.n += 1; else parts.push({ key, s, n: 1, name: step.name });
  }
  const said = parts.slice(0, most).map(({ s, n, name }, i) => {
    const verb = KINDS[s.kind][now ? 1 : 0];
    return `${i ? verb.toLowerCase() : verb} ${part(s, n, name)}`;
  });
  const left = parts.slice(most).reduce((n, p) => n + p.n, 0);
  return plain(said.join(', ')) + (left ? ` and ${left} more` : '');
}

// ---------------------------------------------------------------- groups
const isCall = s => s.kind === 'tool';
/** A tool as its author calls it. */
const nameOf = s => plain(String(s.name ?? '').trim()) || 'A tool';
export const waitingOf = steps => steps.filter(s => s.state === 'waiting');
/** A call that didn't run isn't said to have done anything: it was refused, it still waited for the
 *  user's OK when the answer went on or ended, or it was stopped. Neither is one that was running
 *  when the answer ended (`lost`): it may have run, and nobody said so. */
const NOT_RUN = { denied: 'Not allowed', waiting: 'Waited for your OK', stopped: 'Stopped', lost: 'No result came' };
const ran = s => !Object.hasOwn(NOT_RUN, s.state);
const LOOKS = new Set(['read', 'search', 'list']);
/** Neighbours that do the same kind of work, as `{steps, inner}`: `inner` are the steps of a helper
 *  (another assistant that was asked). A remark, a helper and a call that didn't run stand alone. */
export function groupsOf(steps) {
  const ids = new Set(steps.map(s => s.id));
  const inside = new Map();
  for (const s of steps) {
    if (!s.parent || s.parent === s.id || !ids.has(s.parent)) continue;
    const list = inside.get(s.parent);
    if (list) list.push(s); else inside.set(s.parent, [s]);
  }
  // Steps that name each other as parents hang on nothing: a depth, and what is left stands alone.
  const seen = new Set();
  const level = (list, depth) => {
    const out = [];
    for (const s of list) {
      if (seen.has(s.id)) continue;
      seen.add(s.id);
      const inner = depth < 4 && inside.has(s.id) ? level(inside.get(s.id), depth + 1) : null;
      const { kind } = sense(s);
      const family = !isCall(s) || inner || !ran(s) ? null : LOOKS.has(kind) ? 'look' : kind === 'use' ? `use ${s.name}` : kind;
      const last = out.at(-1);
      if (family && last?.family === family) last.steps.push(s); else out.push({ family, steps: [s], inner });
    }
    return out;
  };
  const top = level(steps.filter(s => !s.parent || !ids.has(s.parent)), 0);
  return [...top, ...level(steps.filter(s => !seen.has(s.id)), 4)];
}

// ---------------------------------------------------------------- drawing
/** How a folded text begins: this many lines, this many characters. */
const LINES = 14;
const LONG = 2_000;
/** The most of an output that is drawn. */
const MOST = 200_000;

/** How the calls ended, after their sentence. */
function endings(steps) {
  const n = state => steps.filter(s => s.state === state).length;
  const say = (state, words) => { const some = n(state); return some ? ` · ${some < steps.length ? `${some} ` : ''}${words}` : ''; };
  return n('error') ? `<span class="bad">${say('error', 'failed')}</span>` : '';
}
const MARK = { running: '<span class="spin"></span>', error: `<span class="bad">${icon('alert')}</span>`, denied: icon('minus'), stopped: icon('minus'), lost: icon('minus'), waiting: icon('shield') };
const row = (x, key, ic, text, cls = '') => `<button type="button" class="step-row${cls}" data-act="step-open"${data({ key })} aria-expanded="${x.isOpen(key)}">`
  + `<span class="step-ic">${ic}</span><span class="step-text">${text}</span>${icon('chevron-right', 'chev')}</button>`;

/** A text of a call: folded when it is long. */
function text(x, key, label, value) {
  const all = plainText(value.slice(0, MOST));
  const lines = all.split('\n');
  const isLong = lines.length > LINES + 2 || all.length > LONG;
  const open = x.open.has(`${key}:all`);
  const shown = isLong && !open ? lines.slice(0, LINES).join('\n').slice(0, LONG) : all;
  return `<b>${label}</b><pre${isLong ? ' tabindex="0"' : ''}>${esc(shown)}${isLong && !open ? '\n…' : ''}</pre>
    ${isLong ? link(open ? 'Show less' : lines.length > LINES + 2 ? `Show all ${count(lines.length, 'line')}` : 'Show all of it', 'step-open', { key: `${key}:all` }) : ''}
    ${open && value.length > MOST ? '<p>Only the beginning is shown.</p>' : ''}`;
}
/** One call opened: what was sent and what came back. */
function body(x, step) {
  const key = `${x.key}/${step.id}`;
  const rest = x.whole.get(key);
  const input = rest?.input ?? step.input;
  const output = rest?.output ?? step.output;
  const args = pickedApart(input);
  return `<div class="step-body"><b>Tool</b><p>${esc(nameOf(step))}</p>`
    + `${args?.length ? `<b>Sent</b><dl class="args">${args.map(([k, v]) => `<dt>${esc(plain(k))}</dt><dd>${esc(plainText(v.slice(0, MOST)))}</dd>`).join('')}</dl>` : input && !args ? text(x, `${key}:in`, 'Sent', String(input)) : ''}
    ${output ? text(x, key, 'Answer', String(output)) : step.state === 'done' ? '<p>It answered nothing.</p>' : ''}
    ${step.cut && !rest ? (x.stored
      ? `<p>${x.loading === key ? 'Loading the rest…' : `This is only the beginning. ${link('Load the rest', 'step-rest', { key, step: step.id })}`}</p>`
      : '<p>This is only the beginning. The rest can be read once the answer is done.</p>') : ''}</div>`;
}
function call(x, step) {
  const key = `${x.key}/${step.id}`;
  const s = sense(step);
  const words = !ran(step) ? `${NOT_RUN[step.state]}: ${nameOf(step)}` : sentence([step], { now: step.state === 'running' });
  const more = s.target && s.target !== s.file ? ` <span class="muted">${esc(plain(short(s.target)))}</span>` : '';
  return `<div>${row(x, key, MARK[step.state] ?? icon(KINDS[s.kind][2]), `${esc(words)}${more}${endings([step])}`)}${x.isOpen(key) ? body(x, step) : ''}</div>`;
}
function group(x, { steps, inner }) {
  const [first] = steps;
  if (first.kind === 'text') { const said = first.output; return said ? `<div class="md step-say">${md(said)}</div>` : ''; }
  if (inner) {
    const key = `${x.key}/${first.id}/in`;
    const calls = inner.flatMap(g => g.steps).filter(s => isCall(s) && ran(s)).length;
    const name = `<b>${esc(plain(String(first.name ?? '').trim()) || 'A helper')}</b>`;
    const did = first.state === 'running' ? ' is working…' : calls ? ` made ${count(calls, 'call')}` : first.state === 'done' ? ' answered' : '';
    const words = ran(first) ? `${name}${did}${endings([first])}` : `${NOT_RUN[first.state]}: ${name}`;
    return `<div>${row(x, key, MARK[first.state] ?? icon('chat'), words)}${x.isOpen(key) ? `<div class="step-in">${call(x, first)}${inner.map(g => group(x, g)).join('')}</div>` : ''}</div>`;
  }
  if (steps.length === 1) return call(x, first);
  const key = `${x.key}/${first.id}/all`;
  const now = steps.some(s => s.state === 'running');
  return `<div>${row(x, key, now ? MARK.running : icon(KINDS[sense(first).kind][2]), `${esc(sentence(steps, { now }))}${now ? '…' : endings(steps)}`)}${x.isOpen(key) ? `<div class="step-in">${steps.map(s => call(x, s)).join('')}</div>` : ''}</div>`;
}
/** The rows of `steps`; `flat`: a line above them says already what a single group does. */
function listed(x, steps, flat = false) {
  const groups = groupsOf(steps);
  const calls = groups.filter(g => isCall(g.steps[0]));
  const isSaid = g => flat && calls.length === 1 && g === calls[0] && !g.inner;
  const rows = groups.map(g => (isSaid(g) ? g.steps.map(s => call(x, s)).join('') : group(x, g))).join('');
  return rows && `<div class="step-list">${rows}</div>`;
}
const now = words => `<p class="step-now">${esc(words)}</p>`;

/**
 * What an answer's assistant did, for above the answer; '' when there is nothing to show.
 *   key       what the open rows of this answer are kept under, in the set `open`
 *   level     hidden, summary or full
 *   old       at the level full: it is one line that opens to every step
 *   hidden    the assistant's author hides its steps: then no level shows them
 *   whole     outputs read in full, by `key/step`; `loading` the one on its way
 *   stored    the answer is kept in CodeMie, so the rest of an output can be read
 * The calls that wait for the user are askHtml's.
 */
export function stepsHtml(answer, { key, level, old = false, hidden = false, open, whole, loading = null, stored = false }) {
  const { state, seconds } = answer;
  // Nothing is shown as running in an answer that has ended.
  const steps = ['running', 'waiting'].includes(state) ? answer.steps : answer.steps.map(s => (s.state === 'running' ? { ...s, state: 'lost' } : s));
  // Its line has a key of its own: one that was folded by hand doesn't open when its answer gets old.
  const fold = level === 'full' && old ? `${key}:old` : null;
  const x = { key, open, whole, loading, stored, isOpen: k => (level === 'full' && k !== fold) !== open.has(k) };
  const shown = level === 'hidden' || hidden ? [] : steps;
  if (state === 'waiting') return listed(x, shown.filter(s => s.state !== 'waiting'));
  if (state === 'running') {
    const runs = steps.filter(s => isCall(s) && s.state === 'running');
    // Without its steps, one line says what it does now; an author who hides them hides that too.
    if (level === 'hidden' && !hidden && runs.length) return now(`${sentence(runs, { now: true, most: 1 })}…`);
    const idle = !answer.text && !(shown.length && runs.length);
    return listed(x, shown) + (idle ? now(level === 'hidden' || hidden ? 'Working…' : 'Thinking…') : '');
  }
  if (!shown.length) return '';
  const calls = shown.filter(isCall);
  const did = calls.filter(ran);
  const others = (state, words) => { const n = calls.filter(s => s.state === state).length; return n ? `${n === 1 ? 'one call' : `${n} calls`} ${words}` : ''; };
  // Calls that name each other as parents have none that stands above the others.
  const own = did.filter(s => !s.parent || !shown.some(p => p.id === s.parent));
  const words = [did.length ? (esc(sentence(own, { most: 3 })) || 'Worked on it') + endings(did) : calls.length ? '' : 'Worked on it',
    others('denied', 'not allowed'), others('waiting', 'waited for your OK'), others('stopped', 'stopped'), others('lost', 'without a result'), seconds ? took(seconds) : ''].filter(Boolean).join(' · ');
  return `<div class="steps">${row(x, fold ?? key, icon('tools'), words[0].toUpperCase() + words.slice(1), ' fold')}${x.isOpen(fold ?? key) ? listed(x, shown, true) : ''}</div>`;
}

/** The calls an answer waits with, for under its text, where the reader is; '' when it doesn't wait.
 *  What each would send is in Connect's own dialog, behind Review: this page names them and says
 *  nothing about what was allowed. `busy`: that dialog is open. */
export function askHtml({ state, steps }, { busy = false } = {}) {
  if (state !== 'waiting') return '';
  const waiting = waitingOf(steps);
  const n = waiting.length;
  return `<div class="ask" role="group" aria-label="Tools that wait for your OK">`
    + `<div class="ask-head">${icon('shield')}<div><b>${n > 1 ? `${n} tools wait` : 'A tool waits'} for your OK</b><p>Review shows what ${n > 1 ? 'each of them' : 'it'} would send. The answer goes on after that.</p></div></div>
    ${n ? `<ul>${waiting.map(s => { const { target } = sense(s); return `<li><b>${esc(nameOf(s))}</b>${target ? ` <span>${esc(plain(short(target)))}</span>` : ''}</li>`; }).join('')}</ul>` : ''}
    <div class="ask-acts">${btn(busy ? 'Waiting for Connect…' : 'Review…', 'review', { cls: 'primary', disabled: busy })}${btn('Don’t allow', 'deny', { disabled: busy })}</div></div>`;
}
