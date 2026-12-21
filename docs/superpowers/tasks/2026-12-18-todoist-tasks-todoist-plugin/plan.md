# Todoist 1.2.0 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Todoist 1.2.0 is a task provider for CodeMie Connect, written in this repo from scratch. It is listed in `marketplace.json` and accepted by the manifest checks.

**Architecture:** `plugins/todoist/main.js` is one ES module with no imports, because Connect refuses a `main` that imports (codemie-connect `src-tauri/src/plugins/host/mod.rs:1200-1203`). It exports `apply(ctx)`, which registers five operations through `ctx.tasks.provide`. All Todoist traffic goes through one `request()` function that holds the status-to-code mapping. Tests drive `apply` with hand-written fakes of `ctx` and of Todoist.

**Tech Stack:** Plain ES modules, `node --test`, `scripts/check.sh`.

**Spec:** `docs/superpowers/tasks/2026-12-18-todoist-tasks-todoist-plugin/spec.md` (read it alongside this plan).

## Global Constraints

- R6: write your own code, tests and words. The old marketplace Todoist plugin is a behaviour reference only and must not be opened to copy from. Tests never call the live Todoist API.
- Manifest: id `todoist`, version `1.2.0`, `requires: ["tasks_provider"]`, `provides: ["tasks"]`, `uses.network.hosts: ["api.todoist.com"]`, `connect: {"min": "3.2.0", "features": []}`.
- Settings use the 1.1.0 keys and defaults: `token` (secret), `project` ("Connect"), `scope` ("all" | "project"), `label` ("connect").
- Connect's limits: 10 s per ask, at most 5,000 items, `text` up to 2,000 characters and `notes` up to 20,000 characters (counted in code points).
- No error message, and nothing stored, contains the token or a response body.
- Ctx surface: `ctx.settings.get(key)` is synchronous and returns the manifest default when the setting is unset. `ctx.http.fetch(url, {method, headers, body})` is async and resolves `{status, headers, body}`, where `body` is a string.
- Todoist API v1 base `https://api.todoist.com/api/v1`. Paged reads return `{results, next_cursor}` and take `limit=200` (the largest page size). The task URL is `https://app.todoist.com/app/task/<id>`.
- Commit per task using the repository's existing convention (`.ai-run/guides/plugins/plugin-development.md`). Run `scripts/check.sh` before each commit.

## Review Focus

1. A due date that carries a time (`2026-12-20T10:00:00`) should come back as `2026-12-20`. Test in Task 3.
2. Marker lines written differently: `**Key:** k1` in another case and with Markdown, or two `key:` lines (the last one wins). A user line such as `Owner: Alice` with no `<address>` is not a marker and stays in the notes. Test in Task 3.
3. A token that is only whitespace counts as missing. Test in Task 2.
4. Text with emoji longer than the limit is cut by code points, never in the middle of a surrogate pair. Test in Task 3.
5. A non-waiting task titled "Re: budget" keeps its text, because only a waiting task loses its owner prefix. Test in Task 3.

---

### Task 1: Manifest checks accept `requires` and roles from Connect

**Files:**
- Modify: `tests/manifest.test.mjs:25-26,55-63`

**Interfaces:**
- Produces: `REQUIRES` (copied from Connect `manifest.rs:33-40`: `['work','deliver','deliver_provider','echo','reply_context','tasks_provider']`). `ROLES` is the table `[['reply-context','reply_context','replyContext'],['tasks','tasks_provider',null]]` (`manifest.rs:43-46`). `requiresProblems(m) -> string[]` returns one problem for each `requires` entry missing from `REQUIRES`, and one for each role in `provides` whose feature is not in `requires` or whose `usesKey` is not in `uses`.
- `CONNECT_FEATURES` stays unchanged.

Test-first: yes. The first failing test is `tests/manifest.test.mjs` › "requiresProblems rejects an unknown capability and accepts tasks_provider". It fails because `requiresProblems` is not defined.

- [ ] Write that test. `{requires:['nope']}` gives a problem. `{requires:['tasks_provider'], provides:['tasks']}` gives `[]`. `{provides:['tasks']}` gives a problem.
- [ ] Add the test "every manifest's requires and provides are known to Connect": every folder's manifest gives `requiresProblems(m)` equal to `[]`.
- [ ] Implement it. Run `node --test tests/manifest.test.mjs`; it passes.

### Task 2: Package, registration, request function, complete and remove

**Files:**
- Create: `plugins/todoist/plugin.json`
- Create: `plugins/todoist/main.js`
- Create: `plugins/todoist/icon.svg`
- Create: `plugins/todoist/README.md`
- Create: `plugins/todoist/agent/CLAUDE.md`
- Create: `tests/helpers/fake-ctx.mjs`
- Create: `tests/helpers/fake-todoist.mjs`
- Test: `tests/todoist.test.mjs`
- Modify: `marketplace.json`

**Interfaces:**
- `plugin.json`: the constraints above, plus `name` "Todoist", a `summary` of at most 240 characters, `icon` "icon.svg", `main` "main.js", `agent.summary` and the four `settings` entries (`{key,label,type,default?,help?}`). The `token` help names Todoist › Settings › Integrations › Developer. `scope` help: "project" limits the list to the Project.
- `marketplace.json`: append `{id:"todoist", source:"./plugins/todoist", categories:["tasks"]}`. `featured` is left as it is.
- README follows R5 and names Connect 3.2.0. `agent/CLAUDE.md` is a short note about what the plugin is.
- `tests/helpers/fake-todoist.mjs`: `fakeTodoist({token='tok'} = {})` returns `{handle(url, opts), projects, tasks, requests, failNext(route, {status, headers?, body?, throws?}), hold(route) -> release()}`.
  - `route` is `"METHOD /path-pattern"`, for example `"POST /tasks/:id/close"`.
  - It serves `GET|POST /projects`, `GET /tasks` (`project_id`, `cursor`, `limit`), `GET /tasks/filter` (`query`), `GET /tasks/:id`, `POST /tasks`, `POST /tasks/:id`, `POST /tasks/:id/close` and `DELETE /tasks/:id`.
  - It answers 401 unless the request has `Authorization: Bearer <token>`.
  - `requests` records `{method, path, query, headers, body}`.
- `tests/helpers/fake-ctx.mjs`: `loadTodoist({settings={}, todoist}) -> {ops, fetches}`.
  - It reads defaults from `plugins/todoist/plugin.json`.
  - It imports `main.js` through a `data:text/javascript` URL, so it does not depend on Node's module detection.
  - It calls `apply(ctx)` and keeps the object passed to `ctx.tasks.provide`.
- `main.js` exports `apply(ctx)`, and internally provides `request(ctx, method, path, {query?, body?, requestId?, scope:'account'|'task'}) -> Promise<object|null>`.
  - It reads `token` on every call, trimmed.
  - A missing token throws `needs_token: Add your Todoist API token in the plugin's settings.` before any fetch.
  - A 204 response gives `null`.
  - `requestId` is sent as `X-Request-Id`.
- Error mapping:
  - 401 → `needs_token: Todoist rejected the token`.
  - 403 with scope `account` → the same `needs_token:` message. 403 with scope `task` → `refused: Todoist does not allow this change to the task`.
  - 429 → `rate_limited:<Retry-After or 60>: Todoist asked to slow down`.
  - 404 → `not_found: …`.
  - 5xx, a fetch that throws, or a body that is not JSON → `offline: …`.
  - Any other status → `refused: …`.
- `complete({id, requestId})` calls `POST /tasks/:id/close` with scope `task`. `remove({id, requestId})` calls `DELETE /tasks/:id` with scope `task`. A 404 on remove resolves as success.
- `list`, `create` and `update` are registered as stubs here. Tasks 3–5 fill them in.

Test-first: yes. The first failing test is `tests/todoist.test.mjs` › "apply registers exactly list, create, update, complete, remove". It fails because `plugins/todoist/main.js` does not exist.

- [ ] Write the registration test: `Object.keys(ops).sort()` equals the five names.
- [ ] Write the error tests, all through `complete`:
  - a token that is missing or only whitespace gives `needs_token:` and no fetch;
  - 401 gives `needs_token: Todoist rejected the token`, and the message differs from the missing-token one;
  - 403 gives `refused:` (test name "403 on a write to one task is refused");
  - 429 with `Retry-After: 7` gives `rate_limited:7:`, and with no header gives `rate_limited:60:`;
  - 404 gives `not_found:`, and so does a close of an already-closed task: never `refused:`;
  - 500, a throwing fetch and the body `<html>` each give `offline:`;
  - 418 gives `refused:`.
  - Every error message excludes the token and the fake's response body.
- [ ] Write the remove tests: "remove deletes the task" and "remove of a missing task succeeds".
- [ ] Implement it. Run `scripts/check.sh`; it exits 0, and Task 1's manifest checks accept the new package.

### Task 3: `list`, markers and the record rule

**Files:**
- Modify: `plugins/todoist/main.js`
- Test: `tests/todoist.test.mjs`

**Interfaces:**
- Produces `parseMarkers(description) -> {key, meeting, owner:{name,address}|null, source, notes}`. Task 4 uses it, together with `isRecord(task, label) -> boolean` (the app label is in `task.labels` and `parseMarkers(...).key` is set).
- Marker kinds are `key`, `source`, `meeting` and `owner`, matched case-insensitively, with optional Markdown emphasis. The last line of each kind wins.
  - `owner` counts only in the form `Name <address>`.
  - `source` counts only when it starts with `https://`.
  - A line that does not count stays in `notes`.
  - The pattern:
  ```js
  /^\s*[*_]*\s*(key|source|meeting|owner)\s*[*_]*\s*:\s*[*_]*\s*(.*?)\s*$/i
  ```
- `list()` returns `{tasks:[item]}`.
  - Scope "all" pages through `GET /tasks`. Scope "project" first looks up the Project by exact name through `GET /projects` (all pages, scope `account`), then pages with `project_id`. No Project means `{tasks:[]}`. `list` never creates a Project.
  - Each item has: `id`, `text` (content), `notes` (with marker lines stripped), `due` (`due.date` cut to 10 characters, or null), `labels`, `url` and `updatedAt` (`updated_at`). `kind` is the first of `budget`/`reply`/`waiting` found in labels, else `task`.
  - `key`, `meetingId` and `owner` are set only when `isRecord`. `source` is also set then.
  - For a waiting task, a leading `^[^\s:]{1,40}: ` is removed from `text`.
  - `text` is cut to 2,000 code points and `notes` to 20,000.
  - Past 5,000 items it throws `refused: Too many Todoist tasks to show; set Show to the Connect project in the plugin's settings.`
  - Every read uses scope `account`.

Test-first: yes. The first failing test is `tests/todoist.test.mjs` › "list returns every open task in scope with its due date". It fails because `list` is still the Task 2 stub.

- [ ] Write the tests, each named after its case:
  - scope all and scope project;
  - three pages of 200 are all read;
  - 5,001 tasks throw `refused:` naming Show;
  - cuts at 2,000/20,000, with an emoji at the boundary;
  - due with a time;
  - 403 on list gives `needs_token:`, and 403 on the Project lookup gives `needs_token:`;
  - a labelled 1.1.0 task gives key, meetingId and owner;
  - "keyed description without the label has no key or owner", with markers stripped from notes;
  - decorated markers and last-wins;
  - `Owner: Alice` stays in notes;
  - a waiting prefix is stripped, but "Re: budget" on a plain task is kept;
  - the same `id` across two lists;
  - a change made in the fake shows up in the next list.
- [ ] Implement it. Run `node --test tests/todoist.test.mjs`; it passes.

### Task 4: `create` with adoption, the Project, and single-flight

**Files:**
- Modify: `plugins/todoist/main.js`
- Test: `tests/todoist.test.mjs`

**Interfaces:**
- Consumes `request`, `parseMarkers`, `isRecord` and the item mapper from Task 3.
- `create({text, due?, key, requestId}) -> item`.
  1. It looks for a record for `key` in a run-scoped key index. The index is filled from `GET /tasks/filter?query=@<label>` (all pages, scope `account`), keeps only tasks where `isRecord` holds, and is rebuilt when older than 60 s. A hit returns that item and no POST is sent.
  2. Otherwise it resolves the Project id, cached per `token|name`. It looks the Project up with `GET /projects` and creates it once with `POST /projects {name}` when it is missing (scope `account`).
  3. It sends `POST /tasks {content:text, description:"key: <key>", project_id, labels:[label], due_date?}` with `requestId`, then adds the result to the index.
- Two maps make concurrent calls share one promise: `pending` by key and `projectPending` by name. Each entry is removed when its promise settles.
- Task 2's `complete` and `remove`, and any `not_found:`, drop the id from the index.

Test-first: yes. The first failing test is `tests/todoist.test.mjs` › "two interleaved creates with one key make one POST and one Project". The test holds `POST /tasks`, starts both creates, then releases. It fails because `create` is still the stub.

- [ ] Write the tests:
  - the interleaved case above, where both creates resolve to the same `id`;
  - a create sends `X-Request-Id`, the app label and the `key:` line;
  - "create adopts an existing labelled record in another project";
  - an unlabelled task with the same `key:` line is not adopted;
  - a missing Project is created once across two different keys;
  - a create after `remove` of the adopted task posts a new one;
  - 403 on `POST /tasks` gives `refused:`;
  - when the Project lookup fails, no `POST /tasks` is sent.
- [ ] Implement it. Run `node --test tests/todoist.test.mjs`; it passes.

### Task 5: `update`

**Files:**
- Modify: `plugins/todoist/main.js`
- Test: `tests/todoist.test.mjs`

**Interfaces:**
- `update({id, text?, due?, requestId}) -> item`. It sends `POST /tasks/:id` with scope `task`.
  - Only the fields that were given are sent: `content` and/or `due_date`. `due: ""` sends `due_string: "no date"`.
  - It never sends `description` or `labels`.
  - When `text` is given, it first reads `GET /tasks/:id` (scope `task`). If that task is waiting and its content has an owner prefix, the prefix is put back in front of the new text.

Test-first: yes. The first failing test is `tests/todoist.test.mjs` › "update sends only the given fields and \"\" clears the due date". It fails because `update` is still the stub.

- [ ] Write the tests:
  - text only;
  - due only;
  - `due: ""` clears the date;
  - a recurring due and the description stay unchanged after a text edit;
  - a waiting owner prefix is kept on a text edit;
  - 403 gives `refused:`;
  - when the read fails, no POST is sent.
- [ ] Implement it. Run `scripts/check.sh`; it exits 0.
