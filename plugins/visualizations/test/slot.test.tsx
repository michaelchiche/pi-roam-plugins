import assert from "node:assert/strict";
import { it } from "node:test";
import { Markdown } from "@earendil-works/elanor-markdown/react";
import { collect, defineFacet } from "@earendil-works/pi-roam/v1";
import { componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import { componentOf } from "@earendil-works/pi-roam/v1/web";
import { AnswerCodeBlocks } from "../code-slot.ts";
import { Renderers } from "../contract.web.ts";
import { VisualAnswerFoot } from "../inline.tsx";

it("reserves all registered languages for visuals, even beyond the preview limit", async () => {
	const markdown = [...Array(12).fill("```custom\n{}\n```"), "~~~New-Plot\n{}\n~~~", "```ts\n{}\n```"].join("\n\n");
	const engines = defineFacet((_host, self) => {
		collect(
			self,
			Renderers,
			["custom", "new-plot"].map((language) => ({
				language,
				label: language,
				title: language,
				filename: "test.json",
				kind: "chart",
				component: () => null,
			})),
		);
	});
	const page = await componentPage({
		builtIns: ["things", "transcript", "mentions", "preferences"],
		facets: [{ name: "test.engines", facet: engines }],
		components: [
			componentOf(AnswerCodeBlocks, ({ reservedLanguages }) => (
				<span data-reserved="">
					{Array.from(reservedLanguages ?? [])
						.sort()
						.join(",")}
				</span>
			)),
		],
	});
	page.render(
		<article data-transcript-answer="final">
			<div data-transcript-markdown="">
				<Markdown text={markdown} />
			</div>
			<VisualAnswerFoot
				arrived={false}
				answer={{ key: "test", markdown }}
				time={null}
				quote={null}
				copy={null}
				quoteButton={null}
				timeNode={null}
				BuiltIn={() => null}
			/>
		</article>,
	);
	const article = await page.screen.findByRole("article");
	assert.equal(article.querySelectorAll("[data-satochiche-visual]").length, 12);
	assert.equal(article.querySelector("[data-reserved]")?.textContent, "custom,new-plot");
	assert.equal((await page.screen.findAllByText("Rendering…")).length, 12);
	page.setLanguage("fr");
	assert.equal((await page.screen.findAllByText("Rendu…")).length, 12);
	assert.deepEqual(page.errors, []);
});
