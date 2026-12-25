// The two matching upstream artifacts are shipped unchanged (MPL-2.0).
import { copyFile, mkdir } from "node:fs/promises";

const target = new URL("../vendor/", import.meta.url);
const worker = import.meta.resolve("@d2lang/d2/worker");
await mkdir(target, { recursive: true });
for (const [source, name] of [
	["worker.js", "worker.js"],
	["../wasm/d2.wasm", "d2.wasm"],
	["../../LICENSE.txt", "LICENSE.txt"],
	["../../THIRD_PARTY_NOTICES.txt", "THIRD_PARTY_NOTICES.txt"],
]) {
	await copyFile(new URL(source, worker), new URL(name, target));
}
