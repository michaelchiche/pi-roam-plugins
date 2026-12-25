import assert from "node:assert/strict";
import { it } from "node:test";
import { createLanguage } from "@earendil-works/pi-roam/v1";
import { messages } from "../messages.ts";

it("uses English by default and French for the diagram controls, diagnostics and source filename", () => {
	const fr = messages.in(
		createLanguage("fr", { catalogs: new Map(), own: new Map(), locales: [] }, () => assert.fail()),
	);
	assert.equal(messages("enlarge"), "Enlarge D2 diagram");
	assert.equal(fr("enlarge"), "Agrandir le diagramme D2");
	assert.equal(fr("filename"), "diagramme.d2");
	assert.equal(fr("timeout"), "Délai D2 dépassé.");
});
