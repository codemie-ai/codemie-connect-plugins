// The Todoist plugin against a fake Todoist: what each operation asks Todoist, what it answers
// Connect, and the coded message each failure throws. Never calls the live API.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTodoist } from './helpers/fake-ctx.mjs';
import { fakeTodoist } from './helpers/fake-todoist.mjs';

const TOKEN = 'tok-secret-123';
const TOKEN_2 = 'tok-secret-456';
const LEAKY_BODY = 'BODY-SHOULD-NOT-LEAK';

async function setup(settings = {}) {
  const todoist = fakeTodoist({ token: [TOKEN, TOKEN_2] });
  const loaded = await loadTodoist({ settings: { token: TOKEN, ...settings }, todoist });
  return { todoist, ops: loaded.ops, fetches: loaded.fetches, settings: loaded.settings };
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

// create

const count = (todoist, method, path) => todoist.requests.filter(r => r.method === method && r.path === path).length;

/** Waits until the fake has seen a request matching `method` and `path`. */
async function seen(todoist, method, path) {
  for (let i = 0; i < 1000 && count(todoist, method, path) === 0; i++) await new Promise(r => setImmediate(r));
  assert.ok(count(todoist, method, path) > 0, `${method} ${path} was sent`);
}

test('two interleaved creates with one key make one POST and one Project', async () => {
  const { todoist, ops } = await setup();
  const release = todoist.hold('POST /tasks');
  const first = ops.create({ text: 'Send slides', key: 'k1', requestId: 'r1' });
  const second = ops.create({ text: 'Send slides', key: 'k1', requestId: 'r2' });
  await seen(todoist, 'POST', '/tasks');
  release();
  const [a, b] = await Promise.all([first, second]);
  assert.equal(a.id, b.id);
  assert.equal(count(todoist, 'POST', '/tasks'), 1);
  assert.equal(count(todoist, 'POST', '/projects'), 1);
  assert.equal(todoist.tasks.length, 1);
});

test('a create sends X-Request-Id, the app label and the key: line', async () => {
  const { todoist, ops } = await setup();
  const item = await ops.create({ text: 'Book the room', due: '2026-12-22', key: 'rec-7', requestId: 'req-7' });
  const post = todoist.requests.find(r => r.method === 'POST' && r.path === '/tasks');
  assert.equal(post.headers['X-Request-Id'], 'req-7');
  assert.deepEqual(post.body.labels, ['connect']);
  assert.equal(post.body.description, 'key: rec-7');
  assert.equal(post.body.due_date, '2026-12-22');
  assert.equal(post.body.project_id, todoist.projects.find(p => p.name === 'Connect').id);
  assert.equal(item.id, todoist.tasks[0].id);
  assert.equal(item.key, 'rec-7');
  assert.equal(item.text, 'Book the room');
  assert.equal(item.due, '2026-12-22');
});

test('create adopts an existing labelled record in another project', async () => {
  const { todoist, ops } = await setup();
  const other = todoist.addProject('Other');
  const t = todoist.addTask({ content: 'From 1.1.0', project_id: other.id, labels: ['connect'], description: 'key: k1' });
  const item = await ops.create({ text: 'From 1.1.0', key: 'k1', requestId: 'r1' });
  assert.equal(item.id, t.id);
  assert.equal(count(todoist, 'POST', '/tasks'), 0);
  assert.equal(todoist.requests[0].query.query, '@connect');
});

test('an unlabelled task with the same key: line is not adopted', async () => {
  const { todoist, ops } = await setup();
  const t = todoist.addTask({ content: 'Lookalike', labels: ['other'], description: 'key: k1' });
  const item = await ops.create({ text: 'Real one', key: 'k1', requestId: 'r1' });
  assert.notEqual(item.id, t.id);
  assert.equal(count(todoist, 'POST', '/tasks'), 1);
});

test('the key index reads every page of labelled tasks', async () => {
  const { todoist, ops } = await setup();
  for (let i = 0; i < 250; i++) todoist.addTask({ content: `T${i}`, labels: ['connect'], description: `key: k${i}` });
  const item = await ops.create({ text: 'T249', key: 'k249', requestId: 'r1' });
  assert.equal(item.id, todoist.tasks[249].id);
  assert.equal(count(todoist, 'POST', '/tasks'), 0);
});

test('a missing Project is created once across two different keys', async () => {
  const { todoist, ops } = await setup();
  await Promise.all([
    ops.create({ text: 'One', key: 'a', requestId: 'r1' }),
    ops.create({ text: 'Two', key: 'b', requestId: 'r2' }),
  ]);
  await ops.create({ text: 'Three', key: 'c', requestId: 'r3' });
  assert.equal(count(todoist, 'POST', '/projects'), 1);
  assert.equal(todoist.projects.filter(p => p.name === 'Connect').length, 1);
  assert.equal(count(todoist, 'POST', '/tasks'), 3);
});

test('a create after remove of the adopted task posts a new one', async () => {
  const { todoist, ops } = await setup();
  const t = todoist.addTask({ content: 'Adopted', labels: ['connect'], description: 'key: k1' });
  assert.equal((await ops.create({ text: 'Adopted', key: 'k1', requestId: 'r1' })).id, t.id);
  await ops.remove({ id: t.id, requestId: 'r2' });
  const again = await ops.create({ text: 'Adopted', key: 'k1', requestId: 'r3' });
  assert.notEqual(again.id, t.id);
  assert.equal(count(todoist, 'POST', '/tasks'), 1);
});

/** A create of `key` that adopts a labelled record made in the fake, and that record. */
async function adopted(todoist, ops, key = 'k1') {
  const t = todoist.addTask({ content: 'Adopted', labels: ['connect'], description: `key: ${key}` });
  assert.equal((await ops.create({ text: 'Adopted', key, requestId: 'r1' })).id, t.id);
  return t;
}

/** The record for `key` is created anew: a new id, one POST /tasks and no second index read. */
async function createsAnew(todoist, ops, t, key = 'k1') {
  const again = await ops.create({ text: 'Adopted', key, requestId: 'r9' });
  assert.notEqual(again.id, t.id);
  assert.equal(count(todoist, 'POST', '/tasks'), 1);
  assert.equal(count(todoist, 'GET', '/tasks/filter'), 1, 'the index was not read again');
}

const deleteInTodoist = (todoist, t) => todoist.tasks.splice(todoist.tasks.indexOf(t), 1);

test('a create after complete of the adopted task posts a new one', async () => {
  const { todoist, ops } = await setup();
  const t = await adopted(todoist, ops);
  await ops.complete({ id: t.id, requestId: 'r2' });
  await createsAnew(todoist, ops, t);
});

test('a create after complete answered not_found posts a new one', async () => {
  const { todoist, ops } = await setup();
  const t = await adopted(todoist, ops);
  deleteInTodoist(todoist, t);
  assert.match((await failure(ops.complete({ id: t.id, requestId: 'r2' }))).message, /^not_found: /);
  await createsAnew(todoist, ops, t);
});

test('a create after update answered not_found posts a new one', async () => {
  const { todoist, ops } = await setup();
  const t = await adopted(todoist, ops);
  deleteInTodoist(todoist, t);
  assert.match((await failure(ops.update({ id: t.id, text: 'New', requestId: 'r2' }))).message, /^not_found: /);
  await createsAnew(todoist, ops, t);
});

test('a create after remove of a task already deleted in Todoist posts a new one', async () => {
  const { todoist, ops } = await setup();
  const t = await adopted(todoist, ops);
  deleteInTodoist(todoist, t);
  await ops.remove({ id: t.id, requestId: 'r2' });
  await createsAnew(todoist, ops, t);
});

test('a record closed in Todoist after it was indexed is not adopted', async () => {
  const { todoist, ops } = await setup();
  const t = await adopted(todoist, ops);
  t.checked = true;
  const again = await ops.create({ text: 'Adopted', key: 'k1', requestId: 'r2' });
  assert.notEqual(again.id, t.id);
  assert.equal(count(todoist, 'POST', '/tasks'), 1);
});

test('a record deleted in Todoist after it was indexed is not adopted', async () => {
  const { todoist, ops } = await setup();
  const t = await adopted(todoist, ops);
  deleteInTodoist(todoist, t);
  const again = await ops.create({ text: 'Adopted', key: 'k1', requestId: 'r2' });
  assert.notEqual(again.id, t.id);
  assert.equal(count(todoist, 'POST', '/tasks'), 1);
});

test('a Project deleted in Todoist after its id was kept is looked up and made again', async () => {
  const { todoist, ops } = await setup();
  await ops.create({ text: 'One', key: 'a', requestId: 'r1' });
  todoist.projects.length = 0;
  assert.match((await failure(ops.create({ text: 'Two', key: 'b', requestId: 'r2' }))).message, /^not_found: /);
  const item = await ops.create({ text: 'Three', key: 'c', requestId: 'r3' });
  const project = todoist.projects.find(p => p.name === 'Connect');
  assert.ok(project, 'the Project was made again');
  assert.equal(todoist.tasks.find(t => t.id === item.id).project_id, project.id);
  assert.equal(count(todoist, 'POST', '/projects'), 2);
});

// settings changed after apply

test('a changed Project setting files the next create in that Project', async () => {
  const { todoist, ops, settings } = await setup();
  const other = todoist.addProject('Other');
  const first = await ops.create({ text: 'One', key: 'k1', requestId: 'r1' });
  settings.project = 'Other';
  const second = await ops.create({ text: 'Two', key: 'k2', requestId: 'r2' });
  const projectOf = item => todoist.tasks.find(t => t.id === item.id).project_id;
  assert.equal(projectOf(first), todoist.projects.find(p => p.name === 'Connect').id);
  assert.equal(projectOf(second), other.id);
});

test('a changed Label setting reads the index again under the new label', async () => {
  const { todoist, ops, settings } = await setup();
  await ops.create({ text: 'One', key: 'k1', requestId: 'r1' });
  settings.label = 'mine';
  const t = todoist.addTask({ content: 'Mine', labels: ['mine'], description: 'key: k2' });
  const item = await ops.create({ text: 'Mine', key: 'k2', requestId: 'r2' });
  const reads = todoist.requests.filter(r => r.method === 'GET' && r.path === '/tasks/filter');
  assert.deepEqual(reads.map(r => r.query.query), ['@connect', '@mine']);
  assert.equal(item.id, t.id);
  await ops.create({ text: 'Three', key: 'k3', requestId: 'r3' });
  assert.deepEqual(todoist.requests.filter(r => r.method === 'POST' && r.path === '/tasks').at(-1).body.labels, ['mine']);
});

test('a changed token reads the index and the Project again', async () => {
  const { todoist, ops, settings } = await setup();
  await ops.create({ text: 'One', key: 'k1', requestId: 'r1' });
  settings.token = TOKEN_2;
  await ops.create({ text: 'Two', key: 'k2', requestId: 'r2' });
  assert.equal(count(todoist, 'GET', '/tasks/filter'), 2);
  assert.equal(count(todoist, 'GET', '/projects'), 2);
  assert.equal(todoist.requests.at(-1).headers.Authorization, `Bearer ${TOKEN_2}`);
});

test('403 on POST /tasks gives refused:', async () => {
  const { todoist, ops } = await setup();
  todoist.failNext('POST /tasks', { status: 403, body: LEAKY_BODY });
  const e = await failure(ops.create({ text: 'No', key: 'k1', requestId: 'r1' }));
  assert.match(e.message, /^refused: /);
  clean(e);
});

test('when the Project lookup fails, no POST /tasks is sent', async () => {
  const { todoist, ops } = await setup();
  todoist.failNext('GET /projects', { status: 500 });
  const e = await failure(ops.create({ text: 'No', key: 'k1', requestId: 'r1' }));
  assert.match(e.message, /^offline: /);
  assert.equal(count(todoist, 'POST', '/tasks'), 0);
  assert.equal(count(todoist, 'POST', '/projects'), 0);
});

// update

const lastPost = (todoist, id) => todoist.requests.filter(r => r.method === 'POST' && r.path === `/tasks/${id}`).at(-1);

test('update sends only the given fields and "" clears the due date', async () => {
  const { todoist, ops } = await setup();
  const t = todoist.addTask({ content: 'Old', due: '2026-12-20' });
  const item = await ops.update({ id: t.id, due: '', requestId: 'r1' });
  assert.deepEqual(lastPost(todoist, t.id).body, { due_string: 'no date' });
  assert.equal(t.due, null);
  assert.equal(item.due, null);
  assert.equal(lastPost(todoist, t.id).headers['X-Request-Id'], 'r1');
});

test('update with text only sends only content', async () => {
  const { todoist, ops } = await setup();
  const t = todoist.addTask({ content: 'Old', due: '2026-12-20' });
  const item = await ops.update({ id: t.id, text: 'New', requestId: 'r1' });
  assert.deepEqual(lastPost(todoist, t.id).body, { content: 'New' });
  assert.equal(item.text, 'New');
  assert.equal(item.due, '2026-12-20');
});

test('update with due only sends only due_date', async () => {
  const { todoist, ops } = await setup();
  const t = todoist.addTask({ content: 'Old' });
  await ops.update({ id: t.id, due: '2026-12-31', requestId: 'r1' });
  assert.deepEqual(lastPost(todoist, t.id).body, { due_date: '2026-12-31' });
  assert.equal(count(todoist, 'GET', `/tasks/${t.id}`), 0, 'no read without a text change');
  assert.equal(t.due.date, '2026-12-31');
});

test('a recurring due and the description stay unchanged after a text edit', async () => {
  const { todoist, ops } = await setup();
  const due = { date: '2026-12-21', string: 'every monday', is_recurring: true };
  const t = todoist.addTask({ content: 'Standup', due, labels: ['connect'], description: 'Agenda\nkey: k1' });
  await ops.update({ id: t.id, text: 'Daily standup', requestId: 'r1' });
  assert.deepEqual(t.due, due);
  assert.equal(t.description, 'Agenda\nkey: k1');
  assert.deepEqual(t.labels, ['connect']);
});

test('a waiting owner prefix is kept on a text edit', async () => {
  const { todoist, ops } = await setup();
  const t = todoist.addTask({ content: 'Olga: the slides', labels: ['waiting'] });
  const item = await ops.update({ id: t.id, text: 'the deck', requestId: 'r1' });
  assert.equal(t.content, 'Olga: the deck');
  assert.equal(item.text, 'the deck');
});

test('403 on update gives refused:', async () => {
  const { todoist, ops } = await setup();
  const t = todoist.addTask();
  todoist.failNext('POST /tasks/:id', { status: 403, body: LEAKY_BODY });
  const e = await failure(ops.update({ id: t.id, due: '2026-12-31', requestId: 'r1' }));
  assert.match(e.message, /^refused: /);
  clean(e);
});

test('when the read before a text edit fails, no POST is sent', async () => {
  const { todoist, ops } = await setup();
  const t = todoist.addTask();
  todoist.failNext('GET /tasks/:id', { status: 500 });
  const e = await failure(ops.update({ id: t.id, text: 'New', requestId: 'r1' }));
  assert.match(e.message, /^offline: /);
  assert.equal(lastPost(todoist, t.id), undefined);
});

// ---------------------------------------------------------------- the page's summary

async function summarySetup(settings = {}) {
  const todoist = fakeTodoist({ token: TOKEN });
  const loaded = await loadTodoist({ settings: { token: TOKEN, ...settings }, todoist });
  return { todoist, summary: args => loaded.commands.summary(args) };
}

test('summary counts the shown tasks by due date and by project', async () => {
  const { todoist, summary } = await summarySetup({ scope: 'all', label: 'connect' });
  const work = todoist.addProject('Work');
  const home = todoist.addProject('Home');
  todoist.addTask({ content: 'Late', due: '2026-12-16', project_id: work.id });
  todoist.addTask({ content: 'Now', due: '2026-12-18', project_id: work.id });
  todoist.addTask({ content: 'Next', due: '2026-12-20', project_id: home.id });
  todoist.addTask({ content: 'Someday', project_id: work.id });
  todoist.addTask({ content: 'From Connect', description: 'key: k1', labels: ['connect'], due: '2026-12-18T10:00:00', project_id: home.id });
  const s = await summary({ today: '2026-12-18' });
  assert.deepEqual(s.counts, { open: 5, overdue: 1, today: 2, upcoming: 1, noDue: 1, fromConnect: 1 });
  assert.deepEqual(s.projects.map(p => [p.name, p.tasks]), [['Work', 3], ['Home', 2]]);
  assert.match(s.projects[0].url, /^https:\/\/app\.todoist\.com\/app\/project\/p\d+$/);
  assert.deepEqual(s.settings, { scope: 'all', project: 'Connect', projectFound: false, label: 'connect' });
  assert.equal(typeof s.readAt, 'number');
  assert.ok(!JSON.stringify(s).includes(TOKEN), 'the summary carries no token');
});

test('summary in project scope counts only that project, and says when it is missing', async () => {
  const { todoist, summary } = await summarySetup({ scope: 'project', project: 'Connect' });
  assert.deepEqual((await summary({ today: '2026-12-18' })).counts.open, 0);
  assert.equal((await summary({ today: '2026-12-18' })).settings.projectFound, false);
  const connect = todoist.addProject('Connect');
  todoist.addTask({ content: 'In it', project_id: connect.id });
  todoist.addTask({ content: 'Elsewhere', project_id: todoist.addProject('Other').id });
  const s = await summary({ today: '2026-12-18' });
  assert.equal(s.counts.open, 1);
  assert.equal(s.settings.projectFound, true);
});

test('summary fails with the coded message when the token is missing', async () => {
  const { summary } = await summarySetup({ token: '' });
  const e = await failure(summary({}));
  assert.match(e.message, /^needs_token: /);
});

// ---------------------------------------------------------------- completed tasks in Done

const daysAgo = n => new Date(Date.now() - n * 864e5).toISOString();

test('list with doneDays adds the tasks completed in that many days, marked done', async () => {
  const { todoist, ops } = await setup({ scope: 'all' });
  todoist.addTask({ content: 'Still open', due: '2026-12-20' });
  const recent = todoist.addTask({ content: 'Paid the bill', checked: true, completed_at: daysAgo(2), due: '2026-12-10' });
  todoist.addTask({ content: 'Long ago', checked: true, completed_at: daysAgo(20) });
  const { tasks } = await ops.list({ doneDays: 14 });
  const byText = Object.fromEntries(tasks.map(t => [t.text, t]));
  assert.equal(byText['Still open'].done, undefined);
  assert.equal(byText['Paid the bill'].done, true);
  assert.equal(byText['Paid the bill'].completedAt, recent.completed_at);
  assert.equal(byText['Paid the bill'].due, '2026-12-10');
  assert.equal(byText['Long ago'], undefined, 'completed before the window: gone');
});

test('list without doneDays reads only open tasks, as before', async () => {
  const { todoist, ops, fetches } = await setup({ scope: 'all' });
  todoist.addTask({ content: 'Open' });
  todoist.addTask({ content: 'Done', checked: true, completed_at: daysAgo(1) });
  const { tasks } = await ops.list();
  assert.deepEqual(tasks.map(t => t.text), ['Open']);
  assert.ok(fetches.every(f => !f.url.includes('/completed/')), 'no completed read');
});

test('completed tasks follow the project scope, and an open copy wins', async () => {
  const { todoist, ops } = await setup({ scope: 'project', project: 'Connect' });
  const connect = todoist.addProject('Connect');
  const other = todoist.addProject('Other');
  todoist.addTask({ content: 'Done here', checked: true, completed_at: daysAgo(1), project_id: connect.id });
  todoist.addTask({ content: 'Done elsewhere', checked: true, completed_at: daysAgo(1), project_id: other.id });
  const open = todoist.addTask({ content: 'Recurring', project_id: connect.id });
  // Todoist reports a recurring task's past completion under the same id it keeps open.
  todoist.addTask({ content: 'Recurring', checked: true, completed_at: daysAgo(1), project_id: connect.id }).id = open.id;
  const { tasks } = await ops.list({ doneDays: 7 });
  assert.deepEqual(tasks.map(t => [t.text, Boolean(t.done)]).sort(), [['Done here', true], ['Recurring', false]]);
});

test('a bad doneDays is ignored, and a long one is held to 90 days', async () => {
  const { todoist, ops, fetches } = await setup({ scope: 'all' });
  todoist.addTask({ content: 'Done', checked: true, completed_at: daysAgo(1) });
  assert.deepEqual((await ops.list({ doneDays: 'x' })).tasks, []);
  await ops.list({ doneDays: 365 });
  const asked = fetches.find(f => f.url.includes('/completed/'));
  const since = Date.parse(decodeURIComponent(/since=([^&]+)/.exec(asked.url)[1]));
  assert.ok(Date.now() - since <= 90 * 864e5 + 60_000, 'at most 90 days back');
});
