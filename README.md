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

### Testing a plugin from this folder

Before a change is published, install it from your checkout: Settings → Plugins → Add marketplace, and type the
full path of this folder (for example `/Users/you/codemie-connect-plugins`). Connect reads a local marketplace where
it is, with no git and no network, so an edit shows after Refresh beside it. Install Meeting Recorder from that
marketplace's list; the install sheet names "Meeting recording" under "Turns on". Remove the local marketplace
(and the plugin, if you want the built-in one back) when you're done.

## In Echo

Add the marketplace as any other (`codemie-ai/codemie-connect-plugins`). Echo doesn't read the `connect` block, so a
plugin that only turns on a Connect feature, such as Meeting Recorder, installs and stays inert: Echo records calls
on its own.

Every plugin here stays Echo-compatible: an Echo-format manifest (`echo-plugin.json`) and Echo's marketplace layout,
with Connect-only parts in the `connect` block, which Echo ignores. `scripts/check.sh` with `ECHOCTL` runs Echo's own
check; run it before publishing a plugin that has a host or client half.

## Publishing

Connect lists this repository as the built-in `codemie` marketplace at `codemie-ai/codemie-connect-plugins` and
fetches its default branch when a person presses Fetch. To publish:

1. The repository owner creates the public GitHub repository `codemie-ai/codemie-connect-plugins` (Apache-2.0, no
   template) and pushes this history to it. Until then Fetch beside `codemie` fails, and nothing else in Connect does.
2. A plugin change bumps the plugin's `version` in `echo-plugin.json`; Connect offers the update when the
   marketplace is fetched again.
3. Run `scripts/check.sh` (and with `ECHOCTL` when you have Echo) before pushing.

Connect clones with `git clone --depth 1` over https only, and refuses a marketplace over 5000 files or 64 MB.

## Checks

```sh
scripts/check.sh                       # syntax, then the manifest tests (node --test tests/*.test.mjs)
ECHOCTL=/path/to/echoctl scripts/check.sh   # also Echo's own `echoctl plugin check`
```

Writing a plugin: [.ai-run/guides/plugins/plugin-development.md](.ai-run/guides/plugins/plugin-development.md).

## License

Apache-2.0, see [LICENSE](LICENSE).
