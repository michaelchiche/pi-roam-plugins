import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { TestContext } from "node:test";

// Only the fixture copy talks to a local stand-in, including the native MCP transport after sign-in.
export async function figmaFixture(t: TestContext, origin: string) {
	if (new URL(origin).hostname !== "127.0.0.1") throw Error("Local fixture only");
	const fixture = await mkdtemp(join(tmpdir(), "pi-figma-"));
	t.after(() => rm(fixture, { recursive: true, force: true }));
	await cp(join(import.meta.dirname, ".."), fixture, {
		recursive: true,
		filter: (path) => !path.endsWith("node_modules"),
	});
	const path = join(fixture, "oauth.ts");
	const source = (await readFile(path, "utf8")).replaceAll(/https:\/\/(?:api|www|mcp)\.figma\.com/g, origin);
	if (source.includes("https://")) throw Error("Unexpected endpoint");
	await writeFile(path, source);
	return fixture;
}
