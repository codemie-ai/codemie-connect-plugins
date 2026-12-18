# Todoist

Shows your open Todoist tasks on CodeMie Connect's Tasks page and keeps the two in step. A task you add, edit, finish
or remove in Connect is added, edited, closed or deleted in Todoist, and a change you make in Todoist shows up in
Connect the next time it reads the list.

- Adds **Todoist** as the task provider in CodeMie Connect: Settings → Tasks lists it once the plugin is installed.
- Settings → Plugins → Todoist holds its settings: your **API token** (Todoist › Settings › Integrations › Developer),
  the **Project** new tasks go to ("Connect", created when missing), **Show** ("all" projects or only the
  "project") and the **Label** that marks the tasks Connect created ("connect").
- Its own **Todoist** page in Connect's sidebar shows whether Connect reaches Todoist, your open tasks counted
  by due date (overdue, today, upcoming, no date), how many were added from Connect, the projects holding most,
  and the settings in use.
- Tasks made by Todoist 1.1.0 keep their link to Connect, and the token you saved for 1.1.0 carries over.
- Talks only to `api.todoist.com`; the token stays in Connect's plugin secrets.

Needs CodeMie Connect 3.2.0 or later.

Part of the [CodeMie Connect plugins](../../README.md) marketplace.
