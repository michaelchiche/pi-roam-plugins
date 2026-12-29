// Build a local copy of the SDK picker only. Never patch the running Pi or node_modules.
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const sdk = "node_modules/@earendil-works/pi-roam";
if (JSON.parse(readFileSync(join(sdk, "package.json"), "utf8")).version !== "1.12.0")
	throw new Error("Review picker.patch for this Pi Roam version first");
// Do not expose an incomplete SDK copy to the loader when a file is missing or the patch no longer applies.
const next = mkdtempSync(".picker-");
const previous = `${next}-previous`;
try {
	for (const name of [
		"model-picker.tsx",
		"model-picker.module.css",
		"model-list.ts",
		"search.ts",
		"model-offer.ts",
		"return-focus.ts",
		"thinking-levels.ts",
		"web-plugin.ts",
	]) {
		const source = readFileSync(join(sdk, "plugins/providers", name), "utf8");
		writeFileSync(
			join(next, name),
			source
				.replaceAll('"./contract.ts"', '"@earendil-works/pi-roam/v1/providers"')
				.replaceAll('"./messages.ts"', '"@earendil-works/pi-roam/v1/providers"')
				.replaceAll('"./contract.web.ts"', '"@earendil-works/pi-roam/v1/web/providers"'),
		);
	}
	execFileSync("patch", ["--batch", "--fuzz=0", join(next, "model-picker.tsx"), "scripts/picker.patch"], {
		stdio: "inherit",
	});
	if (existsSync("vendor")) renameSync("vendor", previous);
	try {
		renameSync(next, "vendor");
	} catch (error) {
		if (existsSync(previous)) renameSync(previous, "vendor");
		throw error;
	}
	rmSync(previous, { recursive: true, force: true });
} finally {
	rmSync(next, { recursive: true, force: true });
}
