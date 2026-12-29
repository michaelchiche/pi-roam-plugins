import assert from "node:assert/strict";
import { it } from "node:test";
import { ModelProvider, type ProviderRows } from "@earendil-works/pi-roam/v1/providers";
import { FIRST_DEFAULTS, type ModelChoiceOrNull, SessionDefaultsKind } from "@earendil-works/pi-roam/v1/sessions";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import type { NearestDefaults } from "@earendil-works/pi-roam/v1/web/sessions";
import { discussionInput } from "../discussion-input.ts";

function provider(name: string, ...models: string[]): ProviderRows {
	return {
		provider: ids.thing(name, ModelProvider),
		name,
		providerName: "Faux",
		models: models.map((name) => ({
			model: ids.model(name),
			name,
			reasoning: true,
			thinkingLevels: ["low", "medium", "high"],
			contextWindow: 128000,
			cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
		})),
	};
}

function defaults(model: ModelChoiceOrNull): NearestDefaults {
	return {
		kind: "ready",
		defaults: { ...FIRST_DEFAULTS, shared: true, model },
		thing: ids.thing("defaults", SessionDefaultsKind),
		home: ids.workspace("parent"),
	};
}

const root = provider("global", "a", "b");
const parent = provider("parent", "c");
const offered = { kind: "ready", rows: [root, parent, provider("empty")] } as const;
const current = { provider: root.provider, model: ids.model("b"), thinking: "high" } as const;
const preset = { provider: root.provider, model: ids.model("a"), thinking: "low" } as const;
const local = { ...current, provider: ids.thing("source-only", ModelProvider) };
const draft = { shared: false, nameFromFirstMessage: true };

it("keeps the offered conversation choice, not the parent's sharing or thinking settings", () => {
	assert.deepEqual(discussionInput(current, defaults(preset), offered), { ...draft, model: current });
});

it("falls back to the offered preset for a session-only provider or a removed model", () => {
	for (const choice of [local, { ...current, model: ids.model("gone") }, null]) {
		assert.deepEqual(discussionInput(choice, defaults(preset), offered), { ...draft, model: preset });
	}
});

it("uses Pi's nearest non-empty provider if the preset is stale or absent", () => {
	for (const model of [local, { ...preset, model: ids.model("gone") }, null]) {
		assert.deepEqual(discussionInput(local, defaults(model), offered), {
			...draft,
			model: { provider: parent.provider, model: ids.model("c"), thinking: "medium" },
		});
	}
});

it("opens a draft without inheriting a stale model when nothing is offered", () => {
	assert.deepEqual(discussionInput(current, defaults(preset), { kind: "ready", rows: [] }), { ...draft, model: null });
});

it("waits for the destination and never forces the source model without a readable list", () => {
	assert.equal(discussionInput(current, defaults(preset), { kind: "loading" }), undefined);
	assert.equal(discussionInput(local, { kind: "loading" }, offered), undefined);
	assert.deepEqual(discussionInput(current, defaults(preset), { kind: "unavailable", why: "denied" }), draft);
	assert.deepEqual(discussionInput(current, defaults(preset), { kind: "failed", error: "offline" }), draft);
});
