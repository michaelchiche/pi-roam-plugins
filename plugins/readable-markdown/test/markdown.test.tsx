import assert from "node:assert/strict";
import { it } from "node:test";
import { Markdown } from "@earendil-works/elanor-markdown/react";
import { closePage, componentPage } from "@earendil-works/pi-roam/v1/testing/component";

it("styles real Elanor Markdown without touching other headings and releases the page stylesheet", async () => {
	const page = await componentPage({});
	try {
		page.render(
			<>
				<h2>Interface</h2>
				<Markdown text={"## Rapport\n\n| Valeur |\n| --- |\n| A |\n| B |"} />
			</>,
		);
		const title = await page.screen.findByRole("heading", { name: "Rapport" });
		assert.equal(document.querySelectorAll("style[data-readable-markdown]").length, 1);
		assert.equal(window.getComputedStyle(title).fontWeight, "600");
		assert.notEqual(window.getComputedStyle(page.screen.getByText("Interface")).fontWeight, "600");
		assert.equal(window.getComputedStyle(page.screen.getByRole("columnheader")).fontWeight, "650");
		assert.deepEqual(page.errors, []);
	} finally {
		await closePage();
	}
	assert.equal(document.querySelector("style[data-readable-markdown]"), null);
});
