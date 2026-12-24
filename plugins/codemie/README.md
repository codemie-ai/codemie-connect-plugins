# CodeMie

Your company's CodeMie inside CodeMie Connect: chat with its assistants, find the assistants and skills your projects
share, put a skill into Claude Code or GitHub Copilot, ask about a meeting, and see analytics and your budget.

- **Assistants** in Connect's sidebar (under Plugins): the ones of your projects, the Marketplace and your favorites,
  with search and filters. Open one to read its instructions, tools, data sources and skills, or press **Chat**.
- **Skills**: the same, with every file of a skill readable before you install it. **Install…** asks in Connect's own
  window which coding agent it is for and where it goes: all projects or one. **On this Mac** lists what Connect
  installed, with an update, the folder and Remove for each.
- **Chat**: your chats with search, pins and folders, and a message box that takes files, pasted pictures, up to ten
  skills, data sources and a model. **@** lets another assistant answer one message, **/** adds a skill. Above an answer
  you see what the assistant did, as much of it as you like: Hidden, Summary or Full. A tool that waits for your OK is
  shown in the chat, and **Review…** opens Connect's own window with everything it would send. A message that CodeMie
  doesn't take comes back into the message box. A Mermaid diagram in an answer is shown as a picture (some only after a
  click on **Draw it**), with its code one click away. **Open in CodeMie** in a chat's ⋯ menu shows the same chat in your
  browser.
- **Analytics**, in three tabs with one row of filters (period, project, people): **Insights** for budgets and money,
  **CLI Insights** for how coding agents are used, **AI Attribution** for what they delivered, from a project down to
  one session. You see your own numbers; those who manage a project see its people too, admins and auditors
  everybody. A dash means that CodeMie has no figure, “at least” that a part of it is missing.
- **Today** has a CodeMie widget with your budget and your last chats, the ones that wait for you first.
- **Notices**, each with its switch in Settings → Plugins → CodeMie: an answer is ready or waits for your OK while its
  chat isn't on screen, and a budget is 80% used (once until it starts again).
- **Settings → Plugins → CodeMie** has your account, the assistant a new chat starts with, and how much a chat shows of
  what an assistant did.
- **Ask CodeMie** in a meeting's ⋯ menu starts a new chat with that meeting's notes as a file.
- **⌘K** finds New CodeMie chat, CodeMie assistants, CodeMie skills and CodeMie analytics.

## Signing in

Settings → Plugins → CodeMie, or the Sign in button on any of its pages. Connect asks for your CodeMie address and
opens your browser. Connect keeps the sign-in; the plugin never sees it, and has no network of its own: it asks Connect
for a fixed list of things.

Before anything is shared, deleted or installed, Connect asks you in its own window. It also asks before a tool that can
change something runs, unless you chose “Never ask”. The tools of some assistants and models can't be made to wait: they
run without asking, also ones that change something. The assistant's page, the settings of a chat and the list of models
say which ones those are, as far as CodeMie tells it. In a chat that asks before every tool, Connect sends no message to
such a model, unless the assistant's own is one. A message you send can carry what the plugin can read (a meeting's notes
too) to an assistant somebody else made; the notes leave your computer when you press Send.

Skills it installed stay where they are when you remove the plugin; take them off under **On this Mac** first if you
don't want them.

## Limits

- The pages open on macOS only for now. On Windows the Today widget says so.
- Connect copies 10 000 characters at most at once; the plugin tells you when a longer text was cut.
- CodeMie draws the diagrams, and keeps each picture among your files there, as it does for its own window. A server can
  be set up to have them drawn by a public service on the web, which then gets the diagram's code. The plugin asks for a
  diagram by itself only when it is on screen and the plugin knows everything in it: the common kinds, with plain text
  and colours. Any other waits until you click **Draw it**, as drawing it could load something from the web. That makes
  it less likely that a diagram does so unasked, but it is no guarantee. The server's administrator can rule it out: by
  having diagrams drawn by a service of their own that has no way to the internet.
- Assistants and skills are made and changed in CodeMie, in the browser.

Needs CodeMie Connect 3.2.0 or later.

Part of the [CodeMie Connect plugins](../../README.md) marketplace.
