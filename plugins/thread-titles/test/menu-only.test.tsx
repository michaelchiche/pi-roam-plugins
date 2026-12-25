import assert from "node:assert/strict";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { pageStandIns } from "@earendil-works/pi-roam/v1/testing/page";
import { useRegistry } from "@earendil-works/pi-roam/v1/web";
import { CodingRailActions } from "@earendil-works/pi-roam/v1/web/coding";
import { PreferenceSections } from "@earendil-works/pi-roam/v1/web/preferences";
import { ComposerParts, SessionParts } from "@earendil-works/pi-roam/v1/web/transcript";
import { waitFor } from "@testing-library/dom";
import web from "../web.tsx";

it("une seule option dans le menu, réglages dans une section dédiée, rien sous le chat", async () => {
	let composerCount = -1;
	let sessionPartsCount = -1;
	let railCount = 0;
	let prefSections = 0;
	function Probe() {
		const composers = useRegistry(ComposerParts);
		const sessionParts = useRegistry(SessionParts);
		const rail = useRegistry(CodingRailActions);
		const prefs = useRegistry(PreferenceSections);
		if (composers) {
			composerCount = [...composers.keys()].filter((key) => key.startsWith("hermes.titles")).length;
		}
		if (sessionParts) {
			sessionPartsCount = sessionParts.filter((part) => part.part.includes("hermes.titles")).length;
		}
		if (rail) railCount = rail.filter((item) => item.id.startsWith("hermes.titles")).length;
		if (prefs) prefSections = prefs.filter((s) => s.name === "thread-titles").length;
		return null;
	}
	const page = await pageStandIns(
		{
			workspaceKinds: [],
			builtIns: ["things", "transcript", "mentions", "preferences", "coding"],
			facets: [{ name: "hermes.titles", facet: web }],
		},
		context,
	);
	try {
		page.render(<Probe />);
		await waitFor(
			() => {
				assert.equal(railCount, 1);
				assert.equal(prefSections, 1);
			},
			{ timeout: 10_000 },
		);
		assert.equal(composerCount, 0);
		assert.equal(sessionPartsCount, 0);
		assert.deepEqual(page.errors, []);
	} finally {
		await page.close(context);
	}
});
