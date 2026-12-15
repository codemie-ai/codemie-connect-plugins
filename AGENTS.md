# AGENTS.md

Primary AI entrypoint for `CodeMie Connect plugins`: a marketplace of plugins for CodeMie Connect.

## Guides

| Category | Guide Path | Purpose |
|---|---|---|
| Plugins | `.ai-run/guides/plugins/plugin-development.md` | Layout, the manifest rules, the `connect` block, checks, versions and commit subjects |

## Critical Rules

| Rule | Trigger | Action |
|---|---|---|
| Check the guide first | Any change to a plugin or the marketplace | Load `.ai-run/guides/plugins/plugin-development.md` |
| Keep manifests within the rules | Editing a `plugin.json` | The fields and limits in the guide, plus the `connect` block |
| Connect features must exist in Connect | Adding to `connect.features` | Only ids CodeMie Connect knows; update `CONNECT_FEATURES` in the test with Connect |
| Run the checks | Before a commit | `scripts/check.sh` exits 0 |
| No copied code | Any change | Write your own code and words; never copy another project's code, tests or fixtures |
| Public repository | Any change | No company-internal names, hosts, accounts or data |
