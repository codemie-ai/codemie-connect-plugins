// The CodeMie plugin's page as Connect's frame runs it. `client.js` gets a `ctx` that keeps what it
// adds, and draws when Connect would: once after `ctx.render()` (not while it draws), and for a
// page or route Connect shows. A page that forgets to ask for a redraw stays as it was, here too.
//
//   const frame = await openFrame(t, { codemie: fakeCodemie(t) });
//   let html = await frame.show('assistants');            // or show('assistants', 'as-ledger')
//   html = await frame.click('fav', { id: 'as-ledger' }); // the drawn [data-act=fav][data-id=…]
//   html = await frame.type('find', 'tide');              // typing in [data-input=find]
//   html = await frame.change('filter', 'name', { name: 'sort' });
//   frame.html()                                          // what was drawn last
//   frame.menu(), frame.sheet, frame.doc                  // the open menu's HTML, the sheet, the page
//   await frame.key('Escape')                             // at what has the focus
//   await frame.write('Hello'); await frame.key('Enter')  // in the message box
//   await frame.dropFiles([{ file: 'h-1', name: 'plan.pdf', size: 900 }]); await frame.paste({ files: [file] })
//   await frame.follow('Edit in CodeMie')                 // a link by its words; frame.opened has it
//   frame.went, frame.notices, frame.copied               // ctx.go, ctx.ui.notice, ctx.ui.copy
//   frame.draws, frame.paints                             // how often the page, or a part of it, was drawn
//   frame.sheets, frame.pictures                          // the style sheets' rules; see fake-pictures.mjs
//
// A click on something that isn't drawn fails the test. So does a page whose state has changed since
// it was drawn: nobody called `redraw()`.
import assert from 'node:assert/strict';
import { apply } from '../../plugins/codemie/client.js';
import { createPage, parse, patch } from './fake-dom.mjs';
import { fakePictures, fakeSheet } from './fake-pictures.mjs';

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

/** What a person sees in `el`, as text to compare: attributes in one order, a field with the value
 *  it holds, the field `typing` without. */
const seen = (el, typing) => el.childNodes.map(n => {
  if (n.nodeType === 3) return n.nodeValue;
  const field = ['INPUT', 'TEXTAREA'].includes(n.tagName);
  const attributes = [...n.map].filter(([k, v]) => !(field && k === 'value') && !(k === 'aria-expanded' && v === 'true'));
  if (field) attributes.push(['value', n === typing ? '…' : n.value]);
  return `<${n.tagName.toLowerCase()}${attributes.sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => ` ${k}="${v}"`).join('')}>${field ? '' : `${seen(n, typing)}</>`}`;
}).join('');
/** The way from `root` down to `el`, as positions; null when it isn't in there. */
function placeIn(root, el) {
  const path = [];
  for (let at = el; at !== root; at = at.parentNode) {
    if (!at?.parentNode) return null;
    path.unshift(at.parentNode.childNodes.indexOf(at));
  }
  return path;
}

/** Lets the calls under way end: a fake answers within a few turns of the event loop. */
export const settle = async () => { for (let i = 0; i < 4; i += 1) await new Promise(r => setImmediate(r)); };

export async function openFrame(t, { codemie, commands = {}, settings = {} } = {}) {
  const { doc, win, install } = createPage();
  install();
  const frame = { doc, went: [], notices: [], copied: [], opened: [], hosted: [], styles: [], sheets: [], palette: [], slots: {}, cards: [], sections: [], activities: [], sheet: null, errors: [], draws: 0, paints: 0 };
  frame.pictures = fakePictures(doc);
  const kept = { assistant: '', steps: 'summary', notify: true, budget: true, ...settings };
  const host = {
    settings: () => ({ ...kept }), set: ({ key, value }) => { kept[key] = value; return { ...kept }; },
    showing: () => null, account: () => null, notes: () => ({ title: 'Planning', text: 'We chose *tea*.' }), ...commands,
  };
  const main = doc.createElement('main');
  doc.body.append(main);
  frame.main = main;

  // ---------------------------------------------------------------- drawing
  let where = { view: '', section: '', route: '' };
  let view = null;
  let drawing = false;
  let queued = false;
  let last = '';
  /** The page's HTML. A part that couldn't be drawn (`safe()` in ui/kit.js) is a failure in every test. */
  function render() {
    const html = String(view.render() ?? '');
    if (html.includes('class="failed')) frame.errors.push(new Error('a part of the page can’t be drawn'));
    return html;
  }
  function draw() {
    queued = false;
    frame.draws += 1;
    doc.body.setAttribute('data-view', where.view === 'settings' ? 'card' : view ? 'activity' : 'none');
    if (where.view !== 'settings' && view?.editing?.()) return;
    drawing = true;
    try {
      last = view ? render() : '';
    } catch (e) {
      // As in Connect: the page goes for the reason.
      last = `<p class="error">${esc(e.message)}</p>`;
      frame.errors.push(e);
    } finally {
      drawing = false;
    }
    patch(main, last);
    if (!view) doc.scrollingElement.scrollTop = 0;
    view?.after?.(main);
    for (const a of frame.activities) a.badge?.();
  }
  /** What is on screen is what the page would draw now (what is typed in the field with the focus,
   *  and the mark of an open menu, aside). */
  function check() {
    if (!view || view.editing?.()) return;
    drawing = true;
    try {
      const place = placeIn(main, doc.activeElement);
      const [is, should] = [main, parse(doc, render())].map(root => seen(root, place?.reduce((el, n) => el?.childNodes[n], root)));
      if (is === should) return;
      let at = 0;
      while (is[at] === should[at]) at += 1;
      assert.fail(`the page has changed and nobody asked for a redraw\n  on screen: …${is.slice(Math.max(0, at - 80), at + 120)}\n  its state: …${should.slice(Math.max(0, at - 80), at + 120)}`);
    } finally {
      drawing = false;
    }
  }
  const drawSoon = () => { if (!queued) { queued = true; queueMicrotask(draw); } };
  function show(next, at) { view = next; where = at; drawSoon(); }
  const place = (id, route = '') => show(frame.activities.find(a => a.id === id), { view: `codemie:${id}`, section: '', route });

  // ---------------------------------------------------------------- the sheet
  function closeSheet(tell) {
    const { sheet } = frame;
    if (!sheet) return;
    frame.sheet = null;
    sheet.box.parentNode.remove();
    sheet.back.focus();
    if (tell) sheet.onClose?.();
  }
  // Connect hears the keys first.
  doc.addEventListener('keydown', event => {
    if (!frame.sheet || event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    closeSheet(true);
  }, true);
  // A link opens through Connect's window, once the plugin's own listeners are done with the click.
  win.addEventListener('click', event => {
    const link = event.target.closest('a[href]');
    if (link && !event.defaultPrevented) frame.opened.push(link.getAttribute('href'));
  });

  const own = [];
  const ctx = {
    id: 'codemie', host: { name: 'CodeMie Connect', version: '3.2.0', engine: '0.10.7' },
    codemie: { call: (op, args) => codemie.call(op, JSON.parse(JSON.stringify(args ?? {}))) },
    call: async (name, args = {}) => {
      frame.hosted.push({ name, args });
      if (!host[name]) throw Object.assign(new Error(`no command ${name}`), { code: 'not_found' });
      return host[name](args);
    },
    render: () => { if (!drawing) drawSoon(); },
    listen: (type, fn, opts) => doc.addEventListener(type, fn, opts),
    listenWindow: (type, fn, opts) => win.addEventListener(type, fn, opts),
    onUnload: fn => own.push(fn),
    onFileDrop: fn => { frame.drop = fn; },
    activities: { add: a => { frame.activities.push(a); drawSoon(); } },
    settings: {
      add: card => {
        if (typeof card?.render !== 'function') throw new Error('A settings card needs render()');
        frame.cards.push(card);
        drawSoon();
      },
      section: s => { frame.sections.push(s); },
    },
    slots: { add: (name, item) => { (frame.slots[name] ??= []).push(item); }, list: () => ['call.header', 'call.menu', 'call.minutes'] },
    palette: { add: item => frame.palette.push(item) },
    widgets: { draw: () => {} },
    where: () => ({ ...where }),
    // Connect's window changes the address and then shows the page; nothing when it stays.
    go: hash => {
      const route = String(hash);
      frame.went.push(route);
      const [id, ...rest] = route.split('/');
      if (frame.activities.some(a => a.id === id) && (where.view !== `codemie:${id}` || where.route !== rest.join('/'))) setImmediate(() => place(id, rest.join('/')));
    },
    ui: {
      esc, patch: (el, html) => { frame.paints += 1; patch(el, html); }, relDay: iso => String(iso).slice(0, 10), ago: iso => `since ${String(iso).slice(0, 10)}`,
      notice: text => frame.notices.push(text), copy: text => frame.copied.push(text), style: css => { frame.styles.push(css); frame.sheets.push(fakeSheet()); return { sheet: frame.sheets.at(-1) }; },
      sheet: (html, { label, onClose } = {}) => {
        if (!frame.sheet) {
          const scrim = doc.createElement('div');
          const box = doc.createElement('div');
          box.className = 'td-dialog plug-sheet';
          scrim.append(box);
          doc.body.append(scrim);
          frame.sheet = { box, back: doc.activeElement };
        }
        Object.assign(frame.sheet, { html, label, onClose });
        patch(frame.sheet.box, html);
        frame.sheet.box.querySelector('a[href],button,input')?.focus();
        return frame.sheet.box;
      },
      closeSheet: () => closeSheet(false),
    },
  };

  // ---------------------------------------------------------------- what a test does
  /** The drawn element that carries `data-<by>=name` and these `data-…` values. */
  function drawn(by, name, data) {
    const all = doc.querySelectorAll(`[data-${by}=${name}]`);
    const el = all.find(x => Object.entries(data).every(([k, v]) => x.dataset[k] === String(v)));
    assert.ok(el, `nothing on screen has data-${by}="${name}" with ${JSON.stringify(data)}`);
    return el;
  }
  frame.find = (name, data = {}) => drawn('act', name, data);
  const rest = async () => { await settle(); check(); return last; };
  frame.html = () => { check(); return last; };
  frame.menu = () => doc.querySelector('.pop')?.innerHTML ?? '';
  frame.show = (id, route) => { place(id, route); return rest(); };
  /** Settings → Plugins → CodeMie: Connect draws the plugin's head there, then its card, then the fields of `save`. */
  frame.card = () => { show(frame.cards.at(-1), { view: 'settings', section: 'plugins', route: '' }); return rest(); };
  /** The user changes a setting in Connect's own field: a card that names it hears so. */
  frame.save = (key, value) => {
    kept[key] = value;
    const card = frame.cards.at(-1);
    if (card.settings?.some(x => (x.key ?? x) === key)) Promise.resolve(card.changed?.(key)).catch(e => frame.errors.push(e));
    drawSoon();
    return rest();
  };
  frame.hide = () => { show(null, { view: '', section: '', route: '' }); return rest(); };
  frame.scroll = top => { doc.scrollingElement.scrollTop = top; doc.fire('scroll', doc.body); };
  const press = async (el, type, value) => {
    el.focus();
    if (value !== undefined) el.value = value;
    if (type === 'click') doc.fire('mousedown', el);
    if (!el.disabled) doc.fire(type, el);
    return rest();
  };
  frame.click = (name, data = {}) => press(drawn('act', name, data), 'click');
  frame.change = (name, value, data = {}) => press(drawn('act', name, data), 'change', value);
  frame.type = (name, value, data = {}) => {
    const el = drawn('input', name, data);
    // The browser takes no more letters than the field may have.
    return press(el, 'input', value.slice(0, el.getAttribute('maxlength') ?? undefined));
  };
  frame.write = text => frame.type('draft', text);
  frame.dropFiles = files => { frame.drop(files); return rest(); };
  frame.paste = async ({ files = [], text = '' }) => { const event = doc.fire('paste', doc.activeElement, { clipboardData: { files, getData: () => text } }); await rest(); return event; };
  frame.follow = words => {
    const el = doc.querySelectorAll('a[href]').find(a => a.textContent.includes(words));
    assert.ok(el, `no link on screen says “${words}”`);
    return press(el, 'click');
  };
  frame.key = async (key, more = {}) => { const event = doc.fire('keydown', doc.activeElement, { key, ...more }); await rest(); return event; };

  /** The plugin is switched off, or loaded anew. */
  frame.unload = () => { for (const fn of own.splice(0)) fn(); };
  t.after(() => {
    frame.unload();
    assert.deepEqual(frame.errors, [], 'every page could be drawn');
  });
  await apply(ctx);
  await settle();
  return frame;
}
