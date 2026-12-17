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

// list

const byText = (tasks, text) => tasks.find(t => t.text === text);

test('list returns every open task in scope with its due date', async () => {
  const { todoist, ops } = await setup();
  const work = todoist.addProject('Work');
  const home = todoist.addProject('Home');
  todoist.addTask({ content: 'Write the plan', project_id: work.id, due: '2026-12-20', labels: ['focus'] });
  todoist.addTask({ content: 'Water plants', project_id: home.id });
  todoist.addTask({ content: 'Done already', project_id: home.id, checked: true });
  const { tasks } = await ops.list();
  assert.deepEqual(tasks.map(t => t.text).sort(), ['Water plants', 'Write the plan']);
  const plan = byText(tasks, 'Write the plan');
  assert.equal(plan.due, '2026-12-20');
  assert.deepEqual(plan.labels, ['focus']);
  assert.equal(plan.kind, 'task');
  assert.equal(plan.url, `https://app.todoist.com/app/task/${plan.id}`);
  assert.ok(plan.updatedAt);
  assert.equal(byText(tasks, 'Water plants').due, null);
  assert.ok(todoist.requests.every(r => r.path === '/tasks'), 'scope all reads only the task list');
});

test('scope project lists only the Project and never creates it', async () => {
  const { todoist, ops } = await setup({ scope: 'project' });
  const other = todoist.addProject('Other');
  todoist.addTask({ content: 'Elsewhere', project_id: other.id });
  assert.deepEqual(await ops.list(), { tasks: [] }, 'no Project means no tasks');
  assert.equal(todoist.projects.length, 1, 'list does not create the Project');
  const connect = todoist.addProject('Connect');
  todoist.addTask({ content: 'In the Project', project_id: connect.id });
  const { tasks } = await ops.list();
  assert.deepEqual(tasks.map(t => t.text), ['In the Project']);
  assert.equal(todoist.requests.at(-1).query.project_id, connect.id);
});

test('three pages of 200 are all read', async () => {
  const { todoist, ops } = await setup();
  for (let i = 0; i < 600; i++) todoist.addTask({ content: `Task ${i}` });
  const { tasks } = await ops.list();
  assert.equal(tasks.length, 600);
  const reads = todoist.requests.filter(r => r.path === '/tasks');
  assert.equal(reads.length, 3);
  assert.ok(reads.every(r => r.query.limit === '200'));
});

test('the Project lookup reads every page of projects', async () => {
  const { todoist, ops } = await setup({ scope: 'project' });
  for (let i = 0; i < 250; i++) todoist.addProject(`Project ${i}`);
  const connect = todoist.addProject('Connect');
  todoist.addTask({ content: 'Found', project_id: connect.id });
  assert.deepEqual((await ops.list()).tasks.map(t => t.text), ['Found']);
});

test('5,001 tasks throw refused: naming Show', async () => {
  const { todoist, ops } = await setup();
  for (let i = 0; i < 5001; i++) todoist.addTask({ content: `Task ${i}` });
  const e = await failure(ops.list());
  assert.match(e.message, /^refused: .*Show/);
});

test('text and notes are cut to 2,000 and 20,000 code points, never inside an emoji', async () => {
  const { todoist, ops } = await setup();
  todoist.addTask({ content: `${'a'.repeat(1999)}😀😀`, description: `${'b'.repeat(19999)}😀tail` });
  const [t] = (await ops.list()).tasks;
  assert.equal([...t.text].length, 2000);
  assert.ok(t.text.endsWith('a😀'));
  assert.equal([...t.notes].length, 20000);
  assert.ok(t.notes.endsWith('b😀'));
});

test('a due date with a time comes back as the day', async () => {
  const { todoist, ops } = await setup();
  todoist.addTask({ content: 'Call', due: { date: '2026-12-20T10:00:00', string: 'Dec 20 10am', is_recurring: false } });
  assert.equal((await ops.list()).tasks[0].due, '2026-12-20');
});

test('403 on list gives needs_token:', async () => {
  const { todoist, ops } = await setup();
  todoist.failNext('GET /tasks', { status: 403, body: LEAKY_BODY });
  const e = await failure(ops.list());
  assert.match(e.message, /^needs_token: /);
  clean(e);
});

test('403 on the Project lookup gives needs_token:', async () => {
  const { todoist, ops } = await setup({ scope: 'project' });
  todoist.failNext('GET /projects', { status: 403 });
  assert.match((await failure(ops.list())).message, /^needs_token: /);
});

test('a labelled 1.1.0 task gives key, meetingId and owner', async () => {
  const { todoist, ops } = await setup();
  todoist.addTask({
    content: 'Pavel: send the budget',
    labels: ['connect', 'waiting'],
    description: 'Bring numbers\nkey: rec-1\nmeeting: m-42\nowner: Pavel Petrov <pavel@example.com>\nsource: https://example.com/thread',
  });
  const [t] = (await ops.list()).tasks;
  assert.equal(t.key, 'rec-1');
  assert.equal(t.meetingId, 'm-42');
  assert.deepEqual(t.owner, { name: 'Pavel Petrov', address: 'pavel@example.com' });
  assert.equal(t.source, 'https://example.com/thread');
  assert.equal(t.notes, 'Bring numbers');
  assert.equal(t.kind, 'waiting');
});

test('keyed description without the label has no key or owner', async () => {
  const { todoist, ops } = await setup();
  todoist.addTask({ content: 'Mine', labels: ['other'], description: 'Keep this\nkey: rec-1\nowner: Pavel <pavel@example.com>\nmeeting: m-1' });
  const [t] = (await ops.list()).tasks;
  assert.equal(t.key, undefined);
  assert.equal(t.owner, undefined);
  assert.equal(t.meetingId, undefined);
  assert.equal(t.notes, 'Keep this');
});

test('decorated marker lines count, and the last of each kind wins', async () => {
  const { todoist, ops } = await setup();
  todoist.addTask({
    content: 'Decorated',
    labels: ['connect'],
    description: '**Key:** old\n_KEY_: k1\n**Meeting**: m-9\n  owner : Ann <ann@example.com>',
  });
  const [t] = (await ops.list()).tasks;
  assert.equal(t.key, 'k1');
  assert.equal(t.meetingId, 'm-9');
  assert.deepEqual(t.owner, { name: 'Ann', address: 'ann@example.com' });
  assert.equal(t.notes, null);
});

test('a marker-like line that does not count is no owner and is stripped from notes', async () => {
  const { todoist, ops } = await setup();
  todoist.addTask({ content: 'Plain', labels: ['connect'], description: 'Agenda\nOwner: Alice\nkey: k2\nsource: http://insecure.example.com' });
  const [t] = (await ops.list()).tasks;
  assert.equal(t.key, 'k2');
  assert.equal(t.owner, undefined);
  assert.equal(t.source, undefined);
  assert.equal(t.notes, 'Agenda');
});

test('a waiting prefix is stripped, but "Re: budget" on a plain task is kept', async () => {
  const { todoist, ops } = await setup();
  todoist.addTask({ content: 'Olga: the slides', labels: ['waiting'] });
  todoist.addTask({ content: 'Re: budget', labels: ['budget'] });
  const { tasks } = await ops.list();
  assert.ok(byText(tasks, 'the slides'));
  assert.equal(byText(tasks, 'Re: budget').kind, 'budget');
});

test('the same id across two lists', async () => {
  const { todoist, ops } = await setup();
  todoist.addTask({ content: 'Stable' });
  const first = (await ops.list()).tasks[0].id;
  const second = (await ops.list()).tasks[0].id;
  assert.equal(first, second);
});

test('a change made in the fake shows up in the next list', async () => {
  const { todoist, ops } = await setup();
  const t = todoist.addTask({ content: 'Before' });
  await ops.list();
  t.content = 'After';
  t.due = { date: '2026-12-24', string: 'Dec 24', is_recurring: false };
  todoist.addTask({ content: 'New one' });
  const { tasks } = await ops.list();
  assert.equal(byText(tasks, 'After').due, '2026-12-24');
  assert.ok(byText(tasks, 'New one'));
});
