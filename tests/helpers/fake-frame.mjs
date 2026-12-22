// The CodeMie plugin's page as Connect's frame runs it, without a DOM: `client.js` gets a `ctx`
// that keeps what it adds, and a page is the HTML its `render()` gives.
//
//   const frame = await openFrame(t, { codemie: fakeCodemie(t) });
//   let html = await frame.show('assistants');            // or show('assistants', 'as-ledger')
//   html = await frame.click('fav', { id: 'as-ledger' }); // a click on [data-act=fav][data-id=…]
//   html = await frame.type('find', 'tide', { kind: 'assistants' });
//   frame.went, frame.notices, frame.copied               // ctx.go, ctx.ui.notice, ctx.ui.copy
import { apply } from '../../plugins/codemie/client.js';
import { dispatch, leave } from '../../plugins/codemie/ui/kit.js';

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

/** Lets the calls under way end: a fake answers within a few turns of the event loop. */
export const settle = async () => { for (let i = 0; i < 4; i += 1) await new Promise(r => setImmediate(r)); };

/** An element as a handler sees it: what it carries and what was typed in it. */
export const element = (data = {}, value = '') => ({
  dataset: { ...data }, value, checked: value === true, disabled: false,
  getAttribute: () => null, setAttribute() {}, closest: () => null, focus() {}, matches: () => false,
});

export async function openFrame(t, { codemie, commands = {}, settings = {} } = {}) {
  const frame = { went: [], notices: [], copied: [], hosted: [], styles: [], palette: [], slots: {}, sections: {}, activities: [], sheet: null, listeners: [] };
  const kept = { assistant: '', steps: 'summary', notify: true, budget: true, ...settings };
  const host = {
    settings: () => ({ ...kept }), set: ({ key, value }) => { kept[key] = value; return { ...kept }; },
    showing: () => null, account: () => null, notes: () => ({ title: 'Planning', text: 'We chose *tea*.' }), ...commands,
  };
  let where = { view: '', section: '', route: '' };
  let at = null;
  const unload = [];
  const ctx = {
    id: 'codemie', host: { name: 'CodeMie Connect', version: '3.2.0', engine: '0.10.7' },
    codemie: { call: codemie.call },
    call: async (name, args = {}) => {
      frame.hosted.push({ name, args });
      if (!host[name]) throw Object.assign(new Error(`no command ${name}`), { code: 'not_found' });
      return host[name](args);
    },
    render: () => { frame.draws = (frame.draws ?? 0) + 1; },
    listen: (type, fn) => frame.listeners.push([type, fn]),
    listenWindow: (type, fn) => frame.listeners.push([type, fn]),
    onUnload: fn => unload.push(fn),
    onFileDrop: fn => { frame.drop = fn; },
    activities: { add: a => frame.activities.push(a) },
    settings: { add: () => {}, section: s => { frame.sections[s.id] = s; } },
    slots: { add: (name, item) => { (frame.slots[name] ??= []).push(item); }, list: () => ['call.header', 'call.menu', 'call.minutes'] },
    palette: { add: item => frame.palette.push(item) },
    widgets: { draw: () => {} },
    where: () => ({ ...where }),
    go: (route, opts) => {
      frame.went.push(route);
      const [id, ...rest] = String(route).split('/');
      if (frame.activities.some(a => a.id === id)) place(id, rest.join('/'));
      return opts;
    },
    ui: {
      esc, relDay: iso => String(iso).slice(0, 10), ago: iso => `since ${String(iso).slice(0, 10)}`,
      patch: () => {}, notice: text => frame.notices.push(text), copy: text => frame.copied.push(text),
      style: css => frame.styles.push(css), sheet: (html, opts) => { frame.sheet = { html, ...opts }; return element(); },
      closeSheet: () => { frame.sheet = null; },
    },
  };
  function place(id, route = '') {
    at = frame.activities.find(a => a.id === id);
    where = { view: `codemie:${id}`, section: '', route };
    at.render();
  }
  frame.html = () => at.render();
  frame.show = async (id, route) => { place(id, route); await settle(); return frame.html(); };
  frame.section = async (id = 'main') => { where = { view: 'settings', section: `codemie:${id}`, route: '' }; for (let i = 0; i < 3; i += 1) { frame.sections[id].render(); await settle(); } return frame.sections[id].render(); };
  frame.hide = async () => { leave(); await settle(); };
  frame.click = async (name, data = {}, value = '') => { dispatch(name, element(data, value), { preventDefault() {}, stopPropagation() {} }); await settle(); return at?.render() ?? ''; };
  frame.type = frame.change = (name, value, data = {}) => frame.click(name, data, value);
  t.after(() => { for (const fn of unload) fn(); });
  await apply(ctx);
  await settle();
  return frame;
}
