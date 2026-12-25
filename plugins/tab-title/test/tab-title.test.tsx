import assert from "node:assert/strict";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context, Pi } from "@earendil-works/pi-roam/v1";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { pageStandIns } from "@earendil-works/pi-roam/v1/testing/page";
import { navigate } from "@earendil-works/pi-roam/v1/web";
import { waitFor } from "@testing-library/dom";
import tabTitle from "../web.tsx";

it("tracks navigation, rename, browser Back and loss of access", async () => {
	const pi = ids.workspace("pi");
	const first = ids.workspace("first");
	const second = ids.workspace("second");
	const page = await pageStandIns(
		{
			tree: {
				workspace: pi,
				kind: Pi.name,
				name: "Global",
				children: [
					{ workspace: first, kind: SessionWorkspace.name, name: "Recette" },
					{ workspace: second, kind: SessionWorkspace.name, name: "Équipe & planning" },
				],
			},
			builtIns: ["things", "transcript", "mentions", "preferences", "layout", "sessions", "coding"],
			facets: [{ name: "satochiche.tabtitle", facet: tabTitle }],
			address: `/w/${pi}/${first}?app=pi.coding.app`,
		},
		context,
	);
	try {
		document.title = "Pi Roam";
		page.render(null);
		const expectTitle = (title: string) => waitFor(() => assert.equal(document.title, title));
		await expectTitle("Recette — Pi Roam");
		page.behavior.rename(first, "Recette mobile");
		await expectTitle("Recette mobile — Pi Roam");
		navigate(`/w/${pi}/${first}/-/~new/${pi}?app=pi.coding.app`);
		await expectTitle("Pi Roam");
		page.back();
		await expectTitle("Recette mobile — Pi Roam");
		navigate(`/w/${pi}/${second}?app=pi.coding.app`);
		await expectTitle("Équipe & planning — Pi Roam");
		navigate("/");
		await expectTitle("Pi Roam");
		page.back();
		await expectTitle("Équipe & planning — Pi Roam");
		page.behavior.setTicks(second, "none");
		await expectTitle("Pi Roam");
		assert.deepEqual(page.errors, []);
	} finally {
		await page.close(context);
	}
});

it("shows the focused Thing first, follows renames and falls back when access is lost", async () => {
	const pi = ids.workspace("pi");
	const session = ids.workspace("session");
	const doc = ids.thing("01900000-0000-7000-8000-000000000001");
	const board = ids.thing("board");
	const kind = ids.kind("pi.markdown-documents.document");
	const page = await pageStandIns(
		{
			tree: {
				workspace: pi,
				kind: Pi.name,
				name: "Global",
				things: [{ thing: board, kind, name: "Suivi", ticks: ["read"] }],
				children: [
					{
						workspace: session,
						kind: SessionWorkspace.name,
						name: "Recette",
						things: [{ thing: doc, kind, name: "Scénarios", ticks: ["read"] }],
					},
				],
			},
			builtIns: ["things", "transcript", "mentions", "preferences", "layout", "sessions", "coding"],
			facets: [{ name: "satochiche.tabtitle", facet: tabTitle }],
			address: `/w/${pi}/t/${board}?app=pi.coding.app`,
		},
		context,
	);
	try {
		document.title = "Pi Roam";
		page.render(null);
		const expectTitle = (title: string) => waitFor(() => assert.equal(document.title, title));
		await expectTitle("Suivi — Pi Roam");
		page.behavior.rename(board, "Bilan");
		await expectTitle("Bilan — Pi Roam");
		navigate(`/w/${pi}/${session}/-/~thing/${doc}?app=pi.coding.app`);
		await expectTitle("Scénarios — Recette — Pi Roam");
		page.behavior.rename(doc, "Tests mobile");
		await expectTitle("Tests mobile — Recette — Pi Roam");
		navigate(`/w/${pi}/${session}?app=pi.coding.app`);
		await expectTitle("Recette — Pi Roam");
		navigate(`/w/${pi}/${session}/-/~thing/${board}?app=pi.coding.app`);
		await expectTitle("Bilan — Recette — Pi Roam");
		page.behavior.setTicks(board, []);
		await expectTitle("Recette — Pi Roam");
		navigate(`/w/${pi}/${session}/t/${doc}?view=pi.markdown-documents.document`);
		await expectTitle("Tests mobile — Pi Roam");
		assert.deepEqual(page.errors, []);
	} finally {
		await page.close(context);
	}
});
