import assert from "node:assert/strict";
import { it } from "node:test";
import { createLanguage } from "@earendil-works/pi-roam/v1";
import { messages } from "../messages.ts";

// Exercise the plugin’s own catalogs without any third-party translations.
function inLocale(locale: string) {
	return messages.in(createLanguage(locale, { catalogs: new Map(), own: new Map(), locales: [] }, () => {}));
}

it("Uses English by default and falls back to it for untranslated languages", () => {
	assert.equal(messages("decide"), "Decisions");
	assert.equal(inLocale("de")("lang"), "en");
	assert.equal(inLocale("de")("count", 1), "Inbox, 1 pending decision");
	assert.equal(inLocale("en-US")("count", 2), "Inbox, 2 pending decisions");
});

it("Renders French command labels and regional timestamps with the reader’s locale", () => {
	const fr = inLocale("fr-CA");
	assert.equal(fr("lang"), "fr");
	assert.equal(fr.render(messages.message("option", 2)), "Choisir l’option 2");
	assert.equal(fr("position", 1, 3), "1 sur 3");
	const at = Date.UTC(2026, 11, 25, 16, 5);
	for (const locale of ["fr-CA", "en-US"]) {
		const expected = new Intl.DateTimeFormat(locale, { dateStyle: "long", timeStyle: "short" });
		assert.equal(inLocale(locale)("fullTime", at), expected.format(at));
	}
});
