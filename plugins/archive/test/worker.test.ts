import assert from "node:assert/strict";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as ctx } from "@earendil-works/pi-roam/v1";
import { TEST_MODEL_PROVIDER, testHarness, testServer } from "@earendil-works/pi-roam/v1/testing";
import { fauxAssistantMessage, fauxText, fauxToolCall } from "@earendil-works/pi-roam/v1/worker";
import { COMPLETION_TOOL } from "../plugin.ts";
import { pluginFixture } from "./fixture.ts";

it("exposes completion directly to the model but not to Code Mode scripts", async (t) => {
	const fixture = await pluginFixture(t);
	const server = await testServer({ plugins: [fixture, TEST_MODEL_PROVIDER] }, ctx);
	try {
		const harness = await testHarness(server, { plugins: [fixture] }, ctx);
		try {
			const code = `try { await tools.${COMPLETION_TOOL}({}); return "allowed" } catch (e) { return "refused: " + String(e) }`;
			harness.respond([
				fauxAssistantMessage([fauxToolCall("codemode", { code })], { stopReason: "toolUse" }),
				fauxAssistantMessage([fauxToolCall(COMPLETION_TOOL, {})], { stopReason: "toolUse" }),
				fauxAssistantMessage([fauxText("Done.")]),
			]);
			assert.equal((await harness.ask("Finish the test", ctx)).status, "done");
			const [script, direct] = harness.results();
			assert.equal(script.tool, "codemode");
			assert.equal(script.isError, false);
			assert.match(script.text, /refused: .*report_work_complete/);
			assert.equal(direct.tool, COMPLETION_TOOL);
			assert.equal(direct.isError, false);
			assert.deepEqual(harness.errors, []);
			assert.deepEqual(server.errors, []);
		} finally {
			await harness.close(ctx);
		}
	} finally {
		await server.close(ctx);
	}
});
