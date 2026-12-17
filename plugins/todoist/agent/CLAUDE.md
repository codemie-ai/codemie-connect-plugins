# Todoist

Makes the user's Todoist the task provider for CodeMie Connect. Connect asks it to list the open tasks and to
create, update, complete or remove one; the plugin does each through Todoist's API with the token from its settings.
There is nothing for Claude to run here: Connect calls the plugin itself.

The user sets it up in Settings → Plugins → Todoist (token, Project, Show, Label) and picks it in Settings → Tasks.
