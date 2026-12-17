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
  const search = query ? `?${new URLSearchParams(query)}` : '';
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

const taskPath = id => `/tasks/${encodeURIComponent(String(id))}`;

export function apply(ctx) {
  async function complete({ id, requestId }) {
    await request(ctx, 'POST', `${taskPath(id)}/close`, { requestId, scope: 'task' });
    return {};
  }

  async function remove({ id, requestId }) {
    try {
      await request(ctx, 'DELETE', taskPath(id), { requestId, scope: 'task' });
    } catch (e) {
      // A task that is already gone counts as removed.
      if (!String(e.message).startsWith('not_found:')) throw e;
    }
    return {};
  }

  async function list() {
    return { tasks: [] };
  }

  async function create() {
    throw new Error('refused: Not ready.');
  }

  async function update() {
    throw new Error('refused: Not ready.');
  }

  ctx.tasks.provide({ list, create, update, complete, remove });
}
