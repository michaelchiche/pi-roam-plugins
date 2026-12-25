import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BACKGROUND_CONTEXT, createLanguage, type Host } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import type { RailRow } from "@earendil-works/pi-roam/v1/web/coding";
import { messages } from "../messages.ts";
import { isSessionRow, notePageHost, railActions } from "../rail.ts";

const row = (workspace: string, parent: string, kind = SessionWorkspace.name): RailRow =>
	({
		kind: "workspace",
		workspace,
		workspaceKind: kind,
		name: "Thread",
		path: [parent, workspace],
	}) as unknown as RailRow;

const links = { open: () => {} } as never;

describe("menu contextuel du rail", () => {
	it("ne contient qu'une seule option", () => {
		assert.equal(railActions.length, 1);
	});
	it("couvre les sessions de Global et de tous les projets, pas les autres lignes", () => {
		const rename = railActions[0]!;
		assert.equal(rename.appliesTo!(row("s1", "global")), true);
		assert.equal(rename.appliesTo!(row("s2", "autre-projet")), true);
		assert.equal(rename.appliesTo!(row("s3", "demo")), true);
		assert.equal(rename.appliesTo!(row("folder", "global", Project.name)), false);
		assert.equal(isSessionRow({ kind: "thing" } as RailRow), false);
	});

	it("Renommer automatiquement appelle refresh sur la bonne session et libère la référence", async () => {
		const seen: string[] = [];
		let released = 0;
		const fakeHost = {
			get: async (_type: unknown, params: { session: string }) => {
				seen.push(params.session);
				return {
					refresh: async () => ({ ok: true, message: "Titre mis à jour" }),
					release: () => {
						released += 1;
					},
				};
			},
		} as unknown as Host;
		notePageHost(fakeHost);
		await railActions[0]!.run(row("thread-42", "global"), BACKGROUND_CONTEXT, links);
		assert.deepEqual(seen, ["thread-42"]);
		assert.equal(released, 1);
	});

	it("remonte l'erreur dans le menu et libère quand même la référence", async () => {
		let released = 0;
		const fakeHost = {
			get: async () => ({
				refresh: async () => ({ ok: false, message: "Modèle indisponible" }),
				release: () => {
					released += 1;
				},
			}),
		} as unknown as Host;
		notePageHost(fakeHost);
		await assert.rejects(
			railActions[0]!.run(row("thread-43", "global"), BACKGROUND_CONTEXT, links),
			/Modèle indisponible/,
		);
		assert.equal(released, 1);
	});
});

it("renders a worker error in the reader’s language with an English fallback", async () => {
	const fakeHost = {
		get: async () => ({
			refresh: async () => ({ ok: false, message: "Plain fallback", localized: messages.message("noTitle", 30) }),
			release() {},
		}),
	} as unknown as Host;
	for (const [locale, text] of [
		["fr", /Aucun titre complet en 30/],
		["en", /30-character limit/],
		["de", /30-character limit/],
	] as const) {
		const language = createLanguage(locale, { own: new Map(), catalogs: new Map(), locales: [] }, () => {});
		notePageHost(fakeHost, messages.in(language));
		await assert.rejects(railActions[0]!.run(row("thread-44", "global"), BACKGROUND_CONTEXT, links), text);
	}
});
