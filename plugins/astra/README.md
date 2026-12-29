# Astra

In an existing conversation with **GPT-6.3 Astra** selected through OpenAI or OpenAI Codex, open **Astra** beside the model picker. Choose **Standard** or **Fast**, then **Normal**, **Ultra · Pi** or **Persistent · Pi**. The note shows the effort Pi would request, including when Ultra replaces the level beside the model name. Expand **Response format** to edit the detail and reasoning summary. Collapse it to see both draft values together.

Only **Apply** saves these choices. Until then the composer button shows the saved settings. The first request after saving uses the profile, even during an ongoing turn. **Reset** then **Apply** restores the provider defaults. Close without applying to discard the draft.

## What changes

- **Speed.** Standard leaves the existing request alone. Fast asks for `service_tier: "priority"`, independently of reasoning effort. This is a request, not proof of delivery. [Codex usage](https://developers.openai.com/codex/pricing/#speed-multipliers) is typically doubled. [API pricing, availability and downgrades](https://developers.openai.com/api/docs/guides/fast-mode/) depend on the account. Pi’s cost estimate may not reflect the amount billed. There is no Ultrafast for this model.
- **Normal.** Keep using the normal picker for Low through Max. The two optional Pi modes below are alternatives, not extra OpenAI effort values. Both can increase usage and both can be combined with Fast.
- **Ultra · Pi.** Requests Max for this conversation, including in-stream effort updates, and instructs the model to delegate independent tasks proactively through the installed Pi subagent tools. It does not enable tools, guarantee delegation, change the picker’s saved effort, or launch OpenAI-hosted subagents. If tools are unavailable, the agent works alone.
- **Persistent · Pi.** Keeps your effort, requests staged work and permits up to two automatic continuations per run. A final line `[Pi · Persistent]` from the model asks to continue. Durable adds a clearly marked automatic input, not a human approval. A normal answer ends the run. The extension respects queued user input and cannot resume a stopped run. Use **Stop** to interrupt and reset the mode for future turns. Continuations are disabled with a finite tool-round limit, incomplete run history or more than 128 entries in the run. This bounds extra passes, not tokens or the duration of a tool call. It does not schedule future work or use the [24-hour API beta](https://developers.openai.com/api/docs/guides/persistent-reasoning/): Pi 1.12 does not replay the required timing items.
- **Response detail** sets `text.verbosity`. **Reasoning summary** sets `reasoning.summary` (Off omits the field); this is a provider summary, not private reasoning. Availability depends on the provider. If a request is rejected, return the relevant field to its default and retry. The plugin never silently retries with a different tier.

## Scope and limits

The composer reads the provider’s actual context window. The [Codex catalog](https://github.com/openai/codex/blob/main/codex-rs/models-manager/models.json) lists 272,000 tokens by default and up to 872,000 in Codex. That maximum is not an entitlement. Pi decides when to compact **before** the request hook. A provider administrator can review **Settings → OpenAI → Models → GPT-6.3 Astra → Context window** if supported for the account. This is a provider-wide change, not a per-conversation control. Astra never edits the provider or disables compaction.

Only people with Configure permission can save. The profile is shared within the conversation and stored in its Durable document, bound to the selected provider ID. Switching away suspends it; returning restores it unless another profile replaced it. A new conversation or fork starts with defaults. It does not automatically apply to child agents, summaries for compaction, cache refreshes or other models. No API keys, endpoints, prompts or replies are copied into settings. The plugin does not change sign-in, permissions, model availability or the list of tools.

## Install and test

With Pi Roam 1.12.0, run `pi-roam plugin install "$PWD"` from this folder, then apply in Plugins. No runtime packages or model sign-in are added. Disable and apply to remove the controls and request hooks; this does not erase stored settings.

For development use Node 26.15.1, `npm install --ignore-scripts --no-package-lock`, `npm run check`, `npm test` and `CHROMIUM_BIN=/path/to/chromium npm run test:browser`. Tests exercise Durable and the Responses encoder with simulated transport. The desktop and phone test substitutes the shipped test provider’s identifiers in a temporary plugin copy, without an OpenAI request. It exercises mouse, keyboard and emulated touch, including native dropdown opening, draft cancellation, saving and reset.
