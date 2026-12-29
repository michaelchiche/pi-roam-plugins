import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { TestContext } from "node:test";

// Keep the installed SDK's built-in plugins out of the plugin under test.
export async function pluginFixture(t: TestContext) {
	const fixture = await mkdtemp(join(tmpdir(), "commands-plugin-"));
	t.after(() => rm(fixture, { recursive: true, force: true }));
	await cp(join(import.meta.dirname, ".."), fixture, {
		recursive: true,
		filter: (file) => !file.endsWith("/node_modules") && !file.endsWith("/test"),
	});
	return fixture;
}
