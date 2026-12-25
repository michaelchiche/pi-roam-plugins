# Follow-up

In a Coding session open **+ → Follow-up** (**À reprendre** in French). Choose **Note the next action**, write up to 240 characters and save. Select the note to edit it. The list includes actions from Global and your other projects. Only the main session is linked, not a specific message or subagent.

- **Resume** reopens the session without completing the action. Session titles come from Pi, not a saved transcript. An inaccessible or moved session has no link; you can still clear the note.
- **Tomorrow** hides an action from the active count until the next local midnight. Expand **Postponed** to bring it back early. There is no background notification.
- **Done** removes it. Undo the last completion before closing this view or making another change.

Install the folder with `pi-roam plugin install "$PWD/plugins/followup"` from the catalog root, then apply. Updated [Home](../home-dashboard/) and [Inbox](../inbox/) display the same list automatically when installed. Neither is required. The Inbox section appears in the unfiltered Pending list, not in history or the badge.

## Privacy and integration

Actions use this browser's unencrypted site storage, separated by Pi account. Each record contains your text, session and parent IDs, modification time and optional wake time. Do not enter secrets. No transcript access, model calls, remote sync or server-side storage of actions. Clearing site data removes them. Other tabs update via storage events. Storage failures and stale edits are reported; simultaneous writes are not transactional.

Optional Pi web tokens: `satochiche.followup.list` takes `surface: "home" | "inbox"`; `satochiche.followup.project` takes `project`, optional `session`, optional `importNotes` and a render function receiving `{editor, list, count}`. See `web.tsx` for the contract. Import only the current person's own local records and retire only acknowledged entries. The project list matches the immediate parent of the session.

## Development

Node 26.15.1+ and Pi Roam SDK 1.10.0. Install development dependencies as described in the catalog. Run `npm run check`, `npm test` and `CHROMIUM_BIN=/path/to/chrome npm run test:browser`. The optional browser integration test needs the Home and Inbox folders in this checkout. It uses a temporary Pi with synthetic data.
