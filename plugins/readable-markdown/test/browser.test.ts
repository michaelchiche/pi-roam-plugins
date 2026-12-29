import assert from "node:assert/strict";
import { join } from "node:path";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	BROWSER_SKIP,
	DESKTOP,
	ids,
	openPage,
	owner,
	PHONE,
	SHOTS,
	TEST_MODEL_PROVIDER,
	testModelProvider,
} from "@earendil-works/pi-roam/v1/testing";

it("renders sent text in Pi's real bubble on desktop, phone and history reload", { skip: BROWSER_SKIP }, async () => {
	const page = await openPage(
		{
			plugins: [join(import.meta.dirname, "..")],
			shipped: [TEST_MODEL_PROVIDER],
			as: owner,
			viewport: DESKTOP,
			colorScheme: "dark",
		},
		context,
	);
	const { browser: b, server, as: by } = page;
	try {
		const workspace = await server.host.root(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx), context);
		const provider = await testModelProvider(
			server,
			{ workspace, by, script: ["> **Noted.**\n>\n> Next chapter."] },
			context,
		);
		const session = await server.host.root(
			async (ctx) =>
				(
					await makeWorkspace(
						await ctx.get(Things, {}),
						SessionWorkspace,
						{
							workspace,
							name: "Reading list",
							by: { kind: "person", person: by.person },
							input: {
								shared: false,
								nameFromFirstMessage: false,
								model: { provider, model: ids.model("faux-1"), thinking: "medium" },
							},
						},
						ctx,
					)
				).workspace,
			context,
		);
		const path = `/w/${workspace}/${session}?app=pi.coding.app`;
		await page.open(path);
		const message =
			"## Liste de lecture\nGarde les **deux** premiers chapitres.\nAjoute un lien vers le [guide](https://example.org/).\n- Introduction\n- Exemples avec `fetch`";
		await b.type("[data-message]", message);
		assert.equal(await b.evaluate(`!!document.querySelector('[data-message] [data-sent-markdown]')`), false);
		await b.click("[data-composer-send]");
		await b.wait(`document.querySelector('[data-transcript-answer-foot]')`);
		const own = `document.querySelector('[data-transcript-user="own"]')`;
		await b.wait(`${own}?.querySelector('[data-sent-markdown] h2')`);
		assert.equal(await b.evaluate(`${own}.querySelector('p').textContent`), message);
		assert.equal(await b.evaluate(`${own}.querySelectorAll('p').length`), 1);
		assert.equal(await b.evaluate(`${own}.querySelector("p").getClientRects().length`), 0);
		assert.equal(await b.text("[data-sent-markdown] strong"), "deux");
		assert.equal(await b.evaluate(`${own}.querySelectorAll('li').length`), 2);
		assert.equal(await b.text("[data-transcript-markdown] strong"), "Noted.");
		const checkQuote = async () => {
			const quote = `document.querySelector('[data-transcript-markdown] blockquote')`;
			await b.wait(quote);
			assert.equal(await b.evaluate(`getComputedStyle(${quote}, '::before').content`), "none");
			assert.equal(await b.evaluate(`getComputedStyle(${quote}).borderInlineStartStyle`), "solid");
		};
		await checkQuote();
		await b.screenshot(join(SHOTS, "sent-desktop.png"));
		await b.size(PHONE);
		await b.call("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "light" }] });
		await page.open(path);
		await b.wait(`${own}?.querySelector('[data-sent-markdown] h2')`);
		await checkQuote();
		await b.screenshot(join(SHOTS, "sent-phone.png"));
		assert.equal(await b.evaluate(`${own}.scrollWidth <= ${own}.clientWidth`), true);
		assert.equal(await b.evaluate(`${own}.querySelector("p").getClientRects().length`), 0);
		assert.equal(await b.evaluate(`${own}.querySelector('a').href`), "https://example.org/");
		await b.type(
			"[data-message]",
			[
				"## Exemples",
				...Array.from({ length: 16 }, (_, i) => `- Étape ${i + 1}`),
				"```js",
				"const value = 42;",
				"```",
			].join("\n"),
		);
		await b.click("[data-composer-send]");
		const more = '[data-transcript-user="own"] button[aria-expanded="false"][aria-controls]';
		await b.wait(
			`document.querySelectorAll('[data-sent-markdown]').length === 2 && document.querySelector('${more}')`,
		);
		await b.click(more);
		await b.wait(`document.querySelector('[data-transcript-user="own"] [data-expanded] pre')`);
		assert.match(await b.text("[data-sent-markdown] pre"), /const value = 42;/);
		assert.equal(await b.evaluate(`document.querySelectorAll('[data-sent-markdown] h2').length`), 2);
	} finally {
		await page.close(context);
	}
});
