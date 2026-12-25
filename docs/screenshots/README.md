# Pi Roam plugin screenshots

[Back to the catalog](../../README.md) · English interface on Pi Roam 1.10.0. All examples use synthetic data on a temporary test server.

## Decisions and conversations

[Inbox](../../plugins/inbox/) separates questions that need an answer from reports you can read later. The selected question uses [Ask](../../plugins/satochiche-ask/).

![Three decisions and two reports, with a recommended staging environment](inbox.png)

| Choose a cover on mobile | Start a new discussion with [Quote](../../plugins/quote-selection/) |
| --- | --- |
| ![Two illustrated cover options, a recommendation and a free-text reply](ask-mobile.png) | ![A quoted passage with optional conversation context in a private draft](quote.png) |

**Compare images** opens the two previews side by side before you decide.

![Sunrise and Moonlight book covers with shared zoom controls](compare.png)

## Sessions and search

[Home](../../plugins/home-dashboard/) groups sessions that need attention and shows recent work and available models.

![Dashboard showing a failed session, a new reply, recent sessions and two model providers](home.png)

[Session search](../../plugins/session-search/) adds message excerpts and a command for filtering by project or working directory.

![Search results for a partial word, including a direct link to a message](search.png)

[Session titles](../../plugins/thread-titles/) can update titles automatically as the conversation changes, or only when requested.

![Automatic renaming, model, reasoning effort and maximum title length](titles.png)

## Code review and workflows

[Diffs](../../plugins/code-diff/) displays Git patches and before-and-after code blocks in the conversation.

![Side-by-side TypeScript and JSON changes](diffs.png)

[Automations](../../plugins/automations/) lets you review the steps of a workflow before running it. This example uses the optional Mastra canvas.

![Two parallel code review steps followed by a summary](automations.png)

## Diagrams, charts and annotations

[Visualizations](../../plugins/visualizations/) renders [D2](../../plugins/d2/) and [Flint](../../plugins/flint/) blocks in completed replies. [Annotations](../../plugins/annotations/) lets you pin a comment to an image and prepare a reply or start a separate conversation.

| Example reply with synthetic data | Adding a comment on mobile |
| --- | --- |
| ![A release pipeline and a bar chart of example stage durations](rendering.png) | ![A pin on the chart with a comment and a choice of destination](annotation.png) |

## Preferences

[Model favorites](../../plugins/model-favorites/) keeps starred models at the top without changing the current selection.

![A starred model from the Work provider above the regular model groups](favorites.png)

[Steering](../../plugins/force-steering/) lets you choose when a queued correction interrupts a running turn.

![Manual, delayed and immediate steering options](steering.png)

[Figma MCP](../../plugins/figma/) explains account sharing before you connect.

![Waiting for authorization with an optional callback URL field](figma.png)
