import assert from "node:assert/strict";
import { it } from "node:test";
import { allow, constant, BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { SessionModels } from "@earendil-works/pi-roam/v1/providers";
import { pageStandIns } from "@earendil-works/pi-roam/v1/testing/page";
import { useMessages, useRegistry } from "@earendil-works/pi-roam/v1/web";
import { CodingRailActions } from "@earendil-works/pi-roam/v1/web/coding";
import { PreferenceSections } from "@earendil-works/pi-roam/v1/web/preferences";
import { ComposerParts, SessionParts } from "@earendil-works/pi-roam/v1/web/transcript";
import { waitFor } from "@testing-library/dom";
import { DEFAULT_TITLE_CONFIG, GlobalTitleSettings } from "../contract.ts";
import { messages } from "../messages.ts";
import { GlobalTitleSettingsSection } from "../settings.tsx";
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
			composerCount = [...composers.keys()].filter((key) => key.startsWith("satochiche.titles")).length;
		}
		if (sessionParts) {
			sessionPartsCount = sessionParts.filter((part) => part.part.includes("satochiche.titles")).length;
		}
		if (rail) railCount = rail.filter((item) => item.id.startsWith("satochiche.titles")).length;
		if (prefs) prefSections = prefs.filter((s) => s.name === "thread-titles").length;
		return null;
	}
	const page = await pageStandIns(
		{
			workspaceKinds: [],
			builtIns: ["things", "transcript", "mentions", "preferences", "coding"],
			facets: [{ name: "satochiche.titles", facet: web }],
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

it("updates the settings, menu label and a worker error when Pi Roam switches languages", async () => {
	function Labels() {
		const { t } = useMessages(messages);
		return (
			<>
				<h1>{t.render(messages.message("sectionTitle"))}</h1>
				<GlobalTitleSettingsSection />
				<p>{t.render(messages.message("noTitle", 30))}</p>
			</>
		);
	}
	const page = await pageStandIns(
		{
			builtIns: ["things", "transcript", "mentions", "preferences", "coding"],
			facets: [{ name: "satochiche.titles", facet: web }],
			serve: [
				{
					serve(host) {
						host.serve(
							SessionModels,
							() => ({
								complete: constant(true),
								providers: constant([]),
								listed: constant({ rows: [], moreAfter: false }),
								list: async () => [],
								typed: async () => [],
								definition: async () => null,
							}),
							{ admit: () => constant(allow({})) },
						);
						host.serve(
							GlobalTitleSettings,
							() => ({
								config: constant(DEFAULT_TITLE_CONFIG),
								read: async () => DEFAULT_TITLE_CONFIG,
								save: async () => null,
								listModels: async () => [],
							}),
							{ admit: () => constant(allow({})) },
						);
					},
				},
			],
		},
		context,
	);
	try {
		page.render(<Labels />);
		const { screen } = page;
		await screen.findByText(/No models available/);
		screen.getByText("Session titles");
		screen.getByText("Rename automatically");
		screen.getByText(/No complete title fit the 30-character limit/);
		screen.getByRole("combobox", { name: "Reasoning effort" });
		screen.getByRole("button", { name: "Auto (create and update)", pressed: true });
		await screen.findByRole("spinbutton", { name: "Maximum title length (characters)" });
		page.behavior.setLanguage("fr-FR");
		await screen.findByText("Titres des sessions");
		screen.getByText("Renommer automatiquement");
		await screen.findByText(/Aucun modèle disponible/);
		screen.getByText(/Aucun titre complet en 30/);
		screen.getByRole("combobox", { name: "Effort de raisonnement" });
		screen.getByRole("option", { name: "Faible (low)" });
		page.behavior.setLanguage("en-US");
		await screen.findByText("Session titles");
		assert.deepEqual(page.errors, []);
	} finally {
		await page.close(context);
	}
});
