# Archive

A quiet prompt below the composer, in English or French. **Archive** calls Pi Roam’s normal archive action for this session. It disappears from the sidebar and stops work for everyone in it; restore it from Archive. There is no delete action. **Keep open** dismisses suggestions for this session and account in this browser (local storage, only a flag keyed by IDs). Ignoring the prompt does nothing.

## Archive directly with `/archive`

In the main conversation, type `/archive` by itself and press the normal Send key (Enter by default on desktop) or tap Send. Selecting the `/` suggestion only inserts the command. **Sending is the confirmation**: it archives this session for all participants, not the project. It works independently of suggestions, even after Keep open. Use the sidebar’s Archive section to restore it.

Use the regular Send button or key, not Queue, Send other, or the long-press menu. In Pi Roam 1.12 the slash list inserts text; the plugin handles the normal send gesture on this composer's panel only. It checks your permissions and refuses to interrupt active or queued work. If the hint asks you to wait or switch out of chat mode, retry once ready. It never schedules a later archive. Other text, multiline messages, quotes, mentions and attachments remain ordinary messages. The command is local to the web UI, not an instruction sent to the model.

## When the suggestion appears

After finishing and checking a task, the main agent can call `report_work_complete` as its last tool before replying. The page checks the actual call and successful result for this turn, not a phrase like “done” or a tool name in a message. For example, if you asked for both a merge and a deployment, the agent should wait until it has checked **both**. The report is the agent’s assessment, not an independent check of your repository or deployment.

The suggestion only appears after a completed reply to you in the main conversation. The session must be idle, the reply less than 12 hours old, the composer empty, and there must be no visible queued work or open Inbox request for that session. You need permission to archive. New work withdraws the suggestion; a later reply cannot reuse an old report. The page checks the signed-in person’s Inbox only for a qualifying turn and stays silent if the first page is incomplete.

Without a report, the original rules still recognize an explicit sign-off after a result (“C’est bon, merci !”, “It works now, thanks!”) with a short reply, or a direct merge instruction followed by successful tool use and a reply reporting a verified merge. “OK”, “merci”, a question, an open PR or elapsed time alone is not enough. A handoff such as “Tu n’as rien à faire de ton côté” no longer blocks a sign-off. It does not trigger a suggestion on its own or cancel a pending review or remaining tests elsewhere in the reply. A refreshed system prompt between your sign-off and the answer is ignored. These text checks can miss unusual phrasing.

## What the tool does

`report_work_complete` takes no arguments. Only the main agent can call it directly, not a subagent or a Code Mode script. It has no archive capability. Its call and result are recorded in the normal transcript like other tools and can add a model round. There is no separate model, external service, background polling or stored task summary. A missing, failed, parallel or superseded report does not count. The page needs the relevant entries in its current transcript window and can reject a report contradicted by the final reply. Do not separately instruct the agent to ask for archival.

## Install and test

With Pi Roam 1.12.0, install this folder with `pi-roam plugin install "$PWD"` and apply it in Plugins. No runtime packages to install. For development, run `npm install --ignore-scripts`, `npm run check`, `npm test` and `CHROMIUM_BIN=/path/to/chromium npm run test:browser`. The worker test checks that the model can report directly but a Code Mode script cannot. The browser test exercises completion, Inbox blocking, dismissal and explicit archival on desktop and phone. Both use disposable Pi servers, scripted models and synthetic sessions.
