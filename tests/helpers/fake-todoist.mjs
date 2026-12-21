// An in-memory stand-in for the parts of Todoist's API v1 the Todoist plugin uses, so its tests
// never reach the network. Lists come back in pages of `{results, next_cursor}`.

const BASE = 'https://api.todoist.com/api/v1';
const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;

/** Whether `pattern` ("POST /tasks/:id/close") matches this method and path. */
function matches(pattern, method, path) {
  const [m, p] = pattern.split(' ');
  if (m !== method) return false;
  const want = p.split('/');
  const got = path.split('/');
  return want.length === got.length && want.every((w, i) => w.startsWith(':') || w === got[i]);
}

const json = (status, value) => ({ status, headers: { 'content-type': 'application/json' }, body: JSON.stringify(value) });
const empty = status => ({ status, headers: {}, body: '' });
const missing = () => json(404, { error: 'Not found' });

// `token` is the one token Todoist accepts, or a list of them.
export function fakeTodoist({ token = 'tok' } = {}) {
  const projects = [];
  const tasks = [];
  const requests = [];
  const failures = [];
  const holds = [];
  let nextId = 1000;
  let clock = Date.parse('2026-12-01T09:00:00Z');
  const stamp = () => new Date((clock += 1000)).toISOString();

  function addProject(name) {
    const project = { id: `p${nextId++}`, name };
    projects.push(project);
    return project;
  }

  /** Adds an open task; `due` may be a date string or a Todoist due object. */
  function addTask({ content = 'A task', description = '', project_id, labels = [], due = null, checked = false, completed_at = null } = {}) {
    const task = {
      id: `t${nextId++}`,
      content,
      description,
      project_id: project_id ?? (projects[0] ?? addProject('Inbox')).id,
      labels: [...labels],
      due: typeof due === 'string' ? { date: due, string: due, is_recurring: false } : due,
      checked,
      completed_at: checked ? completed_at ?? stamp() : null,
      updated_at: stamp(),
    };
    tasks.push(task);
    return task;
  }

  function page(items, query) {
    const limit = Math.min(Number(query.limit ?? DEFAULT_LIMIT), MAX_LIMIT);
    const start = Number(query.cursor ?? 0);
    const end = start + limit;
    return json(200, { results: items.slice(start, end), next_cursor: end < items.length ? String(end) : null });
  }

  const open = () => tasks.filter(t => !t.checked);
  const find = id => tasks.find(t => t.id === id);

  function route(method, path, query, body) {
    if (method === 'GET' && path === '/projects') return page(projects, query);
    if (method === 'POST' && path === '/projects') return json(200, addProject(body.name));
    if (method === 'GET' && path === '/tasks') {
      return page(open().filter(t => !query.project_id || t.project_id === query.project_id), query);
    }
    // Completed tasks between `since` and `until`, as Todoist answers them: under `items`.
    if (method === 'GET' && path === '/tasks/completed/by_completion_date') {
      const since = Date.parse(query.since);
      const until = Date.parse(query.until);
      const done = tasks.filter(t => t.checked && t.completed_at
        && Date.parse(t.completed_at) >= since && Date.parse(t.completed_at) <= until
        && (!query.project_id || t.project_id === query.project_id));
      const { status, headers, body } = page(done, query);
      const b = JSON.parse(body);
      return { status, headers, body: JSON.stringify({ items: b.results, next_cursor: b.next_cursor }) };
    }
    if (method === 'GET' && path === '/tasks/filter') {
      const label = /^@(.+)$/.exec(query.query ?? '')?.[1];
      return page(open().filter(t => label !== undefined && t.labels.includes(label)), query);
    }
    if (method === 'POST' && path === '/tasks') {
      if (!projects.some(p => p.id === body.project_id)) return missing();
      return json(200, addTask({
        content: body.content,
        description: body.description ?? '',
        project_id: body.project_id,
        labels: body.labels ?? [],
        due: body.due_date ?? null,
      }));
    }
    const one = /^\/tasks\/([^/]+)(\/close)?$/.exec(path);
    if (!one) return json(400, { error: 'Unknown route' });
    const task = find(one[1]);
    if (one[2]) {
      if (method !== 'POST') return json(400, { error: 'Unknown route' });
      if (!task || task.checked) return missing();
      task.checked = true;
      task.updated_at = stamp();
      task.completed_at = task.updated_at;
      return empty(204);
    }
    if (!task) return missing();
    if (method === 'GET') return json(200, task);
    if (method === 'DELETE') {
      tasks.splice(tasks.indexOf(task), 1);
      return empty(204);
    }
    if (method === 'POST') {
      if ('content' in body) task.content = body.content;
      if ('description' in body) task.description = body.description;
      if ('labels' in body) task.labels = [...body.labels];
      if ('due_date' in body) task.due = { date: body.due_date, string: body.due_date, is_recurring: false };
      if (body.due_string === 'no date') task.due = null;
      task.updated_at = stamp();
      return json(200, task);
    }
    return json(400, { error: 'Unknown route' });
  }

  async function handle(url, opts = {}) {
    const method = (opts.method ?? 'GET').toUpperCase();
    const headers = opts.headers ?? {};
    const u = new URL(url);
    if (!url.startsWith(`${BASE}/`)) return json(400, { error: 'Not the Todoist API' });
    const path = u.pathname.slice('/api/v1'.length);
    const query = Object.fromEntries(u.searchParams);
    const body = opts.body ? JSON.parse(opts.body) : undefined;
    requests.push({ method, path, query, headers, body });

    const gate = holds.find(h => matches(h.route, method, path));
    if (gate) await gate.promise;

    const failure = failures.findIndex(f => matches(f.route, method, path));
    if (failure >= 0) {
      const [f] = failures.splice(failure, 1);
      if (f.throws) throw new Error(f.throws);
      return { status: f.status, headers: f.headers ?? {}, body: f.body ?? '' };
    }
    if (![].concat(token).some(t => headers.Authorization === `Bearer ${t}`)) return json(401, { error: 'Unauthorized' });
    return route(method, path, query, body ?? {});
  }

  return {
    handle,
    projects,
    tasks,
    requests,
    addProject,
    addTask,
    /** The next request matching `route` answers `{status, headers, body}`, or throws when `throws` is set. */
    failNext(route, failure) {
      failures.push({ route, ...failure });
    },
    /** Requests matching `route` wait until the returned function is called. */
    hold(route) {
      let release;
      const promise = new Promise(resolve => (release = resolve));
      const gate = { route, promise };
      holds.push(gate);
      return () => {
        holds.splice(holds.indexOf(gate), 1);
        release();
      };
    },
  };
}
