import assert from "node:assert/strict";
import { it } from "node:test";
import { DocumentKind } from "@earendil-works/pi-roam/v1/markdown-documents";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import { navigate } from "@earendil-works/pi-roam/v1/web";
import { waitFor } from "@testing-library/dom";

const BY = { kind: "plugin", plugin: ids.plugin("satochiche.tabtitle") } as const;
const builtIns = ["things", "transcript", "mentions", "preferences", "layout", "sessions", "coding"] as const;

it("tracks navigation, rename, browser Back and loss of access", async () => {
	const page = await componentPage({ builtIns });
	const makeSession = (name: string) =>
		page.things.makeWorkspace({ kind: SessionWorkspace.name, workspace: page.team, name, input: {}, by: BY });
	const first = await makeSession("Recette");
	const second = await makeSession("Équipe & planning");
	const { pi, team } = page;
	document.title = "Pi Roam";
	page.render(null);
	const expectTitle = (title: string) => waitFor(() => assert.equal(document.title, title));
	navigate(`/w/${pi}/${team}/${first}?app=pi.coding.app`);
	await expectTitle("Recette — Pi Roam");
	await page.things.renameWorkspace({ workspace: first, name: "Recette mobile" });
	await expectTitle("Recette mobile — Pi Roam");
	navigate(`/w/${pi}/${team}/${first}/-/~new/${pi}?app=pi.coding.app`);
	await expectTitle("Pi Roam");
	history.back();
	await expectTitle("Recette mobile — Pi Roam");
	navigate(`/w/${pi}/${team}/${second}?app=pi.coding.app`);
	await expectTitle("Équipe & planning — Pi Roam");
	navigate("/");
	await expectTitle("Pi Roam");
	history.back();
	await expectTitle("Équipe & planning — Pi Roam");
	await page.setRole("none");
	await expectTitle("Pi Roam");
	assert.deepEqual(page.errors, []);
});

it("shows the focused Thing first, follows renames and falls back when access is lost", async () => {
	const page = await componentPage({ builtIns });
	const { pi, team } = page;
	const session = await page.things.makeWorkspace({
		kind: SessionWorkspace.name,
		workspace: team,
		name: "Recette",
		input: {},
		by: BY,
	});
	const makeDocument = (workspace: typeof team, name: string) =>
		page.things.make({ kind: DocumentKind.name, workspace, name, input: {}, by: BY });
	const board = await makeDocument(team, "Suivi");
	const doc = await makeDocument(session, "Scénarios");
	document.title = "Pi Roam";
	page.render(null);
	const expectTitle = (title: string) => waitFor(() => assert.equal(document.title, title));
	navigate(`/w/${pi}/${team}/t/${board}?app=pi.coding.app`);
	await expectTitle("Suivi — Pi Roam");
	await page.things.rename({ thing: board, name: "Bilan" });
	await expectTitle("Bilan — Pi Roam");
	navigate(`/w/${pi}/${team}/${session}/-/~thing/${doc}?app=pi.coding.app`);
	await expectTitle("Scénarios — Recette — Pi Roam");
	await page.things.rename({ thing: doc, name: "Tests mobile" });
	await expectTitle("Tests mobile — Recette — Pi Roam");
	navigate(`/w/${pi}/${team}/${session}?app=pi.coding.app`);
	await expectTitle("Recette — Pi Roam");
	navigate(`/w/${pi}/${team}/${session}/-/~thing/${board}?app=pi.coding.app`);
	await expectTitle("Bilan — Recette — Pi Roam");
	await page.things.setRole({
		workspace: team,
		thing: board,
		party: { kind: "person", person: page.person },
		role: "none",
		source: BY,
		by: BY,
	});
	await expectTitle("Recette — Pi Roam");
	navigate(`/w/${pi}/${team}/${session}/t/${doc}?view=pi.markdown-documents.document`);
	await expectTitle("Tests mobile — Pi Roam");
	assert.deepEqual(page.errors, []);
});
