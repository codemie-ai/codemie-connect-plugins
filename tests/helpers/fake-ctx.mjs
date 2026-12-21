// Loads the Todoist plugin the way Connect does: its main.js as one module, `apply(ctx)` called
// with settings, http and tasks, and the operations it hands to `ctx.tasks.provide` kept.
// `bare: true` runs it in a realm with only the ECMAScript built-ins, as Connect's QuickJS host does.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const PLUGIN = fileURLToPath(new URL('../../plugins/todoist/', import.meta.url));
let loads = 0;

export async function loadTodoist({ settings = {}, todoist, bare = false } = {}) {
  const manifest = JSON.parse(readFileSync(`${PLUGIN}plugin.json`, 'utf8'));
  const defaults = Object.fromEntries((manifest.settings ?? []).map(s => [s.key, s.default]));
  const values = { ...defaults, ...settings };
  const fetches = [];
  const commands = {};
  let ops = null;

  const ctx = {
    settings: { get: key => values[key] },
    http: {
      fetch: async (url, opts) => {
        fetches.push({ url, ...opts });
        return todoist.handle(url, opts);
      },
    },
    tasks: {
      provide: given => {
        ops = given;
      },
    },
    command: (name, fn) => {
      commands[name] = fn;
    },
  };

  // A fresh module each load, so no state carries from one test to the next.
  const source = `${readFileSync(`${PLUGIN}main.js`, 'utf8')}\n// load ${++loads}\n`;
  const apply = bare
    ? applyInBareRealm(source)
    : (await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`)).apply;
  await apply(ctx);
  return { ops, commands, fetches, settings: values };
}

/** main.js's `apply`, evaluated in a fresh realm that has no Node or browser globals. */
function applyInBareRealm(source) {
  const script = source.replace(/^export function apply\(/m, 'function apply(');
  return vm.runInContext(`${script}\n;apply`, vm.createContext({}));
}
