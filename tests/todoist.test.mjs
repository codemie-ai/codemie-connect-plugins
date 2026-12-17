// The Todoist plugin against a fake Todoist: what each operation asks Todoist, what it answers
// Connect, and the coded message each failure throws. Never calls the live API.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTodoist } from './helpers/fake-ctx.mjs';
import { fakeTodoist } from './helpers/fake-todoist.mjs';

const TOKEN = 'tok-secret-123';
const LEAKY_BODY = 'BODY-SHOULD-NOT-LEAK';

async function setup(settings = {}) {
  const todoist = fakeTodoist({ token: TOKEN });
  const { ops, fetches } = await loadTodoist({ settings: { token: TOKEN, ...settings }, todoist });
  return { todoist, ops, fetches };
}

/** The error `promise` rejects with. */
async function failure(promise) {
  try {
    await promise;
  } catch (e) {
    return e;
  }
  assert.fail('expected the operation to throw');
}

function clean(e) {
  assert.ok(!e.message.includes(TOKEN), 'the message carries no token');
  assert.ok(!e.message.includes(LEAKY_BODY), 'the message carries no response body');
}

test('apply registers exactly list, create, update, complete, remove', async () => {
  const { ops } = await setup();
  assert.deepEqual(Object.keys(ops).sort(), ['complete', 'create', 'list', 'remove', 'update']);
});

test('complete closes the task', async () => {
  const { todoist, ops } = await setup();
  const t = todoist.addTask({ content: 'Send the report' });
  await ops.complete({ id: t.id, requestId: 'r1' });
  assert.equal(t.checked, true);
  const close = todoist.requests.at(-1);
  assert.equal(close.path, `/tasks/${t.id}/close`);
  assert.equal(close.headers['X-Request-Id'], 'r1');
});

for (const [name, token] of [['missing', undefined], ['only whitespace', '   ']]) {
  test(`a token that is ${name} gives needs_token: and no fetch`, async () => {
    const todoist = fakeTodoist({ token: TOKEN });
    const { ops, fetches } = await loadTodoist({ settings: { token }, todoist });
    const e = await failure(ops.complete({ id: 't1', requestId: 'r1' }));
    assert.match(e.message, /^needs_token: /);
    assert.equal(fetches.length, 0);
  });
}

test('401 gives needs_token: Todoist rejected the token, unlike a missing token', async () => {
  const { todoist, ops } = await setup();
  todoist.failNext('POST /tasks/:id/close', { status: 401, body: LEAKY_BODY });
  const rejected = await failure(ops.complete({ id: 't1', requestId: 'r1' }));
  assert.match(rejected.message, /^needs_token: Todoist rejected the token/);
  clean(rejected);
  const { ops: noToken } = await loadTodoist({ settings: { token: '' }, todoist });
  const absent = await failure(noToken.complete({ id: 't1', requestId: 'r1' }));
  assert.notEqual(absent.message, rejected.message);
});

test('403 on a write to one task is refused', async () => {
  const { todoist, ops } = await setup();
  todoist.failNext('POST /tasks/:id/close', { status: 403, body: LEAKY_BODY });
  const e = await failure(ops.complete({ id: 't1', requestId: 'r1' }));
  assert.match(e.message, /^refused: /);
  clean(e);
});

test('429 gives rate_limited: with Retry-After, else 60', async () => {
  const { todoist, ops } = await setup();
  todoist.failNext('POST /tasks/:id/close', { status: 429, headers: { 'Retry-After': '7' }, body: LEAKY_BODY });
  const e = await failure(ops.complete({ id: 't1', requestId: 'r1' }));
  assert.match(e.message, /^rate_limited:7: /);
  clean(e);
  todoist.failNext('POST /tasks/:id/close', { status: 429 });
  assert.match((await failure(ops.complete({ id: 't1', requestId: 'r1' }))).message, /^rate_limited:60: /);
});

test('404 gives not_found:, and so does closing a closed task', async () => {
  const { todoist, ops } = await setup();
  todoist.failNext('POST /tasks/:id/close', { status: 404, body: LEAKY_BODY });
  const e = await failure(ops.complete({ id: 't1', requestId: 'r1' }));
  assert.match(e.message, /^not_found: /);
  clean(e);
  const t = todoist.addTask({ checked: true });
  assert.match((await failure(ops.complete({ id: t.id, requestId: 'r2' }))).message, /^not_found: /);
});

test('500, a throwing fetch and an unreadable body each give offline:', async () => {
  const { todoist, ops } = await setup();
  todoist.failNext('POST /tasks/:id/close', { status: 500, body: LEAKY_BODY });
  todoist.failNext('POST /tasks/:id/close', { throws: `connect ECONNREFUSED ${LEAKY_BODY}` });
  todoist.failNext('POST /tasks/:id/close', { status: 200, body: '<html>' });
  for (let i = 0; i < 3; i++) {
    const e = await failure(ops.complete({ id: 't1', requestId: `r${i}` }));
    assert.match(e.message, /^offline: /);
    clean(e);
  }
});

test('any other status gives refused:', async () => {
  const { todoist, ops } = await setup();
  todoist.failNext('POST /tasks/:id/close', { status: 418, body: LEAKY_BODY });
  const e = await failure(ops.complete({ id: 't1', requestId: 'r1' }));
  assert.match(e.message, /^refused: /);
  clean(e);
});

test('remove deletes the task', async () => {
  const { todoist, ops } = await setup();
  const t = todoist.addTask();
  await ops.remove({ id: t.id, requestId: 'r1' });
  assert.equal(todoist.tasks.length, 0);
  assert.equal(todoist.requests.at(-1).method, 'DELETE');
});

test('remove of a missing task succeeds', async () => {
  const { ops } = await setup();
  await ops.remove({ id: 'gone', requestId: 'r1' });
});
