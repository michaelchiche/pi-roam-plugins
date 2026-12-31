import assert from "node:assert/strict";
import { it } from "node:test";
import { ModelProvider, type ProviderRows, type ProviderTypeId } from "@earendil-works/pi-roam/v1/providers";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { contextChoice, LONG, LONG_NAME, SHORT, sameDestination, sharedMethod, switchTo } from "../context.ts";
import { MODEL } from "../own.ts";

const row = (id: string, contextWindow: number, providerName = "OpenAI"): ProviderRows => ({
	provider: ids.thing(id, ModelProvider),
	name: id,
	providerName,
	models: [
		{
			model: ids.model(MODEL),
			name: "Astra",
			reasoning: true,
			thinkingLevels: ["high", "max"],
			contextWindow,
			cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
		},
	],
});
const base = row("original", SHORT);
const long = row(LONG_NAME, LONG);
const choice = { provider: base.provider, model: ids.model(MODEL), thinking: "high" as const };

it("selects only the advertised window on the exact model and provider family, keeping the native effort", () => {
	const window = contextChoice([base, long, row("other", LONG, "OpenAI Codex")], choice)!;
	assert.equal(window.tokens, SHORT);
	assert.equal(window.alternative?.tokens, LONG);
	assert.equal(switchTo(window, "wrong"), undefined);
	const switched = switchTo(window, long.provider)!;
	assert.deepEqual(switched, { ...choice, provider: long.provider });
	const back = contextChoice([base, long], switched)!;
	assert.deepEqual(switchTo(back, base.provider), choice);
	assert.ok(sameDestination(window.alternative, back));
	assert.ok(!sameDestination(window.alternative, { ...back, name: "Changed" }));
	assert.equal(contextChoice([base, row(LONG_NAME, SHORT)], choice)?.alternative, undefined);
	assert.equal(contextChoice([base, row("other", LONG, "OpenAI Codex")], choice)?.alternative, undefined);
	assert.equal(contextChoice([base, long], { ...choice, model: ids.model(`${MODEL}-healthcare`) }), undefined);
	assert.equal(contextChoice([{ ...base, providerName: "External" }, long], choice), undefined);
	assert.equal(contextChoice([{ ...base, models: [] }, long], choice), undefined);
	const custom = contextChoice([row("original", 1050000), long], choice)!;
	assert.equal(custom.tokens, 1050000);
	assert.equal(custom.alternative, undefined);
});

it("does not assign logins from their name or guess between multiple accounts", () => {
	for (const rows of [
		[base, { ...long, name: base.name }],
		[base, long, row("Another", LONG)],
	]) {
		const option = contextChoice(rows, choice)!;
		assert.ok(option.ambiguous);
		assert.equal(switchTo(option, long.provider), undefined);
	}
});

it("does not silently move a ChatGPT user to API billing or to a disconnected login", () => {
	const oauth = { providerType: "openai" as ProviderTypeId, status: "signedIn" as const, method: "oauth" as const };
	const api = { ...oauth, method: "api_key" as const };
	assert.equal(sharedMethod(oauth, oauth), "oauth");
	assert.equal(sharedMethod(api, api), "api_key");
	assert.equal(sharedMethod(oauth, api), undefined);
	assert.equal(sharedMethod(api, oauth), undefined);
	assert.equal(sharedMethod(oauth, { ...oauth, status: "signInAgain" }), undefined);
	assert.equal(sharedMethod(oauth, { ...oauth, providerType: "openai-codex" as ProviderTypeId }), undefined);
});
