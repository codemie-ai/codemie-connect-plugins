# AGENTS.md

Primary AI entrypoint for `CodeMie Connect plugins`: an Echo-format marketplace of plugins for CodeMie Connect.

## Guides

| Category | Guide Path | Purpose |
|---|---|---|
| Plugins | `.ai-run/guides/plugins/plugin-development.md` | Layout, the manifest rules both apps keep, the `connect` block, checks, versions and commit subjects |

## Critical Rules

| Rule | Trigger | Action |
|---|---|---|
| Check the guide first | Any change to a plugin or the marketplace | Load `.ai-run/guides/plugins/plugin-development.md` |
| Keep manifests Echo-compatible | Editing `echo-plugin.json` | Echo's fields and limits only, plus the `connect` block |
| Connect features must exist in Connect | Adding to `connect.features` | Only ids CodeMie Connect knows; update `CONNECT_FEATURES` in the test with Connect |
| Run the checks | Before a commit | `scripts/check.sh` exits 0 (`ECHOCTL` set when an Echo build is at hand) |
| No copied code | Any change | Echo and its plugins are AGPL: learn from their docs, never copy their code, tests or fixtures |
| Public repository | Any change | No company-internal names, hosts, accounts or data |
