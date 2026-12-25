import assert from "node:assert/strict";
import { it } from "node:test";
import type { RolePlaceRow, SessionId } from "@earendil-works/pi-roam/v1";
import type { SearchHit } from "@earendil-works/pi-roam/v1/search";
import { excerpt, results } from "../results.ts";

function hit(session: string, role: SearchHit["role"]) {
	return { session, role, place: { title: "Discussion", path: [] } } as unknown as SearchHit;
}
const hits = [hit("pi", "assistant"), hit("ici", "user"), hit("graphiques", "assistant"), hit("graphiques", "user")];
const rows = [
	{ workspace: "graphiques", name: "Flint", path: [] },
	{ workspace: "tuto", name: "Démo Flint", path: [] },
] as unknown as RolePlaceRow[];
it("groups by session, prioritizes requests, deduplicates titles and moves the current session last", () => {
	const groups = results(rows, hits, "flint", "all", "ici" as SessionId);
	assert.deepEqual(
		groups.map((g) => g.id),
		["graphiques", "pi", "tuto", "ici"],
	);
	assert.deepEqual(
		groups[0]?.hits.map((h) => h.role),
		["user", "assistant"],
	);
});
it("filters by role or accent-insensitive title across words", () => {
	assert.deepEqual(
		results(rows, hits, "flint", "user", undefined).map((g) => g.id),
		["ici", "graphiques"],
	);
	assert.deepEqual(
		results(rows, hits, "FLINT demo", "title", undefined).map((g) => g.id),
		["tuto"],
	);
});
it("highlights original words but not longer unrelated words", () => {
	assert.deepEqual(
		excerpt("Démo : de Flint à Flintstone", ["demo", "flint"])
			.filter((p) => p.match)
			.map((p) => p.text),
		["Démo", "Flint"],
	);
});
it("keeps exact words ahead of extensions even for different roles", () => {
	const flint = { ...hit("flint", "user"), prefixOnly: true };
	const flin = hit("flin", "assistant");
	assert.deepEqual(
		results([], [flint, flin], "flin", "all", undefined).map((g) => g.id),
		["flin", "flint"],
	);
});
it("highlights complete words for multiple prefixes and keeps accents", () => {
	assert.deepEqual(
		excerpt("infiniment, DÉMONSTRATION de Microsoft Flint", ["demo", "micro", "flin"])
			.filter((t) => t.match)
			.map((t) => t.text),
		["DÉMONSTRATION", "Microsoft", "Flint"],
	);
});
