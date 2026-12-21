# Verification scenarios — todoist-tasks-todoist-plugin

13 scenarios

| ID | Title | Priority | Layer | Covers |
|---|---|---|---|---|
| todoist-tasks-todoist-plugin_TC_001 | Todoist 1.2.0 installs from the built-in marketplace and becomes Connect's task provider | P1 | e2e_cli | AC1, AC6, AC6: Todoist 1.2.0 is listed in the built-in codemie marketplace and can be installed from there, AC6: marketplace.json lists Todoist 1.2.0 and the repo checks pass |
| todoist-tasks-todoist-plugin_TC_002 | Show all lists every open task across projects with due dates through a Connect read round | P1 | e2e_cli | AC2, AC3 |
| todoist-tasks-todoist-plugin_TC_003 | Show project limits the list to the Project | P1 | e2e_cli | AC2 |
| todoist-tasks-todoist-plugin_TC_004 | A Connect task is created once in the Project with the app label, via Connect's sync | P1 | e2e_cli | AC4 |
| todoist-tasks-todoist-plugin_TC_005 | 1.1.0 tasks come back as Connect's records and create with their key makes nothing new | P1 | e2e_cli | AC5 |
| todoist-tasks-todoist-plugin_TC_006 | Connect edits, completes, dismisses and removes reach Todoist | P1 | e2e_cli | AC3 |
| todoist-tasks-todoist-plugin_TC_007 | Missing, rejected token and unreachable Todoist give distinct codes and no write | P2 | e2e_cli | AC7 |
| todoist-tasks-todoist-plugin_TC_008 | 403 on list or Project lookup is needs_token; 403 on one task write is refused | P2 | e2e_cli | AC9 |
| todoist-tasks-todoist-plugin_TC_009 | A keyed task without the app label is not Connect's record | P2 | e2e_cli | AC10 |
| todoist-tasks-todoist-plugin_TC_010 | Two interleaved creates with one key make one POST and one Project | P2 | e2e_cli | AC11 |
| todoist-tasks-todoist-plugin_TC_011 | list pages to the end, cuts long text and refuses past 5,000 items | P2 | e2e_cli | AC12 |
| todoist-tasks-todoist-plugin_TC_012 | Manifest check rejects an unknown required capability and accepts tasks_provider | P2 | e2e_cli | AC8 |
| todoist-tasks-todoist-plugin_TC_013 | 429 answers rate_limited with Retry-After seconds | P3 | e2e_cli |  |

### todoist-tasks-todoist-plugin_TC_001 — Todoist 1.2.0 installs from the built-in marketplace and becomes Connect's task provider

**Preconditions**

- Connect plugin host harness (cargo test in a scratch copy of Connect) with Todoist 1.2.0 installed from this repo's marketplace folder; api.todoist.com redirected to a local fake Todoist (Connect at version 3.2.0, the release connect.min names)

1. add the plugins repo as a folder marketplace and ask for the todoist offer → offer is not refused; version 1.2.0; sheet lists network api.todoist.com
2. install, agree to the sheet, enable and reload the plugin manager → no load problems
3. ask Connect which plugin is the task provider → todoist with list, create, update, complete, remove

- Verification: spec Behavior 1-2, AC1, AC6; also records admission at Connect 3.1.0 for information
- Disposition: automate — run by verification

### todoist-tasks-todoist-plugin_TC_002 — Show all lists every open task across projects with due dates through a Connect read round

**Preconditions**

- Connect plugin host harness (cargo test in a scratch copy of Connect) with Todoist 1.2.0 installed from this repo's marketplace folder; api.todoist.com redirected to a local fake Todoist
- Todoist token setting holds the fake's test token (by role: fake Todoist account)

1. seed fake Todoist with open tasks in two projects (one with a due date) and one closed task → -
2. run a Connect sync round with the provider list in use → Connect's provider list holds every open task of both projects, none closed, each due as YYYY-MM-DD or empty
3. change a task's content in fake Todoist and run another round → the changed text shows with the same id

- Verification: spec Behavior 3, AC2, AC3
- Disposition: automate — run by verification

### todoist-tasks-todoist-plugin_TC_003 — Show project limits the list to the Project

**Preconditions**

- Connect plugin host harness (cargo test in a scratch copy of Connect) with Todoist 1.2.0 installed from this repo's marketplace folder; api.todoist.com redirected to a local fake Todoist
- Todoist token setting holds the fake's test token (by role: fake Todoist account)

1. set scope to project and run list → only tasks of the Connect project come back

- Verification: spec Behavior 3, AC2
- Disposition: automate — run by verification

### todoist-tasks-todoist-plugin_TC_004 — A Connect task is created once in the Project with the app label, via Connect's sync

**Preconditions**

- Connect plugin host harness (cargo test in a scratch copy of Connect) with Todoist 1.2.0 installed from this repo's marketplace folder; api.todoist.com redirected to a local fake Todoist
- Todoist token setting holds the fake's test token (by role: fake Todoist account)

1. create a personal task in Connect while sync is on and run a round → fake Todoist gets one POST /tasks with X-Request-Id, in project Connect (created once), label connect, description key line
2. run another round → no second POST /tasks; the Connect task is linked to the Todoist id

- Verification: spec Behavior 5, AC4
- Disposition: automate — run by verification

### todoist-tasks-todoist-plugin_TC_005 — 1.1.0 tasks come back as Connect's records and create with their key makes nothing new

**Preconditions**

- Connect plugin host harness (cargo test in a scratch copy of Connect) with Todoist 1.2.0 installed from this repo's marketplace folder; api.todoist.com redirected to a local fake Todoist
- Todoist token setting holds the fake's test token (by role: fake Todoist account)

1. seed a task labelled connect with key:, meeting:, owner: lines and a waiting task with an owner prefix → -
2. list → item carries key, meetingId, owner {name,address}; marker lines absent from notes; waiting prefix removed from text
3. create with that key → the existing task is answered; no POST /tasks

- Verification: spec Behavior 4-5, AC5
- Disposition: automate — run by verification

### todoist-tasks-todoist-plugin_TC_006 — Connect edits, completes, dismisses and removes reach Todoist

**Preconditions**

- Connect plugin host harness (cargo test in a scratch copy of Connect) with Todoist 1.2.0 installed from this repo's marketplace folder; api.todoist.com redirected to a local fake Todoist
- Todoist token setting holds the fake's test token (by role: fake Todoist account)

1. edit a provider task's text and due in Connect and run a round → Todoist content and due date changed; description and labels untouched
2. clear its due date in Connect and run a round → Todoist task has no due date
3. mark one task done and dismiss another in Connect and run a round → both closed in Todoist
4. remove one in Connect and run a round → it is deleted in Todoist

- Verification: spec Behavior 6-7, AC3
- Disposition: automate — run by verification

### todoist-tasks-todoist-plugin_TC_007 — Missing, rejected token and unreachable Todoist give distinct codes and no write

**Preconditions**

- Connect plugin host harness (cargo test in a scratch copy of Connect) with Todoist 1.2.0 installed from this repo's marketplace folder; api.todoist.com redirected to a local fake Todoist
- Todoist token setting holds the fake's test token (by role: fake Todoist account)

1. clear the token and call list and create → needs_token: (missing wording); no request reaches the fake
2. set a wrong token and call list and create → needs_token: (rejected wording, different from missing); no POST
3. make the fake drop the connection, then answer 500 → offline: each time; no POST
4. check every message → none contains the token

- Verification: spec Behavior 8, AC7
- Disposition: automate — run by verification

### todoist-tasks-todoist-plugin_TC_008 — 403 on list or Project lookup is needs_token; 403 on one task write is refused

**Preconditions**

- Connect plugin host harness (cargo test in a scratch copy of Connect) with Todoist 1.2.0 installed from this repo's marketplace folder; api.todoist.com redirected to a local fake Todoist
- Todoist token setting holds the fake's test token (by role: fake Todoist account)

1. fake answers 403 to GET /tasks → list throws needs_token:
2. fake answers 403 to GET /projects during a create → needs_token:; no POST /tasks
3. fake answers 403 to a task update → refused:

- Verification: spec Behavior 8, AC9
- Disposition: automate — run by verification

### todoist-tasks-todoist-plugin_TC_009 — A keyed task without the app label is not Connect's record

**Preconditions**

- Connect plugin host harness (cargo test in a scratch copy of Connect) with Todoist 1.2.0 installed from this repo's marketplace folder; api.todoist.com redirected to a local fake Todoist
- Todoist token setting holds the fake's test token (by role: fake Todoist account)

1. seed a task with key:/owner: lines but no connect label → listed with no key, meetingId or owner; notes have the marker lines stripped
2. create with that key → a new task is created in the Project

- Verification: spec Behavior 4, AC10
- Disposition: automate — run by verification

### todoist-tasks-todoist-plugin_TC_010 — Two interleaved creates with one key make one POST and one Project

**Preconditions**

- Connect plugin host harness (cargo test in a scratch copy of Connect) with Todoist 1.2.0 installed from this repo's marketplace folder; api.todoist.com redirected to a local fake Todoist
- Todoist token setting holds the fake's test token (by role: fake Todoist account)

1. with no Project, send two creates for one key at once → both answer the same id; one POST /projects, one POST /tasks

- Verification: spec Behavior 5, AC11
- Disposition: automate — run by verification

### todoist-tasks-todoist-plugin_TC_011 — list pages to the end, cuts long text and refuses past 5,000 items

**Preconditions**

- Connect plugin host harness (cargo test in a scratch copy of Connect) with Todoist 1.2.0 installed from this repo's marketplace folder; api.todoist.com redirected to a local fake Todoist
- Todoist token setting holds the fake's test token (by role: fake Todoist account)

1. seed 450 tasks, one with 2,100-char text and 21,000-char description → list returns 450 items via pages of 200; text 2,000 and notes 20,000 characters
2. seed to 5,001 tasks → list throws refused: naming the Show setting

- Verification: spec Behavior 3, AC12
- Disposition: automate — run by verification

### todoist-tasks-todoist-plugin_TC_012 — Manifest check rejects an unknown required capability and accepts tasks_provider

**Preconditions**

- a temp copy of the plugins repository

1. run scripts/check.sh on the copy → exit 0
2. change todoist's requires to an unknown capability and run scripts/check.sh → non-zero exit naming the capability

- Verification: spec Behavior 9, AC8
- Disposition: automate — run by verification

### todoist-tasks-todoist-plugin_TC_013 — 429 answers rate_limited with Retry-After seconds

**Preconditions**

- Connect plugin host harness (cargo test in a scratch copy of Connect) with Todoist 1.2.0 installed from this repo's marketplace folder; api.todoist.com redirected to a local fake Todoist
- Todoist token setting holds the fake's test token (by role: fake Todoist account)

1. fake answers 429 Retry-After 17 to GET /tasks → list throws rate_limited:17:
2. fake answers 429 with no Retry-After → rate_limited:60:

- Verification: spec Behavior 8 error table
- Disposition: automate — run by verification

