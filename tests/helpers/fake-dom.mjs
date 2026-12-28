// As much of a page as the plugin's own code touches, for tests: elements parsed from HTML,
// selectors, focus, events through window and document, and an observer of attributes. Layout is
// not there: every box is 0 by 0.
const VOID = new Set(['input', 'br', 'hr', 'img', 'meta', 'link', 'wbr']);
const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: '\u00a0' };
const decode = s => (s.includes('&') ? s.replace(/&(?:#(\d+)|([a-z]+));/g, (all, n, name) => (n ? String.fromCodePoint(Number(n)) : NAMED[name] ?? all)) : s);
const encode = s => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
const FOCUSABLE = 'a[href],button,input,select,textarea,[tabindex]';

// ---------------------------------------------------------------- selectors
/** One element's part of a selector: `button.btn[data-act=go]:not([disabled])`. */
function fits(el, part) {
  // As a browser has it: what has the focus, when the last thing that was done was a key.
  if (part.endsWith(':focus-visible')) { if (el.ownerDocument.activeElement !== el || !el.ownerDocument.byKeys) return false; part = part.slice(0, -14) || '*'; }
  const rest = part.replace(/:not\(([^)]*)\)/g, (_, inner) => { if (fits(el, inner)) part = null; return ''; });
  if (part === null) return false;
  const pieces = rest.match(/\[[^\]]*\]|[.#]?[\w-]+|\*/g) ?? [];
  if (pieces.join('') !== rest) throw new Error(`the test page has no selector “${rest}”`);
  return pieces.every(p => {
    if (p === '*') return true;
    if (p[0] === '.') return el.className.split(/\s+/).includes(p.slice(1));
    if (p[0] === '#') return el.getAttribute('id') === p.slice(1);
    if (p[0] !== '[') return el.tagName === p.toUpperCase();
    const [, name, value] = /^\[([\w-]+)(?:="?([^"\]]*)"?)?\]$/.exec(p);
    return value === undefined ? el.hasAttribute(name) : el.getAttribute(name) === value;
  });
}
const matches = (el, selector) => selector.split(',').some(one => {
  const parts = one.trim().split(/\s+/);
  if (!fits(el, parts.pop())) return false;
  let at = el.parentNode;
  while (parts.length) {
    const want = parts.pop();
    while (at?.nodeType === 1 && !fits(at, want)) at = at.parentNode;
    if (at?.nodeType !== 1) return false;
    at = at.parentNode;
  }
  return true;
});

// ---------------------------------------------------------------- nodes
/** Links from one node to others aren't printed: a node that is should stay small, and its page is large. */
const link = (node, links) => { for (const [name, value] of Object.entries(links)) Object.defineProperty(node, name, { value, writable: true, enumerable: false }); };
let made = 0;
class Text {
  constructor(text) { this.nodeType = 3; this.nodeName = '#text'; this.nodeValue = text; link(this, { parentNode: null }); }
  get textContent() { return this.nodeValue; }
  remove() { this.parentNode?.removeChild(this); }
}
class Element {
  constructor(doc, tag) {
    link(this, { ownerDocument: doc, parentNode: null, childNodes: [] });
    // `made` tells two elements apart whose attributes are the same, in a comparison that goes by them.
    Object.assign(this, { made: ++made, nodeType: 1, tagName: tag.toUpperCase(), nodeName: tag.toUpperCase(), map: new Map(), style: {}, scrollTop: 0, scrollHeight: 0, clientHeight: 0, offsetWidth: 0, offsetHeight: 0 });
    link(this, { dataset: new Proxy({}, {
      get: (_, k) => (typeof k === 'string' ? this.getAttribute(`data-${k.replace(/[A-Z]/g, c => `-${c.toLowerCase()}`)}`) ?? undefined : undefined),
    }) });
  }
  getAttribute(name) { return this.map.get(name) ?? null; }
  hasAttribute(name) { return this.map.has(name); }
  setAttribute(name, value) { this.map.set(name, String(value)); this.ownerDocument.changed(this, name); }
  removeAttribute(name) { this.map.delete(name); this.ownerDocument.changed(this, name); }
  get className() { return this.getAttribute('class') ?? ''; }
  set className(v) { this.setAttribute('class', v); }
  get disabled() { return this.hasAttribute('disabled'); }
  get isConnected() { return this.ownerDocument.body.contains(this); }
  get value() { return this.typed ?? (this.tagName === 'SELECT' ? (this.querySelector('option[selected]') ?? this.querySelector('option'))?.getAttribute('value') ?? '' : this.tagName === 'TEXTAREA' ? this.textContent : this.getAttribute('value') ?? ''); }
  set value(v) { this.typed = String(v); this.caret = undefined; }
  get textContent() { return this.childNodes.map(n => n.textContent).join(''); }
  get innerHTML() { return this.childNodes.map(n => (n.nodeType === 3 ? encode(n.nodeValue) : n.outerHTML)).join(''); }
  get outerHTML() {
    const tag = this.tagName.toLowerCase();
    return `<${tag}${[...this.map].map(([k, v]) => ` ${k}="${encode(v)}"`).join('')}>${VOID.has(tag) ? '' : `${this.innerHTML}</${tag}>`}`;
  }
  append(...nodes) { for (const n of nodes) { n.parentNode?.removeChild(n); n.parentNode = this; this.childNodes.push(n); } }
  appendChild(n) { this.append(n); return n; }
  removeChild(n) { this.childNodes.splice(this.childNodes.indexOf(n), 1); n.parentNode = null; }
  replaceChild(n, old) { n.parentNode?.removeChild(n); this.childNodes[this.childNodes.indexOf(old)] = n; n.parentNode = this; old.parentNode = null; }
  remove() { this.parentNode?.removeChild(this); }
  contains(n) { for (let at = n; at; at = at.parentNode) if (at === this) return true; return false; }
  matches(selector) { return matches(this, selector); }
  closest(selector) { for (let at = this; at?.nodeType === 1; at = at.parentNode) if (matches(at, selector)) return at; return null; }
  querySelectorAll(selector) { return this.childNodes.flatMap(n => (n.nodeType === 1 ? [...(matches(n, selector) ? [n] : []), ...n.querySelectorAll(selector)] : [])); }
  querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
  get classList() { return { contains: c => this.className.split(/\s+/).includes(c) }; }
  get children() { return this.childNodes.filter(n => n.nodeType === 1); }
  get childElementCount() { return this.children.length; }
  insertAdjacentHTML(where, html) {
    const nodes = parse(this.ownerDocument, html).childNodes.slice();
    const [home, at] = where === 'beforebegin' ? [this.parentNode, this.parentNode.childNodes.indexOf(this)] : [this, where === 'afterbegin' ? 0 : this.childNodes.length];
    for (const n of nodes) n.parentNode = home;
    home.childNodes.splice(at, 0, ...nodes);
  }
  get selectionStart() { return this.caret ?? this.value.length; }
  setSelectionRange(from) { this.caret = from; }
  getBoundingClientRect() { return { top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 }; }
  select() { this.ownerDocument.selected = this.value; }
  focus() {
    const doc = this.ownerDocument;
    if (!this.isConnected || this.disabled || !this.matches(FOCUSABLE) || doc.activeElement === this) return;
    doc.focused = this;
    doc.fire('focusin', this);
  }
  scrollIntoView(how) { this.ownerDocument.brought.push([this, how]); }
  click() { if (!this.disabled) this.ownerDocument.fire('click', this); }
}

/** The nodes of a piece of HTML. A tag that isn't closed right fails the test. */
export function parse(doc, html) {
  const root = new Element(doc, 'template');
  let at = root;
  let i = 0;
  while (i < html.length) {
    const open = html.indexOf('<', i);
    if (open < 0) { at.append(new Text(decode(html.slice(i)))); break; }
    if (open > i) at.append(new Text(decode(html.slice(i, open))));
    const tag = /<(\/?)([a-z][a-z0-9]*)((?:\s+[a-z-]+(?:="[^"]*")?)*)\s*(\/?)>/iy;
    tag.lastIndex = open;
    const m = tag.exec(html);
    if (!m) throw new Error(`not an element: ${html.slice(open, open + 80)}`);
    i = tag.lastIndex;
    const [, closes, name, attributes, empty] = m;
    if (closes) {
      if (at.tagName !== name.toUpperCase()) throw new Error(`</${name}> closes <${at.tagName.toLowerCase()}>`);
      at = at.parentNode;
      continue;
    }
    const el = new Element(doc, name);
    for (const [, key, value = ''] of attributes.matchAll(/([a-z-]+)(?:="([^"]*)")?/gi)) el.map.set(key.toLowerCase(), decode(value));
    at.append(el);
    if (!empty && !VOID.has(name.toLowerCase())) at = el;
  }
  if (at !== root) throw new Error(`<${at.tagName.toLowerCase()}> isn’t closed`);
  return root;
}

/** Draws `html` in `el` as Connect's own `patch` does: in place, node by node, so what has the
 *  focus keeps it as long as its element stays; a field being typed in keeps its text. */
export function patch(el, html) { morph(el, parse(el.ownerDocument, String(html ?? ''))); }
function morph(from, to) {
  const next = [...to.childNodes];
  next.forEach((want, i) => {
    const have = from.childNodes[i];
    if (!have) { from.append(want); return; }
    if (have.nodeName !== want.nodeName || (have.nodeType === 1 && (have.getAttribute('id') ?? '') !== (want.getAttribute('id') ?? ''))) { from.replaceChild(want, have); return; }
    if (have.nodeType === 3) { have.nodeValue = want.nodeValue; return; }
    for (const k of [...have.map.keys()]) if (!want.map.has(k)) have.removeAttribute(k);
    for (const [k, v] of want.map) if (have.getAttribute(k) !== v) have.setAttribute(k, v);
    morph(have, want);
    if (have.ownerDocument.activeElement !== have) have.typed = undefined;
  });
  for (const extra of from.childNodes.slice(next.length)) extra.remove();
}

// ---------------------------------------------------------------- the page
/** A document and what a frame's code finds beside it; `install()` makes them the globals. Its clock stands
 *  still: this page takes longer to draw than a browser's, and the plugin rests after a slow drawing. */
export function createPage() {
  const listeners = [];
  const watchers = [];
  const hear = target => ({
    addEventListener: (type, fn, capture = false) => listeners.push({ target, type, fn, capture: !!(capture?.capture ?? capture) }),
    removeEventListener: (type, fn) => { const at = listeners.findIndex(l => l.target === target && l.type === type && l.fn === fn); if (at >= 0) listeners.splice(at, 1); },
  });
  const doc = {
    ...hear('document'), focused: null, byKeys: false, /** What was scrolled into view, `[element, how]`. */ brought: [], hidden: false, scrollingElement: { scrollTop: 0 }, hasFocus: () => true,
    createElement: tag => new Element(doc, tag),
    getElementById: id => doc.body.querySelector(`#${id}`),
    querySelector: s => doc.body.querySelector(s), querySelectorAll: s => doc.body.querySelectorAll(s),
    changed: (el, name) => { for (const w of watchers) if (w.el === el && w.names.includes(name)) queueMicrotask(() => { if (watchers.includes(w)) w.fn([]); }); },
    /** What a browser says: an element that left the page or was turned off has no focus. */
    get activeElement() { return doc.focused?.isConnected && !doc.focused.disabled ? doc.focused : doc.body; },
    /** An event at `target`: window, then document, on the way down; and back up. */
    fire(type, target = doc.activeElement, more = {}) {
      let stopped = false;
      if (type === 'keydown' || type === 'mousedown') doc.byKeys = type === 'keydown';
      const event = {
        type, target, defaultPrevented: false, ...more,
        preventDefault() { event.defaultPrevented = true; }, stopPropagation() { stopped = true; }, stopImmediatePropagation() { stopped = true; event.ended = true; },
      };
      for (const [where, capture] of [['window', true], ['document', true], ['document', false], ['window', false]]) {
        for (const l of listeners.filter(x => x.target === where && x.type === type && x.capture === capture)) if (!event.ended) l.fn(event);
        if (stopped) break;
      }
      return event;
    },
  };
  link(doc, { body: new Element(doc, 'body') });
  class MutationObserver {
    constructor(fn) { this.fn = fn; }
    observe(el, { attributeFilter }) { this.watch = { el, names: attributeFilter, fn: this.fn }; watchers.push(this.watch); }
    disconnect() { watchers.splice(watchers.indexOf(this.watch), 1); }
  }
  return { doc, win: hear('window'), install: () => Object.assign(globalThis, { document: doc, MutationObserver, innerWidth: 1200, innerHeight: 800, requestAnimationFrame: fn => setImmediate(fn), performance: { now: () => 0 } }) };
}
