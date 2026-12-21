# Todoist 1.2.0 in codemie-connect-plugins — Spec

**Story**: `story.md` · **Size**: M (18/36) · **Analysis**: `technical-analysis.md` · **Host contract**: codemie-connect `docs/superpowers/tasks/2026-12-17-todoist-tasks-provider-sync/spec.md`

## Intent

Connect's task-provider capability (`requires: ["tasks_provider"]`, `provides: ["tasks"]`, Connect `src-tauri/src/plugins/manifest.rs:33-46`) needs a Todoist plugin in the built-in `codemie` marketplace. This repo (origin/main) has only `meeting-recorder` and no plugin with code. Todoist 1.2.0 is written here from scratch under R1–R6. The old marketplace plugin is a behaviour reference only (R6).

## Behavior

1. **Package.** `plugins/todoist/` holds `plugin.json`, `main.js`, `icon.svg`, `README.md` and `agent/CLAUDE.md`. The manifest has:
   - id `todoist`, version `1.2.0`;
   - `requires: ["tasks_provider"]`, `provides: ["tasks"]`;
   - `uses.network.hosts: ["api.todoist.com"]`;
   - `connect.min: "3.2.0"` with `features: []`;
   - four settings: `token` (secret), `project` (default "Connect"), `scope` (default "all"; "project" limits the list to the Project) and `label` (default "connect").

   These are the 1.1.0 setting keys, so the token survives the upgrade. The README states the Connect version it needs (R5).
2. **Registration.** `apply(ctx)` calls `ctx.tasks.provide` with exactly `list`, `create`, `update`, `complete` and `remove`. These are the only operations Connect asks for (`task_sync/round.rs:51`, `task_sync/derive.rs:233,413,445`). The token is read from settings on each call and is never logged, stored elsewhere or put in a message.
3. **list.** Returns `{tasks:[…]}` with every open task in scope (all projects, or the Project only). Each item has:
   - `id` (Todoist's task id, the same on every `list`), `text`, `notes` and `due` (`YYYY-MM-DD` or null);
   - `labels`, `url` and `updatedAt`;
   - `kind`, from 1.1.0's kind labels `budget` / `reply` / `waiting`, else `task` (Connect keeps it as providerKind and places no task in a column from it, `task_provider.rs:308,315`);
   - `key`, `meetingId` and `owner {name, address}`, read from the description's marker lines, only for a task that is Connect's record (rule in 4).

   This matches what Connect reads (`task_provider.rs:285-318`). A change made in Todoist shows up in the next `list`. The answer must fit Connect's limits: 10 s per ask, at most 5,000 items, `text` up to 2,000 and `notes` up to 20,000 characters (`task_provider.rs:27-36, 251-259`). So `list` follows Todoist's pages to the end at the largest page size, cuts `text` and `notes` to those lengths, and past 5,000 items throws `refused:` with a sentence telling the user to set Show to the Connect project.
4. **1.1.0 tasks.** A task is Connect's record K when it carries the app label (the `label` setting) and a `key: K` line; `list` and `create` both use this one rule. The plugin reads 1.1.0's description lines `key:`, `meeting:` and `owner: Name <address>`, using the last line of each kind. These marker lines, and any other marker-like line, are removed from every task's notes, labelled or not. A waiting task's leading "FirstName: " owner prefix is removed from the text on read.
5. **create** `{text, due?, key, requestId}`.
   - If an open task in any project is Connect's record for `key`, that task is returned and nothing is created.
   - Otherwise one task is created in the Project with the app label and a `key:` line, and `requestId` is sent as `X-Request-Id`.
   - It answers the task with its `id`.
   - The Project is looked up by name, and created once if Todoist has none.
   - One create per `key` runs at a time: a second create for a key whose create is pending waits for it and returns its result. The Project lookup-or-create follows the same rule per Project name.
6. **update** `{id, text?, due?, requestId}`. Sends only the fields given, and `due: ""` clears the date. Description, labels and a recurring due are left alone unless named. An existing owner prefix on a waiting task is kept when the text changes.
7. **complete / remove** `{id, requestId}`. `complete` closes the task (Connect also sends Dismiss as `complete`). `remove` deletes it, and a task that is already gone counts as removed.
8. **Errors.** Every failure throws one coded message, with no token and no response body in it:

   | Cause | Message |
   |---|---|
   | Token missing | `needs_token: Add your Todoist API token …` |
   | 401, or 403 on `list` or the Project lookup | `needs_token: Todoist rejected the token` (different wording from missing) |
   | 403 on a write to one task id | `refused:` (Connect drops that entry and shows it for that task, not a token hold) |
   | 429 | `rate_limited:<seconds>:` (Retry-After, else 60) |
   | 404 | `not_found:` |
   | 5xx, network failure or unreadable body | `offline:` |
   | Any other status | `refused:` |

   An operation that fails sends no further write.
9. **Catalogue and checks.**
   - `marketplace.json` lists `todoist` with category `tasks`. It is not added to `featured`.
   - `tests/manifest.test.mjs` gains `REQUIRES` (feat/knowledge-2's name), a copy of Connect `src-tauri/src/plugins/manifest.rs` FEATURES (the `requires` vocabulary, not `features.rs`), which includes `tasks_provider`. Every manifest's `requires` must be in it. ROLES is copied as a small table `[role, feature, usesKey?]` (`manifest.rs:43-46`): a manifest providing a role must require its feature.
10. **Tests.** `tests/todoist.test.mjs` runs on newly written fakes of `ctx` (settings, http, tasks) and of the Todoist API. It never calls the live API. It covers each 403 case, a keyed description without the label (no key, no owner), and two interleaved creates with one key (one POST, one Project).

## Acceptance criteria

- AC1: Given a valid token, when the plugin loads, it registers the five operations with no error (story AC1).
- AC2: Given Show "all" or "project", when `list` runs, every open task in that scope comes back with its due date (story AC2).
- AC3: Given Connect sends `complete`, `update` (text or due, `""` clears) or `remove`, then the same change is made in Todoist, and a Todoist-side change shows up in the next `list`, with each task's `id` the same across `list` calls. Columns are never written to Todoist.
- AC4: Given `create` with a key, when it runs twice, exactly one task exists in the Project with the app label (story AC4).
- AC5: Given tasks written by 1.1.0, when listed, they carry their `key`, `owner` and `meetingId`, and `create` with that key makes no new task (story AC5).
- AC6: `marketplace.json` lists Todoist 1.2.0 and the repo checks pass (story AC6).
- AC7: Given a missing token, a rejected token or an unreachable Todoist, the operation throws a distinct `needs_token:` (missing vs rejected) or `offline:` message and makes no write (story AC7).
- AC8: A manifest requiring an unknown capability fails `scripts/check.sh`, and one requiring `tasks_provider` passes (story AC8).
- AC9: A 403 on `list` or the Project lookup throws `needs_token:`; a 403 on a write to one task throws `refused:`.
- AC10: A task with a `key:` line but without the app label is listed with no `key`, `meetingId` or `owner`, and its marker lines are stripped from `notes`.
- AC11: Two creates with one key, interleaved, make one POST and at most one Project.
- AC12: `list` reads every page; past 5,000 items it throws `refused:` naming the Show setting; `text` and `notes` are cut to 2,000 and 20,000 characters.

## Non-goals

- Todoist features 1.1.0 lacks: sections, sub-tasks, comments, recurring-rule editing, priorities (story NG3).
- Changes to the Knowledge or Meeting Recorder plugins' code (story NG4).
- The host capability and re-pointing existing installs (story Out of Scope item 3).
- `status` and `changedSince` operations.
- Accepting 1.1.0's nested `{task}` / `{patch}` create and update shapes.
- Reopening completed tasks, and writing owner, notes, kind or column to Todoist.
- Connect starts every provider task in To do; 1.1.0's waiting label does not place it in Waiting. Seeding a Waiting column from providerKind is a host follow-up for the provider-sync owner.

## Decisions

- D6: Rewritten here with its own tests and fakes, not copied.
- D7: Version 1.2.0, so installs of 1.1.0 update to it.
- D8: 1.1.0's tasks are read back with key, owner and meeting.
- `connect.min` 3.2.0 over 3.1.0 or blank, assuming the next minor release of Connect ships `tasks_provider`. If it ships under another number, bump `connect.min` and the version (R3) — user
- Only the five operations Connect calls, over all seven, so "changes since last sync" means the next `list` — user
- Flat create/update shape only, over also accepting 1.1.0's nested shape.
- 1.1.0 setting keys and defaults, over new names, so the token carries over.
- 1.1.0's description marker lines, over a new format, to recognise 1.1.0 tasks.
- An owner prefix is kept on a text edit, over dropping it.
- Creating the missing Project counts as setup, over treating it as a partial change.
- Listed but not featured in the marketplace, over featured.
- A required-capability check is added to the manifest test, over none (origin/main has no `requires` check).
- 1.1.0 `waiting` tasks start in To do (non-goal, `kind` still emitted), over a host change seeding Waiting from providerKind — requester, answers AR-6
- 403 on a single-task write is `refused:`, over `needs_token:`, so one forbidden task does not hold every queued write.
- A task is Connect's record only with the app label and a `key:` line, over any keyed description, so an unlabelled task cannot supply a key or owner.
- create adopts a keyed record in any project, over only in the Project, to agree with Connect's confirm.
- One pending create per key and one Project lookup-or-create per name, over relying on `X-Request-Id` alone.
- `list` pages to the end and refuses past 5,000 items with a Show hint, over returning one page or letting Connect reject it as oversize.
- The check's list is named `REQUIRES` and copied from `manifest.rs` with ROLES as a table, over a new `CONNECT_REQUIRES` name and a single tasks rule.

## Known gaps and risks

- A collaborator who can apply the app label in a shared project still passes the record check. A task whose label the user removed no longer counts as Connect's. Tasks made under an earlier, different `label` setting are not recognised.
- Todoist's `X-Request-Id` deduplication window has not been checked; single-flight covers replays within one plugin run only.
- `feat/knowledge-2` adds the same `REQUIRES` list to `tests/manifest.test.mjs`. Expect a one-line merge conflict there.
- `connect.min` 3.2.0 is an assumption about Connect's release number.
- Not verified: Todoist's largest page size and the time to list a large account within 10 s; Todoist's own content/description length limits; Todoist's per-object 403 behaviour.
