# Session commands

Use `/later 30m`, `/later 2h` or `/later 1d` in a conversation and press Send. Selecting a suggestion just inserts text. One reminder per session; a new delay replaces it, `/later cancel` clears it. Accepts minutes, hours or days (1 minute to 30 days, up to 100 sessions). Use the normal Send key or button, not Queue or Send other. This web command does not invoke an agent, archive or mute a session.

Reminders are private to the account, saved in Pi preferences as session IDs and deadlines. Pi shows the oldest due reminder when a page is open or when you return, with Open and Dismiss. No OS notification, email, background worker, or automatic message. Simultaneous edits from several devices are last-write-wins. Session titles are resolved with the viewer's current access, not stored with the reminder.

## Optional French prompt templates

Four independent native templates in `prompts/` use the selected agent: `/livraison` (read-only delivery audit), `/resume` (session recap), `/review` (independent review when subagents are available) and `/remember` (propose a preference and wait for confirmation before writing). These are instructions, not new permissions or enforcement mechanisms. Results depend on available tools, access and model behavior. No direct Git or deployment operation is included.

Install this folder in Pi Roam 1.12.0. To enable the templates, copy the four Markdown files to `~/.config/pi/prompts/` on the session machine after checking for name conflicts. Home templates must be enabled. Pi expands them on submission, including optional arguments. Remove those copies separately to uninstall. Existing project templates can take precedence. No replacement of Pi's slash rewrite or changes to `/archive` or `/compact`.

For development run `npm install --ignore-scripts`, `npm run check`, `npm test` and `CHROMIUM_BIN=/path/to/chromium npm run test:browser` with a disposable Pi server.
