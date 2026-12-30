import assert from "node:assert/strict";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as ctx } from "@earendil-works/pi-roam/v1";
import { MyPreferences, readPreferenceValue } from "@earendil-works/pi-roam/v1/preferences";
import { owner, person, testServer } from "@earendil-works/pi-roam/v1/testing";
import { defaults, type State } from "../own.ts";
import { forNewChat, Profiles, remember } from "../profiles.ts";
import { pluginFixture } from "./fixture.ts";

const saved: State = {
	provider: "first",
	revision: 12,
	options: { speed: "fast", mode: "ultra", detail: "medium", summary: "none" },
};

it("remembers only the last options per provider and starts every new chat at revision zero", () => {
	const first = remember([], saved);
	assert.deepEqual(first, [{ provider: saved.provider, options: saved.options }]);
	const both = remember(first, { provider: "second", options: { ...defaults, mode: "persistent" } });
	const updated = remember(both, { provider: "first", options: { ...defaults, summary: "auto" } });
	assert.equal(updated.length, 2);
	assert.deepEqual(forNewChat(updated, "first"), {
		provider: "first",
		revision: 0,
		options: { ...defaults, summary: "auto" },
	});
	const reset = remember(updated, { provider: "first", options: defaults });
	assert.deepEqual(forNewChat(reset, "first").options, defaults);
	assert.equal(forNewChat(reset, "second").options.mode, "persistent");
	assert.deepEqual(forNewChat(first, "first"), { ...saved, revision: 0 });
});

it("validates private profiles and restores them across sign-ins and server restarts", async (t) => {
	let server = await testServer({ plugins: [await pluginFixture(t)] }, ctx);
	t.after(() => server.close(ctx));
	const me = await owner(server, ctx);
	const other = await person(server, { name: "Other" }, ctx);
	const params = { key: Profiles.name };
	const profiles = remember([], saved);
	const read = async (as: typeof me) => {
		const client = await server.client(as, ctx);
		return client.root(async (root) => {
			const pref = await root.get(MyPreferences, params);
			return readPreferenceValue(Profiles, pref.current.value);
		}, ctx);
	};
	const client = await server.client(me, ctx);
	await client.root(async (root) => {
		const pref = await root.get(MyPreferences, params);
		assert.equal(pref.current.value.version, Profiles.version);
		await pref.set({ version: Profiles.version, value: profiles }, root);
		const invalid = [{ provider: "first", options: { ...saved.options, mode: "unknown" } }];
		await assert.rejects(pref.set({ version: Profiles.version, value: invalid }, root));
	}, ctx);
	assert.deepEqual(await read(me), profiles);
	assert.deepEqual(await read(other), []);
	server = await server.restart(ctx);
	assert.deepEqual(await read(me), profiles);
	assert.deepEqual(await read(other), []);
	assert.deepEqual(server.errors, []);
});
