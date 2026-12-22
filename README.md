# CodeMie Connect plugins

Plugins for [CodeMie Connect](https://github.com/codemie-ai/codemie-connect). The repository is a marketplace:
`marketplace.json` at its root, and one folder per plugin under `plugins/`, each with its `plugin.json` manifest.

| Plugin | What it does |
|---|---|
| [CodeMie](plugins/codemie/README.md) | Your company's CodeMie in Connect: assistants, skills you can install for Claude Code or GitHub Copilot, and your last chats and budget on Today |
| [Meeting Recorder](plugins/meeting-recorder/README.md) | Turns on meeting recording in CodeMie Connect: the Teams calls you choose, transcribed on this computer into transcripts, notes and tasks |
| [Todoist](plugins/todoist/README.md) | Makes your Todoist Connect's task list: Today and Tasks show your Todoist tasks, and what you add, tick, move or edit in Connect is done in Todoist |

## In CodeMie Connect

The marketplace is built in as `codemie`. Open Settings → Plugins, press Fetch beside `codemie` under
Marketplaces, and install from the list. Connect fetches it only when you ask.

A plugin here may turn on a part of Connect with a `connect` block in its manifest:

```json
"connect": { "min": "3.1.0", "features": ["recording"] }
```

`min` is the oldest Connect it works with, and `features` the Connect features it turns on. The install sheet lists
them first, under "Turns on", and a Connect that doesn't know a feature, or is older than `min`, says "Needs a
newer Connect" instead of installing it.

A plugin can also run code and fill a role in Connect:

```json
"main": "main.js",
"client": "client.js",
"requires": ["tasks_provider"],
"provides": ["tasks"]
```

- `main` runs inside Connect and answers it through `ctx` (for a task provider, `ctx.tasks.provide`: list, add,
  update, close and remove tasks).
- `client` is the plugin's own page: Connect puts it in the sidebar under Plugins. It may load more modules from the
  plugin's folder (CodeMie's are in `ui/`).
- `provides` names the role the plugin fills, and `requires` the Connect capability that role needs. The install
  sheet asks for the role on its own line ("Hold your tasks" for `tasks`); the role is granted only once agreed.
- `uses` names what the plugin may use of Connect, for example `"codemie": { "chat": true }` for the CodeMie the user
  is signed in to. The install sheet lists each.

### Testing a plugin from this folder

Before a change is published, install it from your checkout: Settings → Plugins → Add marketplace, and type the
full path of this folder (for example `/Users/you/codemie-connect-plugins`). Connect reads a local marketplace where
it is, with no git and no network, so an edit shows after Refresh beside it. Install the plugin from that
marketplace's list: for Meeting Recorder the install sheet names "Meeting recording" under "Turns on", for Todoist
it asks to "Hold your tasks". An installed plugin is a copy, so to load an edit without bumping `version`, Remove it
(keeping its data, so a saved token stays) and install it again. Remove the local marketplace (and the plugin, if you
want the built-in one back) when you're done.

## Publishing

Connect lists this repository as the built-in `codemie` marketplace at `codemie-ai/codemie-connect-plugins` and
fetches its default branch when a person presses Fetch. To publish a change:

1. Bump the plugin's `version` in its `plugin.json`; Connect offers the update when the marketplace is fetched again.
2. Run `scripts/check.sh` before pushing.

Connect clones with `git clone --depth 1` over https only, and refuses a marketplace over 5000 files or 64 MB.

## Checks

```sh
scripts/check.sh   # syntax, then the tests (node --test tests/*.test.mjs): the manifests and each plugin's code
```

Writing a plugin: [.ai-run/guides/plugins/plugin-development.md](.ai-run/guides/plugins/plugin-development.md).

## License

Apache-2.0, see [LICENSE](LICENSE).
