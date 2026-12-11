# CodeMie Connect plugins

Plugins for [CodeMie Connect](https://github.com/codemie-ai/codemie-connect). The repository is an Echo-format
marketplace (`echo-marketplace.json` at its root, one folder per plugin under `plugins/`), so the same packages
install in CodeMie Connect and in Echo.

| Plugin | What it does |
|---|---|
| [Meeting Recorder](plugins/meeting-recorder/README.md) | Turns on meeting recording in CodeMie Connect: the Teams calls you choose, transcribed on this computer into transcripts, notes and tasks |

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

## In Echo

Add the marketplace as any other (`codemie-ai/codemie-connect-plugins`). Echo doesn't read the `connect` block, so a
plugin that only turns on a Connect feature, such as Meeting Recorder, installs and stays inert: Echo records calls
on its own.

## Checks

```sh
scripts/check.sh                       # syntax, then the manifest tests (node --test tests/*.test.mjs)
ECHOCTL=/path/to/echoctl scripts/check.sh   # also Echo's own `echoctl plugin check`
```

Writing a plugin: [.ai-run/guides/plugins/plugin-development.md](.ai-run/guides/plugins/plugin-development.md).

## License

Apache-2.0, see [LICENSE](LICENSE).
