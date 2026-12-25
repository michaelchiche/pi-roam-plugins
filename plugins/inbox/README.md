# Inbox

When [Follow-up](../followup/) is installed, your next actions appear here under Pending when no filter is applied. They never affect the decision badge.

Open **Inbox** below **Search** in the Coding sidebar to answer requests and review reports without leaving your list. The badge counts only decisions that need your attention. Three pending questions and two reports show up as **Inbox 3**.

Inbox follows Pi Roam’s language preference, with French and English built in and English as the fallback. Dates and times use your locale. Questions, answers and report content stay in their original language. Pi and the plugins that supply response forms control their own translations.

## Review your inbox

- **Pending → Decisions** groups questions, approvals and requests for access. On a wide screen (at least 44 rem available), the first decision opens automatically. New arrivals don’t interrupt your selection. After you reply, Inbox advances to the next remaining decision or the nearest one still open, never to a report.
- **Pending → To read** contains alerts and reports. Previewing a summary doesn’t mark it as read. Use the report’s own form to acknowledge it. Only `satochiche.reports.report` and `satochiche.reports.alert` count as informational. Other request types stay under **Decisions**. No report provider is required. See `test/reports/` for an example and `model.ts` for the classification rules.
- **History** shows closed requests, 30 at a time. Select **Show older requests** to load another page.

Use the magnifying glass to search loaded messages by source, description, reason or report summary. Search ignores case and accents. The folder icon filters by source. Filters change the group counts, not the sidebar badge. The badge disappears when no decisions remain.

On a narrow screen, Inbox starts on the list. Open a row to see its details, then use **Back to list** or the browser’s Back button to return. The arrows in the detail view stay within the current group.

Pi’s own Inbox icon at the bottom of the sidebar, its built-in command and `~inbox` links remain available. The native count includes reports.

## Keyboard shortcuts

Select the keyboard icon next to Search to see your current bindings. **Customize shortcuts** opens Pi’s editor under *Settings → Your preferences → Keyboard shortcuts*. Search for `Inbox` to find all ten commands. Changes take effect immediately. If your browser or operating system reserves a combination, change it in the editor.

| Mac | Windows / Linux | Action |
| --- | --- | --- |
| `⌥ ⌘ B` | `Ctrl Alt B` | Toggle the Coding sidebar on desktop. |
| `⌥ ⌘ I` | `Ctrl Alt I` | Open Inbox even when the sidebar is collapsed. |
| `J` / `K` | `J` / `K` | Move focus in the list without opening a row. In a message, move within its group without wrapping. |
| `Enter` | `Enter` | Open the focused row or activate the focused form control. |
| `Esc` | `Esc` | Clear and close visible filters first, otherwise return to the list. |
| `/` | `/` | Open search and focus the field. |
| `1`, `2`, `3` | `1`, `2`, `3` | Focus or select one of the first three choices without sending a reply. |

For `satochiche.ask` cards, a number focuses a single-choice button (press **Enter** to send) or toggles a checkbox (select **Confirm** to submit). For Pi questions, it selects a radio button. Use the form to submit. Number shortcuts do nothing on access requests, approvals, reports or unknown forms.

Typing in a field, including a note or search, won’t trigger Inbox shortcuts. A nonempty draft blocks both sidebar shortcuts. If the empty composer intercepts them, focus the sidebar first. On French AZERTY keyboards, shifted digits and **Shift** + the physical `Period` key for `/` also work. Narrow screens retain Coding’s native drawer.

## Data, permissions and limits

The fixed global `satochiche.inbox.inbox` thing is only a navigation target. It stores no messages, history, permissions or read status. Inbox adds no HTTP routes or agent tools. It reads `RequestInbox` for the signed-in person. Pi’s `useRequest` and `RequestSheet` handle access checks and display the original forms. **Open session** requires a conversation returned by a fresh authorized read. It links to the exact published entry when available, otherwise to the accessible session. No link is inferred from a name or project.

On each revision, the sidebar reads pending requests in pages of 50 to count decisions without retaining message content. The open view reads its own list. Larger inboxes take more work, but there’s no polling or persistent cache. Inbox hides the list while offline and reloads it when the connection returns. Selection, scroll position and filters are local to the view, not synced between devices.

The shortcut uses `CodingRailSections`. Coding also creates a row for each thing with a view. `CodingRailRows` identifies only the fixed Inbox duplicate, which CSS hides when the shortcut is present. No host component is replaced. After a Pi update, check `data-coding-rail` and `data-coding-item` again.

Shortcuts use Pi’s commands, focus scopes and preferences. Toggling the sidebar calls `pi.coding.show-sidebar` or `pi.coding.hide-sidebar` without maintaining separate state. After SDK or `satochiche.ask` updates, check those command IDs, the empty composer markers and the control selectors in `shortcuts.tsx`. If the expected choices and rendered controls don’t match, number shortcuts do nothing.

## Local verification

Use Node.js ≥ 26.15.1 and Pi Roam SDK 1.10.0. With the catalog’s development dependencies available, run these commands from this directory:

```sh
npm run check
npm test
CHROMIUM_BIN=/path/to/chrome npm run test:browser
```

`check` runs TypeScript, Biome and the plugin validator. Tests use disposable servers, a scripted model, synthetic requests, a local copy of `plugins/satochiche-ask` and a test report provider. The four browser scenarios run only when requested. They include English and French interfaces, a Mac keyboard simulation and remapping on a temporary account. English screenshots go to `PI_ROAM_SHOTS` or `/tmp/pi-roam-shots/` by default. These commands don’t install or reload anything on your running Pi.
