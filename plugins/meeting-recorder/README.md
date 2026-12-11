# Meeting Recorder

Records the Teams calls you choose in CodeMie Connect and turns them into transcripts, notes and tasks on the
Meetings page. Your microphone and Teams' audio are recorded on this computer, transcribed on this computer, and only
the text is kept.

- Turns on **Meeting recording** in CodeMie Connect: the record button in the top bar and the tray, Join & record
  for upcoming Teams meetings, and Settings → Meetings → Recording.
- Installing it asks you once to agree to its "Turns on" line; turning the plugin off stops new recordings (one in
  progress finishes).

Needs CodeMie Connect 3.1.0 or later. It has no `main.js` or `client.js`: Connect does the recording itself, and
the plugin only turns it on. In Echo it installs and does nothing, since Echo records calls on its own.

Part of the [CodeMie Connect plugins](../../README.md) marketplace.
