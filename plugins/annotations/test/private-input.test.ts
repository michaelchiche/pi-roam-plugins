import assert from "node:assert/strict";
import { it } from "node:test";
import { ModelProvider, type ProviderRows } from "@earendil-works/pi-roam/v1/providers";
import { FIRST_DEFAULTS, SessionDefaultsKind } from "@earendil-works/pi-roam/v1/sessions";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { privateInput } from "../private-input.ts";

function provider(name: string, model: string): ProviderRows {
	return {
		provider: ids.thing(name, ModelProvider),
		name,
		providerName: "Test",
		models: [
			{
				model: ids.model(model),
				name: model,
				reasoning: true,
				thinkingLevels: ["low", "medium"],
				contextWindow: 8000,
				cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
			},
		],
	};
}
const root = provider("global", "alpha");
const parent = provider("parent", "beta");
const preset = { provider: root.provider, model: ids.model("alpha"), thinking: "low" } as const;
const defaults = {
	kind: "ready",
	defaults: { ...FIRST_DEFAULTS, shared: true, model: preset },
	home: ids.workspace("pi"),
	thing: ids.thing("defaults", SessionDefaultsKind),
} as const;
const input = { shared: false, nameFromFirstMessage: false };

it("uses the parent's exact provider/model pair and thinking level only if offered", () => {
	assert.deepEqual(privateInput(defaults, { kind: "ready", rows: [root, parent] }), { ...input, model: preset });
	// The model can still exist, just not on the configured provider.
	for (const rows of [
		[provider("other", "alpha"), parent],
		[provider("global", "gone"), parent],
		[provider("global", "gone"), provider("other", "alpha"), parent],
	]) {
		assert.deepEqual(privateInput(defaults, { kind: "ready", rows }), {
			...input,
			model: { provider: parent.provider, model: ids.model("beta"), thinking: "medium" },
		});
	}
});

it("sets an explicit null for an empty list, distinguishes unavailable models and waits for loading", () => {
	assert.deepEqual(privateInput(defaults, { kind: "ready", rows: [] }), { ...input, model: null });
	assert.deepEqual(privateInput(defaults, { kind: "failed", error: "offline" }), input);
	assert.deepEqual(privateInput(defaults, { kind: "unavailable", why: "access" }), input);
	assert.equal(privateInput(defaults, { kind: "loading" }), undefined);
	assert.equal(privateInput({ kind: "loading" }, { kind: "ready", rows: [parent] }), undefined);
});
