# Technical Research — Todoist 1.2.0 in codemie-connect-plugins

**Task**: rewrite Todoist under plugin.json, provider ops, tests and fakes, marketplace entry, manifest checks
**Generated**: 2026-12-17 (sliced from the parent technical-analysis.md)
**Research path**: filesystem (scoped workspace)

Workspace root: `/Users/Nikita_Levyankov/repos/codemie-ai`

| Repo id | Path | Revision | Impact |
|---|---|---|---|
| codemie-connect-plugins | `codemie-connect-plugins` | `d2e4a53` on `feat/knowledge-2` | affected: no Todoist; tests pin `REQUIRES` without `tasks_provider` |
| codemie-connect-marketplace | `codemie-connect-marketplace` | `444d78d` on `main` | behaviour reference only (R6: no copying) |
| codemie-connect | `codemie-connect` | `9212714a` | reference only: host contract from `todoist-tasks-provider-role`, `todoist-tasks-provider-read` and `todoist-tasks-provider-sync` |

---

## 1. Original Context

Slice of the parent: rewrite Todoist under the plugins repo rules (`plugin.json`, provider ops, token/project/scope/label settings, reading back tasks 1.1.0 created), with its own tests and fakes, list it in `marketplace.json`, and accept `tasks_provider` in the manifest checks (parent AC4–AC5, AC7, AC9 plugin side; AC6 read-back).

---

## 2. Codebase Findings

### Existing Implementations
- `codemie-connect-plugins:marketplace.json` — plugins `meeting-recorder`, `knowledge` only; no Todoist.
- `codemie-connect-plugins:plugins/knowledge/plugin.json` — reference for the format: `requires`/`provides`/`connect.min`, `main` + `client` + `agent`.
- Behaviour reference (not to copy): `codemie-connect-marketplace:plugins/todoist/main.js` (483 lines, no imports). Calls `https://api.todoist.com/api/v1`, token read from settings each call; `ctx` used: `tasks` (482), `settings` (224), `http` (249), `store` (280-364). Manifest `echo-plugin.json`: `requires: ["tasks_provider"]`, `provides: ["tasks"]`, `uses.network.hosts: ["api.todoist.com"]`, settings token (secret) / project / scope / label; no `client`, no `widgets`. Tests `tests/todoist/{mapping,provider}.test.mjs` with `tests/helpers/{fake-ctx,fake-todoist}.mjs`.

### Decisions Already in the Code
- Manifest file `plugin.json` (Connect falls back to `echo-plugin.json`); catalog `marketplace.json`.
- `provides` other than `reply-context` is validated, never a gate (Connect `manifest.rs:173-174`).

### Task Statements Checked Against the Code
- "which has only meeting-recorder and knowledge — no Todoist" — holds.
- "Knowledge as reference" for `plugin.json` — holds.
- "main.js:482 calls ctx.tasks.provide" — holds (old repo).

### Consumers of Changed Contracts
- `tests/manifest.test.mjs:26` (`REQUIRES`) and `:54` (asserts each `requires` is in it) — must accept `tasks_provider`.
- `marketplace.json` — read by Connect's marketplace fetch (and by the migration in `todoist-tasks-marketplace-migration`).

### Consumed contract (from the other repo, reference only)
- Connect's `tasks_provider` feature, `tasks` role and `ctx.tasks.provide({status, list, changedSince, create, update, complete, remove})` — delivered by `todoist-tasks-provider-role`, `todoist-tasks-provider-read` and `todoist-tasks-provider-sync` in `codemie-connect`. Connect does the outbox, merge and To review filtering; the plugin answers the ops.

### Architecture and Layers Affected
- `plugins/todoist/` (new: `plugin.json`, `main.js`, `icon.svg`, `README.md`), `marketplace.json`, `tests/`.

### Integration Points
- Todoist REST `https://api.todoist.com/api/v1` through `ctx.http.fetch` with `uses.network.hosts`.
- Token as a `secret` setting (stored by Connect under its private root).

### Patterns and Conventions
- One `tests/*.test.mjs` per plugin; `scripts/check.sh` (`node --check`, `node --test`).

---

## 3. Documentation Findings

### Guides and Architecture Docs
- `codemie-connect-plugins/.ai-run/guides/plugins/plugin-development.md` — layout (`marketplace.json`, `plugins/<id>/plugin.json`, `icon.svg`, `README.md`, `agent/CLAUDE.md`), rules R1–R6, commit subject "<Name> <version>: …".

### Architectural Decisions
- R3: `connect.min` set to the first Connect release with the feature.
- R6: write your own code and words; never copy another project's code, tests or fixtures.

### Derived Conventions
- Plugin tests use fakes of `ctx` and the remote service.

---

## 4. Testing Landscape

### Existing Coverage
- `tests/manifest.test.mjs`, `tests/knowledge.test.mjs`. Old repo's Todoist tests are reference only.

### Testing Framework and Patterns
- `node --test` over `.mjs`, via `scripts/check.sh`.

### Coverage Gaps
- No Todoist tests or fake ctx/Todoist helpers in this repo.

---

## 5. Configuration and Environment

### Environment Variables
- None found.

### Configuration Files
- `plugins/todoist/plugin.json`, `marketplace.json`.

### Feature Flags and Deployment Concerns
- `requires: ["tasks_provider"]` and `connect.min` gate install on older Connect. Version 1.2.0 so existing 1.1.0 installs update.

---

## 6. Risk Indicators

- R6 forbids copying the old Todoist code and tests; behaviour must be re-derived.
- `tests/manifest.test.mjs:26` fixes `REQUIRES` without `tasks_provider`; a Todoist manifest fails it today.
- Tasks 1.1.0 created in Todoist must be recognised (owner, meeting) to avoid duplicates.

---

## 7. Summary for Complexity Assessment

The plugins repo has no Todoist, no Todoist tests and manifest checks that reject `tasks_provider`. The plugin is a host-half-only provider: settings token/project/scope/label, Todoist REST over `ctx.http`, ops status/list/changedSince/create/update/complete/remove, registered via `ctx.tasks.provide`. Knowledge's `plugin.json` is the format reference; the old marketplace plugin is a behaviour reference only. Key risks: R6 no-copy, reading back 1.1.0 tasks, and the dependency on Connect's capability.

---

## 8. External References

- `/Users/Nikita_Levyankov/repos/codemie-ai/codemie-connect-marketplace/plugins/todoist` (`444d78d`) — behaviour reference. Manifest: `"id":"todoist","version":"1.1.0","engine":">=1.0","requires":["tasks_provider"],"provides":["tasks"]`, `uses.network.hosts: ["api.todoist.com"]`. Settings: `token` (secret, "Todoist › Settings › Integrations › Developer"), `project` (default "Connect"), `scope` (default "all"), `label` (default "connect"). Header (lines 1-7): host half only, `list`/`changedSince` cover all projects or only the Project, new tasks go to the Project. Error prefix `needs_token:` and others at about lines 190-205.
- `/Users/Nikita_Levyankov/repos/codemie-ai/codemie-connect-plugins` (`d2e4a53`) — `marketplace.json` `{"name":"codemie","featured":["meeting-recorder","knowledge"],…}`; Knowledge `plugin.json` `"connect":{"min":"3.1.0","features":[]}`; `tests/manifest.test.mjs:26` `REQUIRES = ['work','deliver','deliver_provider','echo','reply_context']`.
- `codemie-connect` (reference only) — host contract from `todoist-tasks-provider-role`, `todoist-tasks-provider-read` and `todoist-tasks-provider-sync`.
