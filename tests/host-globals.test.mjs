// The Todoist plugin in a realm with only the ECMAScript built-ins, as in Connect's QuickJS host,
// so a plugin that leans on a browser or Node global (URLSearchParams, URL, TextEncoder,
// structuredClone, timers, fetch) fails here rather than in Connect. Never calls the live API.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { loadTodoist } from './helpers/fake-ctx.mjs';
import { fakeTodoist } from './helpers/fake-todoist.mjs';

const TOKEN = 'tok-secret-123';
const HOST_LACKS = [
  'URL', 'URLSearchParams', 'TextEncoder', 'TextDecoder', 'structuredClone', 'atob', 'btoa',
  'Buffer', 'fetch', 'Headers', 'AbortController', 'setTimeout', 'setInterval', 'queueMicrotask',
  'process', 'require',
];

async function setup(settings = {}) {
  const todoist = fakeTodoist({ token: TOKEN });
  const { ops } = await loadTodoist({ settings: { token: TOKEN, ...settings }, todoist, bare: true });
  return { todoist, ops };
}

async function failure(promise) {
  try {
    await promise;
  } catch (e) {
    return e;
  }
  assert.fail('expected the operation to throw');
}

test('the bare realm has none of the globals the host lacks', () => {
  const realm = vm.createContext({});
  for (const name of HOST_LACKS) assert.equal(vm.runInContext(`typeof ${name}`, realm), 'undefined', name);
});

test('list reads every page with only ECMAScript built-ins', async () => {
  const { todoist, ops } = await setup();
  todoist.addTask({ content: 'Write the plan', due: '2026-12-20' });
  const { tasks } = await ops.list();
  assert.deepEqual(Array.from(tasks, t => t.text), ['Write the plan']);
  assert.equal(todoist.requests.at(-1).query.limit, '200');
});

test('list of the Project looks it up with only ECMAScript built-ins', async () => {
  const { todoist, ops } = await setup({ scope: 'project' });
  const connect = todoist.addProject('Connect');
  todoist.addTask({ content: 'In the Project', project_id: connect.id });
  const { tasks } = await ops.list();
  assert.deepEqual(Array.from(tasks, t => t.text), ['In the Project']);
  assert.equal(todoist.requests.at(-1).query.project_id, connect.id);
});

test('create files the task with only ECMAScript built-ins', async () => {
  const { todoist, ops } = await setup();
  const item = await ops.create({ text: 'Book the room', key: 'rec-7', requestId: 'req-7' });
  assert.equal(item.text, 'Book the room');
  assert.equal(todoist.tasks.length, 1);
});

test('a rejected token and a 429 keep their coded messages with only ECMAScript built-ins', async () => {
  const { todoist, ops } = await setup();
  todoist.failNext('GET /tasks', { status: 401 });
  assert.match((await failure(ops.list())).message, /^needs_token: Todoist rejected/);
  todoist.failNext('GET /tasks', { status: 429, headers: { 'Retry-After': '7' } });
  assert.match((await failure(ops.list())).message, /^rate_limited:7: /);
});
