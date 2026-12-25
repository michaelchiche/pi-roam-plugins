# Pi Roam plugins

18 plugins for working with agents in Pi Roam. Install only the folders you want. Each plugin has its own manifest, source, tests and usage guide in French. Most controls are in French, even with an English shell.

![Inbox showing three decisions and two informational reports on a test server](docs/screenshots/inbox.png)

## Install one plugin

Use **Pi Roam 1.10.0** and a checkout on the machine that runs Pi. Review the plugin before installing it: plugins can run code on that machine. Start with **Quote**, which needs no additional runtime packages:

```sh
git clone https://github.com/michaelchiche/pi-roam-plugins.git
cd pi-roam-plugins
pi-roam plugin install "$PWD/plugins/quote-selection"
```

Apply the change in Pi Roam's Plugins screen. Select text in a completed reply and choose **Citer**. This prepares a draft; it does not send anything.

For other plugins, replace `quote-selection` with the folder linked below. **Do not install the repository root.** Keep the checkout and required dependencies in place. If you already have the same plugin ID, update your existing source instead of installing a duplicate.

## Catalog

| Conversations | Plugin ID | What it does |
| --- | --- | --- |
| [Ask](plugins/hermes-ask/) | `hermes.ask` | Offer a choice with a recommendation, image previews, multiple selections or a free-text answer. Requires Code Mode for agent tools. |
| [Quote](plugins/quote-selection/) | `hermes.quote` | Quote a reply in the current draft or start a private discussion with selected context. |
| [Annotations](plugins/annotations/) | `hermes.annotations` | Pin comments to images and prepare a draft with an annotated copy. See setup below. |
| [Steering](plugins/force-steering/) | `hermes.steering` | Interrupt a running turn to deliver a queued correction. Interrupting a tool does not undo its effects. |
| [Session titles](plugins/thread-titles/) | `hermes.titles` | Generate short titles while preserving manual edits. The selected model receives conversation excerpts; review preferences before enabling. |

| Navigation | Plugin ID | What it does |
| --- | --- | --- |
| [Home](plugins/home-dashboard/) | `hermes.home` | See replies to read, outstanding requests, activity and available models on the home screen. |
| [Inbox](plugins/inbox/) | `hermes.inbox` | Answer pending requests, find past decisions and separate informational reports. No report producer required. |
| [Finder](plugins/session-search/) | `hermes.finder` | Search message excerpts and filter sessions by project, directory or role. |
| [Model favorites](plugins/model-favorites/) | `hermes.favorites` | Star models and keep them at the top of the picker. Requires a local build and `patch`. |
| [Activity](plugins/session-activity/) | `hermes.activity` | Animate the browser tab icon while the displayed session is working. |
| [Tab title](plugins/tab-title/) | `hermes.tabtitle` | Show the active item and conversation in the browser tab. |

| Reading and rendering | Plugin ID | What it does |
| --- | --- | --- |
| [Readable Markdown](plugins/readable-markdown/) | `hermes.readable-markdown` | Make headings, tables, quotations and separators easier to distinguish. |
| [Visualizations](plugins/visualizations/) | `hermes.visualizations` | Provide the shared rendering slots for completed replies. Install before D2, Flint or Diffs. |
| [D2](plugins/d2/) | `hermes.d2` | Render D2 diagrams locally with zoom and contrast adjustments. |
| [Flint](plugins/flint/) | `hermes.flint` | Render Microsoft Flint charts and inspect their source data in a table. |
| [Diffs](plugins/code-diff/) | `hermes.diffs` | Compare Git patches or before/after code blocks in unified and side-by-side views. |

![Side-by-side code comparisons rendered in a test conversation](docs/screenshots/diffs.png)

| Tools | Plugin ID | What it does |
| --- | --- | --- |
| [Automations](plugins/automations/) | `hermes.automations` | Schedule routines and run sequential workflows in project folders. Parallel workflows need a separate [compatible Mastra service](plugins/automations/docs/mastra.md), not included here. |
| [Figma MCP](plugins/figma/) | `hermes.figma` | Connect an instance-wide Figma account via the official MCP endpoint. Registration is subject to Figma's OAuth policy. |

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
- If the exact SDK is missing from your registry, see the Linux x64 local-release instructions for [the rendering suite](plugins/visualizations/README.md) and [Automations](plugins/automations/README.md). The picker patch is version-specific.

## Development

From the plugin folder, prepare dependencies as above, then run `npm run check` (TypeScript, Biome and Pi Roam validation) and `npm test`. Where provided, run `npm run test:page` for simulated UI tests. To include Chromium scenarios, set `CHROMIUM_BIN` to the browser executable and run `PI_ROAM_BROWSER_TESTS=1 npm test`. Integration tests may need sibling folders prepared; see each plugin's README.

Screenshots use disposable test servers and synthetic conversations. Do not commit credentials, private session data, local configuration or generated SDK files.

## License

The original code and documentation in this repository are released under the [MIT License](LICENSE). Third-party dependencies and assets retain their respective licenses.
