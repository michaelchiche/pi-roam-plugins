import assert from "node:assert/strict";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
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
	thingsStore,
} from "@earendil-works/pi-roam/v1/testing";

it(
	"quotes a selection in the right draft and verifies the message at the model boundary",
	{ skip: BROWSER_SKIP },
	async (t) => {
		// A temporary copy of the test provider echoes the actual last model input for each follow-up.
		const providerDir = await mkdtemp(join(tmpdir(), "quote-echo-"));
		t.after(() => rm(providerDir, { recursive: true, force: true }));
		await cp(TEST_MODEL_PROVIDER, providerDir, { recursive: true });
		const worker = join(providerDir, "worker.ts");
		const source = await readFile(worker, "utf8");
		assert.ok(source.includes("faux.setResponses([answerOf("));
		await writeFile(
			worker,
			source.replace(
				"faux.setResponses([answerOf(",
				`faux.setResponses([answerOf(answered || JSON.stringify(context.messages.at(-1)).includes("Try a different approach.") ? "~~~json\\n" + JSON.stringify(context.messages.at(-1)) + "\\n~~~" : `,
			),
		);
		const fixture = await mkdtemp(join(tmpdir(), "quote-plugin-"));
		t.after(() => rm(fixture, { recursive: true, force: true }));
		await cp(join(import.meta.dirname, ".."), fixture, {
			recursive: true,
			filter: (path) => !path.endsWith("/node_modules") && !path.endsWith("/.git"),
		});
		const page = await openPage(
			{
				plugins: [fixture],
				shipped: [providerDir],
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
				{
					workspace,
					by,
					script: [
						"Start with **a map of the trail** and a short route summary. Show the elevation gain next to the distance.\n\nSave the packing checklist for the next page.",
					],
				},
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
								name: "Hiking guide",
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
			// The original provider now belongs to the source alone. Its sibling must
			// use the parent's provider even though both offer a model named faux-1.
			const store = await thingsStore(server.host, context);
			await store.move({ thing: provider, from: workspace, workspace: session }, context);
			await testModelProvider(server, { workspace, by, name: "Parent" }, context);
			await page.open(`/w/${workspace}/${session}?app=pi.coding.app`);
			await b.type("[data-message]", "How should we open our hiking guide?");
			await b.click("[data-composer-send]");
			await b.wait(`document.querySelector('[data-transcript-answer-foot]')`);
			const button = "[data-quote-selection]";
			const visible = `document.querySelector('${button}')`;
			const twoFrames = () =>
				b.evaluate("new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true))))");
			const select = async (selector: string) => {
				await b.evaluate(
					`(()=>{const e=document.querySelector('${selector}');const range=document.createRange();range.selectNodeContents(e);const sel=getSelection();sel.removeAllRanges();sel.addRange(range);})()`,
				);
				await twoFrames();
			};
			const fork = "[data-transcript-quote] + [data-quote-continue]";
			await b.wait(`document.querySelector('${fork}')`);
			// Leaving without ever opening the sheet must not report an unused parent info subscription.
			await page.open(`/w/${workspace}/${session}?app=pi.coding.app`);
			await b.wait(`document.querySelector('${fork}')`);
			assert.deepEqual(b.errors, []);
			await b.evaluate(`document.querySelector('${fork}').focus()`);
			await b.enter();
			await b.wait("document.querySelector('[data-quote-sheet]')");
			await b.escape();
			await b.wait("!document.querySelector('[data-quote-sheet]')");
			await b.screenshot(join(SHOTS, "continue-desktop.png"));
			await select("[data-transcript-user]");
			assert.equal(await b.evaluate(`!!${visible}`), false);
			await select("[data-transcript-markdown] strong");
			await b.wait(visible);
			assert.equal(await b.text(button), "Quote");
			await b.screenshot(join(SHOTS, "cite-desktop.png"));
			// Check live locale changes on the same selection, then restore English for the captures.
			const language = async (locale: string, label: string) => {
				await b.evaluate(
					`Object.defineProperty(navigator, 'languages', { configurable: true, value: ['${locale}'] }); window.dispatchEvent(new Event('languagechange'))`,
				);
				await b.wait(`document.querySelector('${fork}').getAttribute('aria-label') === '${label}'`);
			};
			await language("fr-CA", "Continuer dans une nouvelle discussion");
			assert.equal(await b.text(button), "Citer");
			assert.equal(await b.text("[data-quote-discussion]"), "Nouvelle discussion");
			await language("en", "Continue in a new discussion");
			assert.equal(await b.text(button), "Quote");
			await b.escape();
			await b.wait(`!${visible}`);
			await b.type("[data-message]", "One detail.");
			await select("[data-transcript-markdown] strong");
			await b.wait(visible);
			await b.click(button);
			await b.wait(`document.querySelector('[data-message] [data-chip-kind=quote]')`);
			assert.match(await b.text("[data-message]"), /One detail\./);
			assert.equal(await b.evaluate(`document.activeElement.matches('[data-message]')`), true);
			assert.equal(await b.evaluate(`document.querySelectorAll('[data-transcript-user]').length`), 1);
			await b.call("Input.insertText", { text: "What should it show?" });
			await b.screenshot(join(SHOTS, "cite-draft.png"));
			await b.click("[data-composer-send]");
			const code = 'article[data-transcript-answer="final"] [data-transcript-markdown] pre code';
			await b.wait(`document.querySelector('${code}')`);
			const message = JSON.parse(await b.text(code));
			assert.equal(message.role, "user");
			const raw =
				typeof message.content === "string"
					? message.content
					: message.content.map((part: { text: string }) => part.text).join("");
			assert.ok(
				raw.endsWith(
					"One detail.\n\n> Excerpt from the assistant’s reply (context only):\n> a map of the trail\n\nWhat should it show?",
				),
				raw,
			);
			assert.doesNotMatch(raw, /Start with|elevation gain|packing checklist/);
			await b.size(PHONE);
			await b.colorScheme("light");
			await b.evaluate(
				`document.querySelector('[data-transcript-markdown] strong').scrollIntoView({block:'center'})`,
			);
			await twoFrames();
			await select("[data-transcript-markdown] strong");
			await b.wait(visible);
			await b.screenshot(join(SHOTS, "cite-phone.png"));
			await b.click(button);
			await b.wait(`document.querySelector('[data-message] [data-chip-kind=quote]')`);
			await b.call("Input.insertText", { text: "Keep this draft." });
			const openSheet = async () => {
				await select("[data-transcript-markdown] strong");
				await b.click("[data-quote-discussion]");
				await b.wait(`document.querySelector('[data-quote-sheet]')`);
				assert.equal(await b.evaluate(`!!document.querySelector('[data-quote-preview]')`), false);
			};
			await openSheet();
			await twoFrames();
			await b.screenshot(join(SHOTS, "discussion-phone.png"));
			await b.escape();
			await b.wait(`!document.querySelector('[data-quote-sheet]')`);
			assert.match(await b.text("[data-message]"), /Keep this draft/);
			// Continue from the first of two replies, without selecting text.
			await language("fr", "Continuer dans une nouvelle discussion");
			await b.wait(`document.querySelectorAll('${fork}').length === 2`);
			await b.click(fork);
			await b.wait("document.querySelector('[data-quote-preview]')");
			assert.equal(await b.text("[data-quote-preview]"), "Moi : How should we open our hiking guide?");
			assert.match(await b.text("[data-quote-sheet] blockquote"), /Save the packing checklist/);
			await twoFrames();
			await b.screenshot(join(SHOTS, "continue-phone.png"));
			await b.click("[data-quote-context]");
			await b.wait("!document.querySelector('[data-quote-preview]')");
			await b.escape();
			await b.wait("!document.querySelector('[data-quote-sheet]')");
			assert.match(await b.text("[data-message]"), /Keep this draft/);
			await language("en", "Continue in a new discussion");
			await b.click(fork);
			await b.wait(
				"document.querySelector('[data-quote-preview]') && document.querySelector('[data-quote-create]:enabled')",
			);
			await b.click("[data-quote-create]");
			await b.wait(
				`!location.pathname.includes('${session}') && document.querySelectorAll('[data-message] [data-chip-kind=quote]').length === 2`,
			);
			assert.equal(await b.evaluate("document.querySelectorAll('[data-transcript-user]').length"), 0);
			await b.call("Input.insertText", { text: "Try a different approach." });
			await b.click("[data-composer-send]");
			await b.wait(`document.querySelector('${code}')`);
			const continued = JSON.stringify(JSON.parse(await b.text(code)).content);
			assert.match(
				continued,
				/How should we open our hiking guide\?.*Assistant’s reply.*Start with a map of the trail.*Save the packing checklist.*Try a different approach/,
			);
			assert.doesNotMatch(continued, /One detail|What should it show|Keep this draft/);
			await b.back();
			await b.wait(
				`location.pathname.includes('${session}') && document.querySelector('[data-message]')?.textContent.includes('Keep this draft') && document.querySelectorAll('${fork}').length === 2`,
			);
			for (const include of [false, true]) {
				if (include) await b.size(DESKTOP);
				await openSheet();
				if (include) {
					await b.click("[data-quote-context]");
					await b.wait(`document.querySelector('[data-quote-preview]')`);
					const preview = await b.text("[data-quote-preview]");
					assert.match(preview, /Me: How should we open our hiking guide\?/);
					assert.match(preview, /Pi: Start with \[quoted excerpt\]/);
					assert.doesNotMatch(preview, /What should it show|Keep this draft/);
					await b.screenshot(join(SHOTS, "discussion-desktop.png"));
				}
				await b.wait(`document.querySelector('[data-quote-create]:enabled')`);
				await b.click("[data-quote-create]");
				await b.wait(
					`!location.pathname.includes('${session}') && !document.querySelector('[data-transcript-user]') && document.querySelectorAll('[data-message] [data-chip-kind=quote]').length === ${include ? 2 : 1}`,
				);
				assert.equal(await b.evaluate(`document.querySelectorAll('[data-transcript-user]').length`), 0);
				assert.doesNotMatch(await b.text("[data-message]"), /Keep this draft/);
				assert.equal(await b.evaluate(`document.activeElement.matches('[data-message]')`), true);
				await b.call("Input.insertText", { text: "Try a different approach." });
				await b.screenshot(join(SHOTS, `discussion-draft-${include}.png`));
				await b.click("[data-composer-send]");
				await b.wait(`document.querySelector('${code}')`);
				const next = JSON.stringify(JSON.parse(await b.text(code)).content);
				assert.match(next, /> a map of the trail/);
				assert.match(next, /Try a different approach/);
				assert.doesNotMatch(next, /What should it show|Keep this draft/);
				assert.equal(next.includes("Start with"), include);
				assert.equal(next.includes("Conversation around the excerpt (context only):"), include);
				assert.equal(next.includes("How should we open our hiking guide?"), include);
				await b.back();
				await b.wait(
					`location.pathname.includes('${session}') && document.querySelector('[data-message]')?.textContent.includes('Keep this draft')`,
				);
				assert.equal(await b.evaluate(`document.querySelectorAll('[data-transcript-user]').length`), 2);
				assert.equal(
					await b.evaluate(`document.querySelectorAll('[data-message] [data-chip-kind=quote]').length`),
					1,
				);
			}
			assert.deepEqual(b.errors, []);
		} finally {
			await page.close(context);
		}
	},
);
