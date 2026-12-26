# Archive suggestions

A quiet prompt below the composer, in English or French. **Archive** calls Pi Roam’s normal archive action for this session. It disappears from the sidebar and stops work for everyone in it; restore it from Archive. There is no delete action. **Keep open** dismisses suggestions for this session and account in this browser (local storage, only a flag keyed by IDs). Ignoring the prompt does nothing.

## When it appears

In the main conversation, after your explicit sign-off on a previous answer (for example “C’est bon, merci !” or “It works now, thanks!”) and a short final reply, or after a direct merge instruction, successful tool use and an answer reporting a verified merge. A reply, elapsed time, “OK”, “merci”, a question or an open PR alone never qualifies. The check is conservative, not semantic proof: it may miss unusual phrasing and cannot inspect external systems. Check the actual result before clicking.

The suggestion requires an idle session, a recent final answer (under 12 hours), no visible queued work or pending Inbox request for the session, and the appropriate permissions. Starting another turn withdraws it. No language model, network service outside Pi, background polling, change to your prompts or transcript storage. It uses the current transcript window and checks the signed-in person’s open requests only for a qualifying turn. If that first page is incomplete it stays silent. Disable other agent instructions that separately request archival to avoid duplicates.

## Install and test

With Pi Roam 1.10.0, install this folder with `pi-roam plugin install "$PWD"` and apply it in Plugins. No runtime packages to install. For development, run `npm install --ignore-scripts`, `npm run check`, `npm test` and `CHROMIUM_BIN=/path/to/chromium npm run test:browser`. The browser test uses a disposable Pi server, a scripted model and two synthetic sessions.
