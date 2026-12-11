// The rules every plugin here keeps, so both apps read this marketplace: its ids agree, its
// manifests stay within Echo's limits, and the Connect features it turns on are ones CodeMie
// Connect knows. Run with `node --test tests/*.test.mjs` (scripts/check.sh does).
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const market = JSON.parse(readFileSync(join(ROOT, 'echo-marketplace.json'), 'utf8'));
const folders = readdirSync(join(ROOT, 'plugins'), { withFileTypes: true })
  .filter(d => d.isDirectory())
  .map(d => d.name)
  .sort();
const manifest = id => JSON.parse(readFileSync(join(ROOT, 'plugins', id, 'echo-plugin.json'), 'utf8'));
const chars = s => [...String(s ?? '')].length;

/** The `uses` keys Echo's plugin API documents ("`uses` and the permission sheet"). */
const ECHO_USES = [
  'ai', 'brain_source', 'channel', 'claude', 'deliver', 'deliver_provider', 'echo', 'events', 'export', 'files',
  'folders', 'm365', 'me', 'microphone', 'network', 'plugins', 'schedule', 'scripts', 'sessions', 'signin',
  'skills', 'speech', 'work',
];
/** The features CodeMie Connect lets a plugin turn on (its `plugins::features::FEATURES`). */
const CONNECT_FEATURES = ['recording'];

test('every plugin folder id equals its manifest id and marketplace id', () => {
  const listed = market.plugins.map(p => p.id).sort();
  assert.deepEqual(listed, folders, 'the marketplace lists each folder under plugins/, once');
  for (const p of market.plugins) {
    assert.equal(p.source.replace(/^\.\//, ''), `plugins/${p.id}`, `${p.id}: its source is its folder`);
    assert.equal(manifest(p.id).id, p.id, `${p.id}: its manifest names it so`);
  }
  for (const id of market.featured) assert.ok(listed.includes(id), `${id} is featured and listed`);
});

test("manifests keep Echo's rules", () => {
  for (const id of folders) {
    const m = manifest(id);
    assert.match(m.id, /^[a-z0-9-]{1,40}$/, `${id}: id`);
    assert.ok(!m.id.startsWith('-'), `${id}: id starts with a letter or digit`);
    assert.ok(chars(m.name.trim()) >= 1 && chars(m.name) <= 60, `${id}: name is 1-60 characters`);
    assert.match(m.version, /^\d+\.\d+\.\d+$/, `${id}: version is X.Y.Z`);
    assert.ok(chars(m.summary) <= 240, `${id}: summary is at most 240 characters`);
    if (m.icon !== undefined) {
      assert.match(m.icon, /^[a-z0-9._/-]+\.svg$/, `${id}: icon is an .svg named plainly`);
      const icon = join(ROOT, 'plugins', id, m.icon);
      assert.ok(existsSync(icon) && statSync(icon).size <= 16 * 1024, `${id}: icon is in the plugin, at most 16 KB`);
    }
    for (const key of Object.keys(m.uses ?? {})) assert.ok(ECHO_USES.includes(key), `${id}: uses.${key} is a key Echo knows`);
  }
});

test('connect.features are known to Connect', () => {
  for (const id of folders) {
    const c = manifest(id).connect;
    if (c === undefined) continue;
    if (c.min !== undefined) assert.match(c.min, /^\d+\.\d+\.\d+$/, `${id}: connect.min is X.Y.Z`);
    assert.ok(Array.isArray(c.features), `${id}: connect.features is a list`);
    for (const f of c.features) assert.ok(CONNECT_FEATURES.includes(f), `${id}: Connect knows the feature "${f}"`);
  }
});
