import assert from "node:assert/strict";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context, Request, RequestInbox } from "@earendil-works/pi-roam/v1";
import { owner, TEST_MODEL_PROVIDER, testHarness, testServer } from "@earendil-works/pi-roam/v1/testing";
import { destination, groups } from "../model.ts";
import { fixture, scripted } from "./fixture.ts";

it("A real satochiche.ask card sends the scripted agent’s reply back to its session", async (t) => {
	const { plugins, ask } = await fixture(t);
	const server = await testServer({ plugins: [...plugins, TEST_MODEL_PROVIDER] }, context);
	try {
		const harness = await testHarness(server, { plugins: [ask] }, context);
		try {
			const run = scripted(harness);
			const receipt = await run(
				`return await tools.satochiche__ask__tools__ask({question:"What should we call the release?",options:[]})`,
			);
			assert.equal(receipt.status, "open");
			const principal = await owner(server, context);
			const client = await server.client(principal, context);
			await client.root(async (ctx) => {
				const feed = await ctx.get(RequestInbox, {});
				const { rows } = await feed.actionablePage({ limit: 50 }, ctx);
				const { decide } = groups(rows, "waiting");
				assert.equal(decide.length, 1);
				const [item] = decide;
				assert.ok(item);
				assert.equal(item.request, receipt.request);
				assert.equal(destination(item)?.session, harness.session);
				const card = await ctx.get(Request, { request: item.request });
				assert.ok(card.answer && card.read);
				const read = await card.read({}, ctx);
				assert.equal(destination(read)?.session, harness.session);
				assert.equal((await card.answer({ answer: { text: "Mobile release" } }, ctx))?.kind, "resolved");
				assert.equal(await feed.count({}, ctx), 0);
				const history = await feed.page({ closed: true, limit: 30 }, ctx);
				assert.equal(history.rows[0]?.request, item.request);
			}, context);
			assert.deepEqual(
				await run(`return await tools.satochiche__ask__tools__read({request:${JSON.stringify(receipt.request)}})`),
				{ text: "Mobile release" },
			);
			assert.deepEqual(harness.errors, []);
			assert.deepEqual(server.errors, []);
		} finally {
			await harness.close(context);
		}
	} finally {
		await server.close(context);
	}
});
