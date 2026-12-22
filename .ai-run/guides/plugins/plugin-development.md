# Plugin development

**Project**: CodeMie Connect plugins · **Stack**: plugin packages (JSON manifests, optional JavaScript ES modules) ·
**Scope**: how a plugin here is laid out, which manifest rules it keeps, how a Connect feature is turned on, and how
a change is checked, versioned and committed.

## Layout

```
marketplace.json             {name: "codemie", featured, plugins: [{id, source: "./plugins/<id>", categories}]}
plugins/<id>/
  plugin.json                the manifest
  icon.svg  README.md
  agent/CLAUDE.md            what the plugin is, for Claude
  main.js                    optional: code Connect runs, answering through ctx
  client.js                  optional: the plugin's pages in Connect's sidebar
  ui/*.js                    optional: modules client.js imports by a relative path (`./ui/kit.js`)
tests/manifest.test.mjs      the rules below, run by node --test
tests/<id>.test.mjs          a plugin's code, against tests/helpers (a fake ctx, fake services)
scripts/check.sh             node --check, then the tests
```

## Rules

- R1. Keep every manifest within Connect's limits: `id` a–z 0–9 `-` (1–40, no leading `-`), `name` ≤ 60,
  `version` `X.Y.Z`, `summary` ≤ 240, `icon` an `.svg` in the plugin folder ≤ 16 KB, `uses` keys only from the
  permission sheet's list. `tests/manifest.test.mjs` checks each.
- R2. The folder name, the manifest's `id` and the marketplace entry's `id` are one name; the entry's `source` is
  `./plugins/<id>`.
- R3. Turn a part of Connect on only with `"connect": {"min": "X.Y.Z", "features": [...]}`, each feature one
  CodeMie Connect knows (`plugins::features::FEATURES` in Connect; the test copies the list as `CONNECT_FEATURES`,
  so add a feature there when Connect adds it). Set `min` to the first Connect release that has the feature.
- R4. A plugin that only turns a Connect feature on has no `main` or `client`. A plugin that fills a role names it in
  `provides` and the capability it needs in `requires` (`tasks` needs `tasks_provider`), each one Connect knows
  (`REQUIRES` and the roles in `tests/manifest.test.mjs` copy Connect's lists).
- R5. Write the plugin's README as the others: one paragraph of what the user gets, bullets of what it adds and
  where, what it needs (the Connect version), and "Part of the CodeMie Connect plugins marketplace."
- R6. Write your own code and words; never copy another project's code, tests or fixtures here.
- R7. A plugin with more than one page keeps `client.js` to what it adds to Connect and puts the rest in `ui/`, one
  module per concern, each under about 500 lines. No build step and no package: the frame loads the files as they are.
  `main.js` stays one file, since Connect's host half imports nothing.
- R8. A plugin reaches CodeMie only through `ctx.codemie.call(op, args)`, with `uses.codemie` naming the parts it calls
  (`chat`, `files`, `skills`, `analytics`) and nothing more. `tests/helpers/codemie-contract.mjs` holds every op and its
  arguments, and `fakeCodemie(t)` answers them with invented data and fails the test on a call Connect would refuse:
  when Connect gains an op, add it there with the page that calls it.
- R9. Text from a service is somebody else's: put it through an escape in every element and attribute, and test a
  hostile value in each field a page draws.

## Versions and commits

- Bump `version` for every change a user would get (patch for fixes, minor for something new); raise `connect.min`
  when it needs a newer Connect.
- Commit subject: `<Name> <version>: <what changed, in the user's words>`, for example
  `Meeting Recorder 1.0.0: turns on meeting recording in Connect`.
- Run `scripts/check.sh` before committing.
