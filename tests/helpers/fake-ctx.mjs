// Loads the Todoist plugin the way Connect does: its main.js as one module, `apply(ctx)` called
// with settings, http and tasks, and the operations it hands to `ctx.tasks.provide` kept.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const PLUGIN = fileURLToPath(new URL('../../plugins/todoist/', import.meta.url));
let loads = 0;

export async function loadTodoist({ settings = {}, todoist } = {}) {
  const manifest = JSON.parse(readFileSync(`${PLUGIN}plugin.json`, 'utf8'));
  const defaults = Object.fromEntries((manifest.settings ?? []).map(s => [s.key, s.default]));
  const values = { ...defaults, ...settings };
  const fetches = [];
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
  };

  // A fresh module each load, so no state carries from one test to the next.
  const source = `${readFileSync(`${PLUGIN}main.js`, 'utf8')}\n// load ${++loads}\n`;
  const mod = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
  await mod.apply(ctx);
  return { ops, fetches, settings: values };
}
