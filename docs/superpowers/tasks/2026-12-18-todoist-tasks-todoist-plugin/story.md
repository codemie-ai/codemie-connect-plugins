---
schema_version: 1
id: todoist-tasks-todoist-plugin
parent: todoist-plugin-fix
repository: codemie-connect-plugins
depends_on: [todoist-tasks-provider-sync]
---
# Todoist 1.2.0 in codemie-connect-plugins — Story

**Date**: 2026-12-17
**Status**: Approved
**Ticket**: —
**Parent**: ../../story.md
**Feature**: todoist-tasks

---

## Context

- Todoist's source and tests live only in the old marketplace repository (`codemie-connect-marketplace`, old manifest format). The built-in `codemie` marketplace is now `codemie-connect-plugins`, which has no Todoist.
- The plugins repository's manifest checks don't accept the task-provider requirement, so a Todoist manifest needing it would fail them today.
- The plugins repository forbids copying another project's code or tests, so Todoist is rewritten there, using the old plugin as a behaviour reference only.
- Todoist 1.1.0 has already created tasks in users' Todoist accounts; the new version must recognise them.

---

## Complexity

**Size**: M (18/36) · **Recommended flow**: sdlc-standard

[Rationale set in Step 6]

---

## Story

**As a** Connect user who keeps my tasks in Todoist, **I want** a Todoist plugin in Connect's built-in marketplace that supplies my Todoist tasks and writes Connect's tasks back, **so that** my Todoist list and Connect stay the same.

---

## Background

Connect gains a task-provider capability in `todoist-tasks-provider-role`, `todoist-tasks-provider-read` and `todoist-tasks-provider-sync`. This slice delivers the plugin that fills it for Todoist: version 1.2.0, written under the plugins repository's rules, with its own tests, listed in the built-in marketplace, and able to read back what 1.1.0 wrote.

---

## Acceptance Criteria

- [ ] AC1: Given Connect offers the task-provider capability and the plugin's token is valid, when Todoist 1.2.0 loads, then it registers as Connect's task provider with no error.
- [ ] AC2: Given the plugin's Show setting is "all projects" (or "only the Connect project"), when Connect asks for open tasks, then the plugin returns every open Todoist task in that scope, with due dates, so Connect can tell due today and overdue from the rest.
- [ ] AC3: Given Connect sends a completion, a title or due-date edit, a removal or a dismissal for a Todoist task, when the plugin applies it, then the same change appears in Todoist; a dismissal closes the task in Todoist. Given a task changed in Todoist, when Connect asks for changes since its last sync, then the plugin returns it. A task's To do / In progress / Waiting column survives the round trip.
- [ ] AC4: Given Connect asks the plugin to create a task, when it runs, then the task is created once in the plugin's Project with the app label, and the same create sent again does not make a duplicate.
- [ ] AC5: Given Todoist holds tasks that Todoist 1.1.0 created from Connect, when the plugin lists them, then they come back as Connect's own tasks, with their owner and meeting, and none is created again.
- [ ] AC6: Given a new install, when the user opens the plugin catalogue, then Todoist 1.2.0 is listed in the built-in `codemie` marketplace and can be installed from there.
- [ ] AC7 (negative): Given the token is missing or rejected, or Todoist can't be reached, when Connect asks the plugin to list or change tasks, then the plugin reports which of the three it is (missing token, rejected token, or offline) and makes no partial change in Todoist.
- [ ] AC8 (negative): Given a plugin manifest in this repository requires a capability Connect doesn't define, when the repository's checks run, then they fail; a manifest requiring the task-provider capability passes.

---

## Out of Scope

- NG3: Todoist features the 1.1.0 plugin doesn't have (sections, sub-tasks, comments, recurring-rule editing, priorities beyond what 1.1.0 maps).
- NG4: Changes to the Knowledge or Meeting Recorder plugins' code.
- The host capability (children `todoist-tasks-provider-role`, `todoist-tasks-provider-read`, `todoist-tasks-provider-sync`) and re-pointing existing installs (child `todoist-tasks-marketplace-migration`).

---

## Decisions

- D1: What should this story deliver? → Restore Todoist fully: bring the task-provider capability to main, written against main's current plugin host; move Todoist into `codemie-connect-plugins`; Todoist tasks on Today again, two-way — user
- D2: Which Todoist tasks appear on Today? → Due today and overdue only; Tasks lists all open tasks in the plugin's Show scope — user
- D6: How is Todoist moved to the new repository? → Rewritten there under its rules, with its own tests, not copied — proposed by PO: `codemie-connect-plugins` rule R6 forbids copying another project's code or tests (technical-analysis.md §6)
- D7: What version does the moved plugin get? → 1.2.0, so the automatic update in parent AC6 is an upgrade over 1.1.0 — proposed by PO: the update must be newer than the installed 1.1.0
- D8: Must the rewrite read the tasks 1.1.0 wrote into Todoist? → Yes: they come back as Connect's own, with owner and meeting, no duplicates (AC5) — proposed by PO: architecture review
- D9: Which Connect tasks go to Todoist? → Those in To do or later, never suggestions in To review — proposed by PO: architecture review (Connect does the filtering; the plugin creates what it is sent)
- D10: What happens to a Todoist task's column and to Dismiss? → Columns To do / In progress / Waiting are kept across syncs; Dismiss closes it in Todoist (AC3) — proposed by PO: architecture review

---

## Open Questions

- None

---

## Constraints

- Repository: `codemie-connect-plugins` (Todoist 1.2.0, `marketplace.json` entry, manifest checks accept the task-provider requirement). Source: parent technical-analysis.md §2, §8.
- Dependency: `todoist-tasks-provider-sync` — Connect's task-provider capability (role, read and sync) lands before (or with) this plugin. `todoist-tasks-marketplace-migration` depends on this slice being published.
- Follow `codemie-connect-plugins/.ai-run/guides/plugins/plugin-development.md` (R1–R6, commit subject "<Name> <version>: ..."). No code, tests or fixtures copied from `codemie-connect-marketplace` (R6); the old repository is a behaviour reference only.
- The parent's end-to-end check (upgrade a real install with Todoist 1.1.0 and confirm parent AC1, AC2 and AC6 together) lives in the parent's Constraints.
