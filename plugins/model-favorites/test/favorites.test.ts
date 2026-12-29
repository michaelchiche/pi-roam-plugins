import assert from "node:assert/strict";
import { it } from "node:test";
import { ModelProvider } from "@earendil-works/pi-roam/v1/providers";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { partition, toggle } from "../favorites.ts";
import { listedProviders } from "../vendor/model-list.ts";

const groups = listedProviders(
	["home", "work"].map((name) => ({
		provider: ids.thing(name, ModelProvider),
		name,
		providerName: "test",
		models: ["A", "B"].map((model) => ({
			model: ids.model(model),
			name: model,
			reasoning: false,
			thinkingLevels: [],
			contextWindow: 128000,
			cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
		})),
	})),
);
const [a, b, c, d] = groups.flatMap((g) => g.models);
it("preserves pin order, distinguishes accounts, skips missing entries and removes empty sections", () => {
	const { all, pinned, remaining } = partition(groups, [d.key, b.key, "missing", c.key, d.key]);
	assert.deepEqual(pinned, [d, b, c]);
	assert.deepEqual(all, [d, b, c, a]);
	assert.deepEqual(
		remaining.map((g) => g.models),
		[[a]],
	);
	assert.deepEqual(partition(groups, []).all, [a, b, c, d]);
});
it("unpinning restores the original position without mutating state", () => {
	const saved = toggle([c.key], a.key);
	const removed = toggle(saved, c.key);
	assert.deepEqual(saved, [c.key, a.key]);
	assert.deepEqual(removed, [a.key]);
	assert.deepEqual(
		partition(groups, removed).remaining.map((g) => g.models),
		[[b], [c, d]],
	);
	assert.deepEqual(partition([], saved).pinned, []);
});
