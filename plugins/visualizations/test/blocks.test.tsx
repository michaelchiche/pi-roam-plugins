import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { Markdown } from "@earendil-works/elanor-markdown/react";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { type PageStandIns, pageStandIns } from "@earendil-works/pi-roam/v1/testing/page";
import { hasVisuals, targets } from "../blocks.ts";
import { VisualAnswerFoot } from "../inline.tsx";

const languages = new Set(["d2", "flint"]);
let page: PageStandIns;
beforeEach(async () => {
	page = await pageStandIns({ builtIns: ["things", "transcript", "mentions", "preferences"] }, context);
});
afterEach(() => page.close(context));

function answer(markdown: string) {
	page.render(
		<article data-transcript-answer="final">
			<div data-transcript-markdown="">
				<Markdown text={markdown} />
			</div>
		</article>,
	);
	return page.screen.findByRole("article");
}

it("matches only closed D2 and Flint blocks, including nested quotes, not prose or fenced examples", async () => {
	const markdown = [
		"Du texte avec `d2` et `flint`.",
		"````markdown\n```d2\nx -> y\n```\n````",
		"> ~~~D2\n> x -> y\n> ~~~",
		"```flint\n{}\n```",
		"```d2\nx -> a",
	].join("\n\n");
	const result = targets(markdown, await answer(markdown), languages);
	assert.deepEqual(
		result.map((x) => [x.language, x.source]),
		[
			["d2", "x -> y"],
			["flint", "{}"],
		],
	);
});
it("matches equal text by occurrence and fails closed on ambiguous host markup", async () => {
	const markdown = "```text\na -> b\n```\n\n```d2\na -> b\n```";
	const article = await answer(markdown);
	const slots = targets(markdown, article, languages);
	assert.equal(slots.length, 1);
	assert.equal(slots[0].host, article.querySelectorAll("[data-code-snippet]")[1]);
	assert.deepEqual(targets("```d2\na -> b\n```", article, languages), []);
});

it("keeps the built-in footer and native source without a renderer", async () => {
	const markdown = "```flint\n{bad}\n```";
	page.render(
		<article data-transcript-answer="final">
			<div data-transcript-markdown="">
				<Markdown text={markdown} />
			</div>
			<VisualAnswerFoot
				arrived={false}
				answer={{ key: "qa", markdown }}
				time={null}
				quote={null}
				copy={null}
				quoteButton={null}
				timeNode={null}
				BuiltIn={() => <span>Pied de réponse</span>}
			/>
		</article>,
	);
	await page.screen.findByText("Pied de réponse");
	assert.equal(page.screen.getByRole("article").querySelector("pre code")?.textContent, "{bad}");
	assert.equal(page.screen.getByRole("article").querySelector("[data-satochiche-visual]"), null);
});
it("limits only registered languages and accepts new renderers without core changes", async () => {
	const markdown = [...Array(13).fill("```flint\n{}\n```"), ...Array(15).fill("~~~CUSTOM\n{}\n~~~")].join("\n\n");
	const enabled = new Set(["custom"]);
	assert.equal(hasVisuals(markdown, enabled), true);
	assert.equal(hasVisuals(markdown, new Set(["d2"])), false);
	const result = targets(markdown, await answer(markdown), enabled);
	assert.equal(result.length, 12);
	assert.equal(result[0].index, 13);
	assert.ok(result.every((x) => x.language === "custom"));
});
