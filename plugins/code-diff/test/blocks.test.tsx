import assert from "node:assert/strict";
import { it } from "node:test";
import { Markdown } from "@earendil-works/elanor-markdown/react";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { pageStandIns } from "@earendil-works/pi-roam/v1/testing/page";
import { waitFor } from "@testing-library/dom";
import { AnswerCodeBlocks } from "../slot.ts";
import facet from "../web.tsx";

it("withdraws code and comparison portals when the slot reserves a language; accepts an older host", async () => {
	const markdown = [
		"Avant :",
		"```New-Plot\n{}\n```",
		"Après :",
		"```new-plot\n{1}\n```",
		"```new-plot\n{}\n```",
		"```ts\n{}\n```",
		"```d2\n{}\n```",
		"```flint\n{}\n```",
		"```text\n{}\n```",
	].join("\n\n");
	const page = await pageStandIns(
		{
			builtIns: ["things", "transcript", "mentions", "preferences"],
			facets: [{ name: "hermes.diffs", facet }],
		},
		context,
	);
	try {
		// The page stand-in has no layout. Treat every snippet as near the viewport.
		window.IntersectionObserver = class extends IntersectionObserver {
			constructor(callback: IntersectionObserverCallback) {
				super(callback);
				this.observe = (target) => callback([{ target, isIntersecting: true } as IntersectionObserverEntry], this);
			}
		};
		function render(reservedLanguages?: ReadonlySet<string>) {
			page.render(
				<article data-transcript-answer="final">
					<div data-transcript-markdown="">
						<Markdown text={markdown} />
					</div>
					<AnswerCodeBlocks markdown={markdown} reservedLanguages={reservedLanguages} />
				</article>,
			);
		}
		const portals = () =>
			Array.from(document.querySelectorAll("[data-code-snippet]"), (el) =>
				el.querySelector("[data-hermes-code]")?.getAttribute("data-hermes-code"),
			);
		const original = ["pair", undefined, "code", "code", undefined, undefined, undefined];
		const expectPortals = (expected: (string | undefined)[]) =>
			waitFor(() => assert.deepEqual(portals(), expected), { timeout: 3000 });
		render();
		await expectPortals(original);
		assert.equal(document.querySelectorAll("[data-hermes-paired]").length, 3);
		render(new Set(["new-plot"]));
		await expectPortals([undefined, undefined, undefined, "code", undefined, undefined, undefined]);
		assert.equal(document.querySelectorAll("[data-hermes-paired]").length, 0);
		render(new Set());
		await expectPortals(original);
		assert.deepEqual(page.errors, []);
	} finally {
		await page.close(context);
	}
});
