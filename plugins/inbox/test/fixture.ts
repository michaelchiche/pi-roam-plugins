import assert from "node:assert/strict";
import { copyFile, mkdtemp, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { TestContext } from "node:test";

import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import type { testHarness } from "@earendil-works/pi-roam/v1/testing";
import { fauxAssistantMessage, fauxText, fauxToolCall } from "@earendil-works/pi-roam/v1/worker";

// Keep tested plugin roots separate from the SDK and its built-in plugins. No workstation config or state.
export async function fixture(t: TestContext, withReports = false) {
	const root = join(import.meta.dirname, "..");
	const temp = await mkdtemp(join(tmpdir(), "inbox-test-"));
	t.after(() => rm(temp, { force: true, recursive: true }));
	await symlink(join(root, "node_modules"), join(temp, "node_modules"), "dir");
	const copy = async (relative: string) => {
		const source = join(root, relative);
		const target = await mkdtemp(join(temp, "plugin-"));
		for (const file of await readdir(source, { withFileTypes: true })) {
			if (file.isFile() && /\.(tsx?|css|json)$/.test(file.name))
				await copyFile(join(source, file.name), join(target, file.name));
		}
		return target;
	};
	const inbox = await copy("."),
		ask = await copy("../satochiche-ask");
	const plugins = [inbox, ask];
	if (withReports) {
		const reports = await copy("test/reports");
		await writeFile(
			join(reports, "plugin.json"),
			JSON.stringify({
				name: "satochiche.reports",
				title: "Reports",
				version: "0.1.0",
				description: "Synthetic test reports",
			}),
		);
		plugins.push(reports);
	}
	return { temp, plugins, ask };
}

// Only the model is scripted. Code Mode, the form, the request store and the session tool are real.
export function scripted(harness: Awaited<ReturnType<typeof testHarness>>) {
	return async (code: string) => {
		harness.respond([
			fauxAssistantMessage([fauxToolCall("codemode", { code })], { stopReason: "toolUse" }),
			fauxAssistantMessage([fauxText("OK")]),
		]);
		assert.equal((await harness.ask("Test", context)).status, "done");
		const result = harness.results().at(-1);
		assert.ok(result && !result.isError, result?.text);
		return JSON.parse(result.text.slice(result.text.indexOf("{")));
	};
}
