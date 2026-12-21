// Todoist as CodeMie Connect's task provider. Connect loads this one module (it may import
// nothing) and calls `apply(ctx)`; the operations handed to `ctx.tasks.provide` are the only
// ones Connect asks for. Every call to Todoist goes through `request`, which turns each failure
// into one coded message that carries neither the token nor Todoist's answer.

const API = 'https://api.todoist.com/api/v1';

const MISSING_TOKEN = "needs_token: Add your Todoist API token in the plugin's settings.";
const REJECTED_TOKEN = 'needs_token: Todoist rejected the token; check the API token in the plugin\'s settings.';
const FORBIDDEN_TASK = 'refused: Todoist does not allow this change to the task.';
const UNREACHABLE = 'offline: Todoist could not be reached.';
const UNREADABLE = 'offline: Todoist sent an answer that could not be read.';
const DOWN = 'offline: Todoist is not answering right now.';
const NOT_FOUND = 'not_found: Todoist has no such task or project.';
const DEFAULT_RETRY_SECONDS = 60;
const TOO_MANY = "refused: Too many Todoist tasks to show; set Show to the Connect project in the plugin's settings.";

const TASK_URL = 'https://app.todoist.com/app/task/';
const PROJECT_URL = 'https://app.todoist.com/app/project/';
/** The page lists at most this many projects. */
const MAX_PROJECTS = 10;
const PAGE_SIZE = 200;
// Connect's limits on one answer to `list`.
const MAX_ITEMS = 5000;
/** Completed tasks are read back at most this many days. */
const MAX_DONE_DAYS = 90;
const MAX_TEXT = 2000;
const MAX_NOTES = 20000;
const KIND_LABELS = ['budget', 'reply', 'waiting'];
const MARKER = /^\s*[*_]*\s*(key|source|meeting|owner)\s*[*_]*\s*:\s*[*_]*\s*(.*?)\s*$/i;
const OWNER = /^(.+?)\s*<([^<>\s]+)>$/;
const WAITING_PREFIX = /^[^\s:]{1,40}: /;
// How long the index of Connect's records may be reused before it is read again.
const INDEX_MAX_AGE_MS = 60_000;

/** A response header by name, whatever its case and whichever shape `headers` has. */
function header(headers, name) {
  if (!headers) return undefined;
  if (typeof headers.get === 'function') return headers.get(name) ?? undefined;
  const key = Object.keys(headers).find(k => k.toLowerCase() === name.toLowerCase());
  return key === undefined ? undefined : headers[key];
}

function retrySeconds(headers) {
  const n = Number.parseInt(String(header(headers, 'retry-after') ?? ''), 10);
  return Number.isFinite(n) && n > 0 ? n : DEFAULT_RETRY_SECONDS;
}

/** The coded message for a Todoist answer that is not a success. */
function failureFor(status, headers, scope) {
  if (status === 401) return REJECTED_TOKEN;
  if (status === 403) return scope === 'account' ? REJECTED_TOKEN : FORBIDDEN_TASK;
  if (status === 404) return NOT_FOUND;
  if (status === 429) return `rate_limited:${retrySeconds(headers)}: Todoist asked to slow down.`;
  if (status >= 500) return DOWN;
  return `refused: Todoist refused the request (HTTP ${status}).`;
}

/**
 * One call to Todoist. `scope` is 'account' for reads and Project calls, where a 403 means the
 * token cannot be used, and 'task' for a change to one task, where a 403 refuses that change.
 * Resolves the parsed answer, or null for an empty one.
 */
async function request(ctx, method, path, { query, body, requestId, scope }) {
  const token = String(ctx.settings.get('token') ?? '').trim();
  if (!token) throw new Error(MISSING_TOKEN);
  // Built by hand: Connect's plugin host has no URLSearchParams.
  const search = query
    ? `?${Object.entries(query).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&')}`
    : '';
  const headers = { Authorization: `Bearer ${token}` };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (requestId) headers['X-Request-Id'] = String(requestId);
  let res;
  try {
    res = await ctx.http.fetch(`${API}${path}${search}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new Error(UNREACHABLE);
  }
  const status = Number(res?.status);
  if (!(status >= 200 && status < 300)) throw new Error(failureFor(status, res?.headers, scope));
  const text = typeof res.body === 'string' ? res.body.trim() : '';
  if (status === 204 || text === '') return null;
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(UNREADABLE);
  }
}

/**
 * Every item of a paged Todoist list, found under `key` in each page; throws TOO_MANY once more
 * than `max` items have come.
 */
async function readAll(ctx, path, query = {}, max = Infinity, key = 'results') {
  const items = [];
  let cursor = null;
  do {
    const page = await request(ctx, 'GET', path, {
      query: { ...query, limit: String(PAGE_SIZE), ...(cursor ? { cursor } : {}) },
      scope: 'account',
    });
    items.push(...(page?.[key] ?? []));
    if (items.length > max) throw new Error(TOO_MANY);
    cursor = page?.next_cursor ?? null;
  } while (cursor);
  return items;
}

/** `s` cut to `max` code points, so a cut never splits an emoji's surrogate pair. */
function cut(s, max) {
  const points = Array.from(s);
  return points.length > max ? points.slice(0, max).join('') : s;
}

/**
 * The marker lines of a task description (`key:`, `source:`, `meeting:`, `owner: Name <address>`,
 * in any case and with Markdown emphasis; the last of each kind wins) and the notes left once
 * every marker-like line is taken out, counting or not.
 */
function parseMarkers(description) {
  const found = { key: null, meeting: null, owner: null, source: null, notes: '' };
  const kept = [];
  for (const line of String(description ?? '').split(/\r?\n/)) {
    const m = MARKER.exec(line);
    if (!m) {
      kept.push(line);
      continue;
    }
    const kind = m[1].toLowerCase();
    const value = m[2];
    if (!value) continue;
    if (kind === 'owner') {
      const o = OWNER.exec(value);
      if (o) found.owner = { name: o[1], address: o[2] };
    } else if (kind === 'source') {
      if (value.startsWith('https://')) found.source = value;
    } else {
      found[kind] = value;
    }
  }
  found.notes = kept.join('\n').trim();
  return found;
}

const labelsOf = task => (Array.isArray(task.labels) ? task.labels.map(String) : []);

/** Whether `task` is a record Connect made: it carries the app label and a `key:` line. */
function isRecord(task, label) {
  return labelsOf(task).includes(label) && Boolean(parseMarkers(task.description).key);
}

/** A Todoist task as the item Connect reads from `list` and the writes. */
function toItem(task, label) {
  const labels = labelsOf(task);
  const markers = parseMarkers(task.description);
  const kind = KIND_LABELS.find(k => labels.includes(k)) ?? 'task';
  let text = String(task.content ?? '');
  if (labels.includes('waiting')) text = text.replace(WAITING_PREFIX, '');
  const item = {
    id: String(task.id),
    text: cut(text, MAX_TEXT),
    notes: markers.notes ? cut(markers.notes, MAX_NOTES) : null,
    due: typeof task.due?.date === 'string' ? task.due.date.slice(0, 10) : null,
    labels,
    kind,
    url: `${TASK_URL}${encodeURIComponent(String(task.id))}`,
    updatedAt: task.updated_at ?? null,
  };
  if (isRecord(task, label)) {
    item.key = markers.key;
    if (markers.meeting) item.meetingId = markers.meeting;
    if (markers.owner) item.owner = markers.owner;
    if (markers.source) item.source = markers.source;
  }
  return item;
}

const setting = (ctx, key) => String(ctx.settings.get(key) ?? '').trim();

/** The Project named in settings, looked up by its exact name, or null. */
async function findProject(ctx, name) {
  const projects = await readAll(ctx, '/projects');
  return projects.find(p => p.name === name) ?? null;
}

const taskPath = id => `/tasks/${encodeURIComponent(String(id))}`;

/** A short fingerprint of the token, so the caches below can tell tokens apart without keeping one. */
function tokenTag(ctx) {
  let h = 0x811c9dc5;
  for (const ch of setting(ctx, 'token')) h = Math.imul(h ^ ch.codePointAt(0), 0x01000193) >>> 0;
  return h.toString(16);
}

const isNotFound = e => String(e?.message).startsWith('not_found:');

/** `today` when it is a YYYY-MM-DD date, else the host's local date. */
function dayOf(today) {
  if (typeof today === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(today)) return today;
  const d = new Date();
  const two = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}

export function apply(ctx) {
  // Connect's records by key, for this run: {tag, at, byKey: Map<key, task>}.
  let index = null;
  // Project ids by token fingerprint and name, and the creates and Project lookups in flight.
  const projectIds = new Map();
  const projectPending = new Map();
  const pending = new Map();

  /** Takes a task that is closed, deleted or gone out of the index. */
  function forget(id) {
    if (!index) return;
    for (const [key, task] of index.byKey) if (String(task.id) === String(id)) index.byKey.delete(key);
  }

  /** Runs a write to task `id`; a not_found answer also takes it out of the index. */
  async function onTask(id, write) {
    try {
      return await write();
    } catch (e) {
      if (isNotFound(e)) forget(id);
      throw e;
    }
  }

  /**
   * Connect's records by key, and whether they came from the kept index rather than a read just
   * now. Read again when `force`d, when the token or label changed, or when the index is old.
   */
  async function records(label, force = false) {
    const tag = `${tokenTag(ctx)}|${label}`;
    if (!force && index && index.tag === tag && Date.now() - index.at < INDEX_MAX_AGE_MS) {
      return { byKey: index.byKey, kept: true };
    }
    const tasks = await readAll(ctx, '/tasks/filter', { query: `@${label}` });
    const byKey = new Map();
    for (const t of tasks) if (isRecord(t, label)) byKey.set(parseMarkers(t.description).key, t);
    index = { tag, at: Date.now(), byKey };
    return { byKey, kept: false };
  }

  /** Shares one in-flight promise per name in `map`, dropped once it settles. */
  function single(map, name, run) {
    if (map.has(name)) return map.get(name);
    const p = run().finally(() => map.delete(name));
    map.set(name, p);
    return p;
  }

  const projectCacheKey = () => `${tokenTag(ctx)}|${setting(ctx, 'project')}`;

  /** The Project's id: looked up by name, and created once when Todoist has none. */
  function projectId() {
    const name = setting(ctx, 'project');
    const cacheKey = projectCacheKey();
    if (projectIds.has(cacheKey)) return Promise.resolve(projectIds.get(cacheKey));
    return single(projectPending, cacheKey, async () => {
      const project = (await findProject(ctx, name))
        ?? (await request(ctx, 'POST', '/projects', { body: { name }, scope: 'account' }));
      projectIds.set(cacheKey, String(project.id));
      return String(project.id);
    });
  }

  async function complete({ id, requestId }) {
    await onTask(id, () => request(ctx, 'POST', `${taskPath(id)}/close`, { requestId, scope: 'task' }));
    forget(id);
    return {};
  }

  async function remove({ id, requestId }) {
    try {
      await request(ctx, 'DELETE', taskPath(id), { requestId, scope: 'task' });
    } catch (e) {
      // A task that is already gone counts as removed.
      if (!isNotFound(e)) throw e;
    }
    forget(id);
    return {};
  }

  /**
   * The open tasks in scope; with `doneDays` (1 to 90) also those completed in that many days,
   * `done` with their `completedAt`, so Connect shows them in Done until its archive takes them.
   */
  async function list({ doneDays } = {}) {
    const label = setting(ctx, 'label');
    let query = {};
    if (setting(ctx, 'scope') === 'project') {
      const project = await findProject(ctx, setting(ctx, 'project'));
      if (!project) return { tasks: [] };
      query = { project_id: String(project.id) };
    }
    const open = await readAll(ctx, '/tasks', query, MAX_ITEMS);
    const items = open.map(t => toItem(t, label));
    const days = Math.min(Math.floor(Number(doneDays)), MAX_DONE_DAYS);
    if (!(days >= 1)) return { tasks: items };
    const now = Date.now();
    const stamp = ms => new Date(ms).toISOString().replace(/\.\d+Z$/, 'Z');
    const done = await readAll(ctx, '/tasks/completed/by_completion_date', {
      ...query,
      since: stamp(now - days * 86_400_000),
      until: stamp(now),
    }, MAX_ITEMS - open.length, 'items');
    // A recurring task stays open under the id its past completion carries: the open one wins.
    const openIds = new Set(open.map(t => String(t.id)));
    for (const t of done) {
      if (openIds.has(String(t.id))) continue;
      items.push({ ...toItem(t, label), done: true, completedAt: t.completed_at ?? null });
    }
    return { tasks: items };
  }

  function create({ text, due, key, requestId }) {
    return single(pending, String(key), async () => {
      const label = setting(ctx, 'label');
      const found = await records(label);
      let known = found.byKey.get(String(key));
      // A kept record may have been closed or deleted in Todoist since; read again before adopting it.
      if (known && found.kept) known = (await records(label, true)).byKey.get(String(key));
      if (known) return toItem(known, label);
      const body = {
        content: String(text ?? ''),
        description: `key: ${key}`,
        project_id: await projectId(),
        labels: [label],
      };
      if (due) body.due_date = String(due);
      let task;
      try {
        task = await request(ctx, 'POST', '/tasks', { body, requestId, scope: 'task' });
      } catch (e) {
        // The kept Project may be gone from Todoist; the next create looks it up again.
        projectIds.delete(projectCacheKey());
        throw e;
      }
      if (index) index.byKey.set(String(key), task);
      return toItem(task, label);
    });
  }

  /** Changes only the fields given; a waiting task keeps its owner prefix when its text changes. */
  function update({ id, text, due, requestId }) {
    return onTask(id, async () => {
      const label = setting(ctx, 'label');
      const body = {};
      if (text !== undefined && text !== null) {
        const current = await request(ctx, 'GET', taskPath(id), { scope: 'task' });
        const prefix = labelsOf(current).includes('waiting')
          ? WAITING_PREFIX.exec(String(current.content ?? ''))?.[0] ?? ''
          : '';
        const next = String(text);
        body.content = prefix && !next.startsWith(prefix) ? `${prefix}${next}` : next;
      }
      if (due === '') body.due_string = 'no date';
      else if (due !== undefined && due !== null) body.due_date = String(due);
      const task = Object.keys(body).length
        ? await request(ctx, 'POST', taskPath(id), { body, requestId, scope: 'task' })
        : await request(ctx, 'GET', taskPath(id), { scope: 'task' });
      return toItem(task, label);
    });
  }

  /**
   * The plugin's page: the settings in use (never the token), the tasks they show counted by due
   * date against `today` (the page's date), how many Connect made, and the projects holding most.
   */
  async function summary({ today } = {}) {
    if (!setting(ctx, 'token')) throw new Error(MISSING_TOKEN);
    const scope = setting(ctx, 'scope') === 'project' ? 'project' : 'all';
    const label = setting(ctx, 'label');
    const name = setting(ctx, 'project');
    const projects = await readAll(ctx, '/projects');
    const project = projects.find(p => p.name === name) ?? null;
    const tasks = scope === 'all'
      ? await readAll(ctx, '/tasks', {}, MAX_ITEMS)
      : project ? await readAll(ctx, '/tasks', { project_id: String(project.id) }, MAX_ITEMS) : [];
    const day = dayOf(today);
    const counts = { open: tasks.length, overdue: 0, today: 0, upcoming: 0, noDue: 0, fromConnect: 0 };
    const perProject = new Map();
    for (const t of tasks) {
      const due = typeof t.due?.date === 'string' ? t.due.date.slice(0, 10) : null;
      if (!due) counts.noDue += 1;
      else if (due < day) counts.overdue += 1;
      else if (due === day) counts.today += 1;
      else counts.upcoming += 1;
      if (isRecord(t, label)) counts.fromConnect += 1;
      const id = String(t.project_id ?? '');
      perProject.set(id, (perProject.get(id) ?? 0) + 1);
    }
    const names = new Map(projects.map(p => [String(p.id), cut(String(p.name ?? ''), 200)]));
    return {
      settings: { scope, project: name, projectFound: Boolean(project), label },
      counts,
      projects: [...perProject]
        .map(([id, n]) => ({ name: names.get(id) ?? 'Other', tasks: n, url: `${PROJECT_URL}${encodeURIComponent(id)}` }))
        .sort((a, b) => b.tasks - a.tasks || a.name.localeCompare(b.name))
        .slice(0, MAX_PROJECTS),
      readAt: Date.now(),
    };
  }

  ctx.command('summary', summary);
  ctx.tasks.provide({ list, create, update, complete, remove });
}
