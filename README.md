# Pi Roam plugins

23 individually installable plugins for Pi Roam. Answer agent questions, search past conversations and review changes without leaving the session.

Plugin controls follow Pi Roam’s language, with English as the fallback and French translations included. Switching languages does not translate your messages, code or saved prompts. Each plugin includes an English guide and its own tests. [Browse the screenshots](docs/screenshots/) or [jump to the catalog](#catalog).

![Inbox showing three decisions and two informational reports on a test server](docs/screenshots/inbox.png)

## Install one plugin

Use **Pi Roam 1.12.0** and a checkout on the machine that runs Pi. Review the plugin before installing it: plugins can run code on that machine. Start with **Quote**, which needs no additional runtime packages:

```sh
git clone https://github.com/michaelchiche/pi-roam-plugins.git
cd pi-roam-plugins
pi-roam plugin install "$PWD/plugins/quote-selection"
```

Apply the change in Pi Roam's Plugins screen. Select text in a completed reply and choose **Quote**. This prepares a draft; it does not send anything.

For other plugins, replace `quote-selection` with the folder linked below. **Do not install the repository root.** Keep the checkout and required dependencies in place. If you already have the same plugin ID, update your existing source instead of installing a duplicate.

### Upgrading from an earlier checkout

Plugin IDs now start with `satochiche.`. Pi Roam treats the renamed plugins as new installations. **Settings, credentials, saved routines and pending requests are not migrated automatically.** Keep a backup of your old checkout and Pi data. Finish pending decisions and runs, and pause existing schedules before switching.

1. Prepare the new checkout separately. Rebuild local dependencies and assets, including those for the rendering suite. Use `plugins/satochiche-ask` for Ask.
2. Disable the previous plugins before enabling their replacements. For the rendering suite, switch the shared renderer and its consumers together. Do not mix namespaces.
3. Reconnect services, review preferences and check schedules before enabling them again. Update any custom prompts and integrations that call tools by name, e.g. `satochiche__ask__tools__ask` and `satochiche__ask__tools__read`.

To return to the original checkout, stop any new schedules, disable the replacements and re-enable the old plugins.

## Catalog

| Conversations | Plugin ID | What it does |
| --- | --- | --- |
| [Ask](plugins/satochiche-ask/) | `satochiche.ask` | Offer a choice with a recommendation, image previews, multiple selections or a free-text answer. Requires Code Mode for agent tools. |
| [Archive](plugins/archive/) | `satochiche.archive` | Send `/archive` by itself to archive an idle session, or accept a suggestion with a click. |
| [Session commands](plugins/commands/) | `satochiche.commands` | Set a personal `/later` reminder. Includes four optional French prompt templates. |
| [Quote](plugins/quote-selection/) | `satochiche.quote` | Quote a selection or continue a completed reply in a private draft with optional context. |
| [Annotations](plugins/annotations/) | `satochiche.annotations` | Pin comments to images and prepare a draft with an annotated copy. See setup below. |
| [Steering](plugins/force-steering/) | `satochiche.steering` | Interrupt a running turn to deliver a queued correction. Interrupting a tool does not undo its effects. |
| [Session titles](plugins/thread-titles/) | `satochiche.titles` | Generate short titles while preserving manual edits. The selected model receives conversation excerpts; review preferences before enabling. |

| Navigation | Plugin ID | What it does |
| --- | --- | --- |
| [Conversation minimap](plugins/conversation-minimap/) | `satochiche.conversation-minimap` | Preview your messages and jump to them. Stores short previews in the browser. |
| [Follow-up](plugins/followup/) | `satochiche.followup` | Save a next action per session. Resume, defer or complete it in Coding, Home or Inbox. |
| [Home](plugins/home-dashboard/) | `satochiche.home` | See replies to read, outstanding requests, activity and available models on the home screen. |
| [Inbox](plugins/inbox/) | `satochiche.inbox` | Answer pending requests, find past decisions and separate informational reports. No report producer required. |
| [Finder](plugins/session-search/) | `satochiche.finder` | Search message excerpts and filter sessions by project, directory or role. |
| [Astra](plugins/astra/) | `satochiche.astra` | Choose 272 k or 872 k context per GPT-6.3 Astra chat, Fast, response detail and optional Pi work modes. |
| [Model favorites](plugins/model-favorites/) | `satochiche.favorites` | Star models and keep them at the top of the picker. Requires a local build and `patch`. |
| [Activity](plugins/session-activity/) | `satochiche.activity` | Animate the browser tab icon while the displayed session is working. |
| [Tab title](plugins/tab-title/) | `satochiche.tabtitle` | Show the active item and conversation in the browser tab. |

| Reading and rendering | Plugin ID | What it does |
| --- | --- | --- |
| [Readable Markdown](plugins/readable-markdown/) | `satochiche.readable-markdown` | Render Markdown in sent messages and style headings, tables and quotations in replies. |
| [Visualizations](plugins/visualizations/) | `satochiche.visualizations` | Provide the shared rendering slots for completed replies. Install before D2, Flint or Diffs. |
| [D2](plugins/d2/) | `satochiche.d2` | Render D2 diagrams locally with zoom and contrast adjustments. |
| [Flint](plugins/flint/) | `satochiche.flint` | Render Microsoft Flint charts and inspect their source data in a table. |
| [Diffs](plugins/code-diff/) | `satochiche.diffs` | Compare Git patches or before/after code blocks in unified and side-by-side views. |

![Side-by-side code comparisons rendered in a test conversation](docs/screenshots/diffs.png)

| Tools | Plugin ID | What it does |
| --- | --- | --- |
| [Automations](plugins/automations/) | `satochiche.automations` | Schedule routines and run sequential workflows in project folders. Parallel workflows need a separate [compatible Mastra service](plugins/automations/docs/mastra.md), not included here. |
| [Figma MCP](plugins/figma/) | `satochiche.figma` | Connect an instance-wide Figma account via the official MCP endpoint. Registration is subject to Figma's OAuth policy. |

## Dependencies and generated assets

Use Node.js **26.15.1 or later**, npm and a registry providing the pinned Pi Roam SDK. Keep the sibling folders together. For example, to prepare and install the shared renderer and D2, run from the checkout root:

```sh
for p in visualizations d2; do
  (cd "plugins/$p" && npm install --install-links --ignore-scripts && npm run --if-present assets) || exit 1
  pi-roam plugin install "$PWD/plugins/$p" || exit 1
done
```

- **Flint** and **Diffs**: prepare `flint` or `code-diff` the same way after installing `visualizations`. **Annotations** needs the local `visualizations` package at build time but can annotate native images without enabling the renderer.
- **Automations** and **Model favorites**: run the same loop with just `automations` or `model-favorites`. Their `assets` scripts prepare local files, as does D2's. Generated assets and `node_modules` are not tracked. Rebuild after upgrades.

If the exact SDK is unavailable on your registry, Linux x64 users can prepare **Visualizations, D2, Flint, Annotations and Automations** from a matching installed Pi Roam release. In a clean checkout without `node_modules`, run the relevant commands **instead of** the npm install step above. The scripts copy dependencies into the checkout. They do not enable plugins.

```sh
release=/absolute/path/to/installed/release  # contains node_modules and node/bin
for p in visualizations d2 flint annotations; do
  plugins/visualizations/scripts/dev-local.sh "$release" "$p" || exit 1
done
plugins/automations/scripts/dev-local.sh "$release" && (cd plugins/automations && npm run assets)
```

## Development

From the plugin folder, prepare dependencies as above, then run `npm run check` (TypeScript, Biome and Pi Roam validation) and `npm test`. Where provided, run `npm run test:page` for simulated UI tests. To include Chromium scenarios, set `CHROMIUM_BIN` to the browser executable and run `PI_ROAM_BROWSER_TESTS=1 npm test`. Integration tests may need sibling folders prepared; see each plugin's README.

Set `PI_ROAM_SHOTS` to an empty temporary directory before running browser tests to capture screenshots. Screenshots use disposable test servers and synthetic conversations. Do not commit credentials, private session data, local configuration or generated SDK files.

## License

The original code and documentation in this repository are released under the [MIT License](LICENSE). Third-party dependencies and assets retain their respective licenses.
