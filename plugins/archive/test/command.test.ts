import assert from "node:assert/strict";
import { it } from "node:test";
import { blocked, isCommand } from "../command.ts";

it("requires a complete text-only command, not a quotation, argument or upload", () => {
	for (const draft of [["/archive"], ["/archive "]]) assert.ok(isCommand(draft));
	for (const draft of [
		[],
		["/arch"],
		["/archive?"],
		["/archive\n"],
		["/archive another"],
		["/archive\n/review"],
		["how does /archive work?"],
		["`/archive`"],
		["/archive", { kind: "upload" }],
		[{ kind: "quote", text: "/archive" }],
	])
		assert.equal(isCommand(draft), false, JSON.stringify(draft));
});
it("independent of sign-off, it cannot stop work or archive from a subagent", () => {
	const idle = { attention: "none", summary: { run: "idle", main: "2", busy: 0 } };
	assert.equal(blocked(idle, "2", {}, []), undefined);
	assert.equal(blocked(idle, "1", {}, []), "mainOnly");
	for (const live of [{ run: {} }, { generation: {} }, { compactions: [{}] }])
		assert.equal(blocked(idle, "2", live, []), "working");
	assert.equal(blocked(idle, "2", {}, [{}]), "working");
	assert.equal(blocked({ ...idle, attention: "working" }, "2", {}, []), "working");
	assert.equal(blocked({ ...idle, summary: { ...idle.summary, busy: 1 } }, "2", {}, []), "working");
});
