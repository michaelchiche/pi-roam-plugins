import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";

it("keeps the previous picker intact when a new patch fails", async (t) => {
	const root = join(import.meta.dirname, "..");
	const cwd = await mkdtemp(join(tmpdir(), "favorites-build-"));
	t.after(() => rm(cwd, { recursive: true, force: true }));
	await symlink(join(root, "node_modules"), join(cwd, "node_modules"), "dir");
	await mkdir(join(cwd, "scripts"));
	await mkdir(join(cwd, "vendor"));
	const picker = join(cwd, "vendor", "model-picker.tsx");
	await writeFile(picker, "previous version");
	const patch = join(cwd, "scripts", "picker.patch");
	const build = () => spawnSync(process.execPath, [join(root, "scripts", "assets.mjs")], { cwd, encoding: "utf8" });
	await writeFile(patch, "invalid patch");
	assert.notEqual(build().status, 0);
	assert.equal(await readFile(picker, "utf8"), "previous version");
	assert.deepEqual(await readdir(join(cwd, "vendor")), ["model-picker.tsx"]);
	await writeFile(patch, await readFile(join(root, "scripts", "picker.patch")));
	const result = build();
	assert.equal(result.status, 0, result.stderr);
	assert.match(await readFile(picker, "utf8"), /useFavorites/);
	assert.deepEqual((await readdir(cwd)).sort(), ["node_modules", "scripts", "vendor"]);
});
