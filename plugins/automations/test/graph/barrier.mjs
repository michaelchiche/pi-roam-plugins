// Fixed tool call by the two scripted test models, inside a throwaway Coding project.
// A branch can't finish until the test has observed both active workers and releases it.
import { existsSync, watch, writeFileSync } from "node:fs";

const branch = process.argv[2];
if (branch !== "risques" && branch !== "tests") throw Error("Unknown branch");
const released = `${branch}.release`;
await new Promise((resolve) => {
	function check() {
		if (existsSync(released)) {
			watcher.close();
			resolve();
		}
	}
	const watcher = watch(".", check);
	writeFileSync(`${branch}.ready`, "");
	check();
});
