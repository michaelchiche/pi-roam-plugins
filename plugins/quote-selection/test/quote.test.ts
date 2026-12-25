import assert from "node:assert/strict";
import { it } from "node:test";
import { createLanguage } from "@earendil-works/pi-roam/v1";
import { contextText } from "../context.ts";
import { messages } from "../messages.ts";
import { quoteChip } from "../quote.ts";

it("keeps multiline code and only shortens the preview", () => {
	const code = `  if (ok) {\r\n    ${"🟢".repeat(100)}\r\n  }`;
	const chip = quoteChip(code);
	assert.ok(chip);
	assert.ok(chip.text.endsWith(code.replaceAll("\r\n", "\n")));
	assert.ok(chip.label.endsWith("…") && chip.label.isWellFormed());
	assert.notEqual(chip.id, quoteChip(code)?.id);
});
it("ignores whitespace and normalizes line separators before Markdown quoting", () => {
	assert.equal(quoteChip("   \n\t"), null);
	assert.ok(quoteChip("ligne 1\rligne 2\u2028ligne 3")?.text.endsWith("\nligne 1\nligne 2\nligne 3"));
});

it("uses French context and chip headers without translating selected text", () => {
	const fr = messages.in(createLanguage("fr-CA", { own: new Map(), catalogs: new Map(), locales: [] }, () => {}));
	assert.equal(quoteChip("A map", fr)?.text, "Extrait de la réponse de l’assistant (contexte uniquement) :\nA map");
	assert.equal(contextText("A map of the trail", "A map", fr), "[extrait cité] of the trail");
	assert.equal(fr("me", "A map"), "Moi : A map");
	assert.equal(fr("contextLabel"), "Contexte de la discussion");
});
