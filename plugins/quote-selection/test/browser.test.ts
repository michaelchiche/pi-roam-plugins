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
				`faux.setResponses([answerOf(answered || JSON.stringify(context.messages.at(-1)).includes("Autre idée.") ? "~~~json\\n" + JSON.stringify(context.messages.at(-1)) + "\\n~~~" : `,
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
				{ workspace, by, script: ["Avant. Voici **le passage** à vérifier. Après.\n\nAutre paragraphe."] },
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
								name: "Citations",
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
			await b.type("[data-message]", "Réponds au test.");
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
			await select("[data-transcript-user]");
			assert.equal(await b.evaluate(`!!${visible}`), false);
			await select("[data-transcript-markdown] strong");
			await b.wait(visible);
			await b.screenshot(join(SHOTS, "cite-desktop.png"));
			await b.escape();
			await b.wait(`!${visible}`);
			await b.type("[data-message]", "Brouillon.");
			await select("[data-transcript-markdown] strong");
			await b.wait(visible);
			await b.click(button);
			await b.wait(`document.querySelector('[data-message] [data-chip-kind=quote]')`);
			assert.match(await b.text("[data-message]"), /Brouillon\./);
			assert.equal(await b.evaluate(`document.activeElement.matches('[data-message]')`), true);
			assert.equal(await b.evaluate(`document.querySelectorAll('[data-transcript-user]').length`), 1);
			await b.call("Input.insertText", { text: "Précise ce point." });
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
					"Brouillon.\n\n> Extrait de la réponse de l’assistant (contexte uniquement) :\n> le passage\n\nPrécise ce point.",
				),
				raw,
			);
			assert.doesNotMatch(raw, /Avant\.|Après\.|Autre paragraphe/);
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
			await b.call("Input.insertText", { text: "Garder ce brouillon." });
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
			assert.match(await b.text("[data-message]"), /Garder ce brouillon/);
			for (const include of [false, true]) {
				if (include) await b.size(DESKTOP);
				await openSheet();
				if (include) {
					await b.click("[data-quote-context]");
					await b.wait(`document.querySelector('[data-quote-preview]')`);
					const preview = await b.text("[data-quote-preview]");
					assert.match(preview, /Moi : Réponds au test/);
					assert.match(preview, /Pi : Avant/);
					assert.doesNotMatch(preview, /Précise|Garder ce brouillon/);
					await b.screenshot(join(SHOTS, "discussion-desktop.png"));
				}
				await b.wait(`document.querySelector('[data-quote-create]:enabled')`);
				await b.click("[data-quote-create]");
				await b.wait(
					`!location.pathname.includes('${session}') && !document.querySelector('[data-transcript-user]') && document.querySelectorAll('[data-message] [data-chip-kind=quote]').length === ${include ? 2 : 1}`,
				);
				assert.equal(await b.evaluate(`document.querySelectorAll('[data-transcript-user]').length`), 0);
				assert.doesNotMatch(await b.text("[data-message]"), /Garder ce brouillon/);
				assert.equal(await b.evaluate(`document.activeElement.matches('[data-message]')`), true);
				await b.call("Input.insertText", { text: "Autre idée." });
				await b.screenshot(join(SHOTS, `discussion-draft-${include}.png`));
				await b.click("[data-composer-send]");
				await b.wait(`document.querySelector('${code}')`);
				const next = JSON.stringify(JSON.parse(await b.text(code)).content);
				assert.match(next, /> le passage/);
				assert.match(next, /Autre idée/);
				assert.doesNotMatch(next, /Précise|Garder ce brouillon/);
				assert.equal(next.includes("Avant."), include);
				assert.equal(next.includes("Réponds au test."), include);
				await b.back();
				await b.wait(
					`location.pathname.includes('${session}') && document.querySelector('[data-message]')?.textContent.includes('Garder ce brouillon')`,
				);
				assert.equal(await b.evaluate(`document.querySelectorAll('[data-transcript-user]').length`), 2);
				assert.equal(
					await b.evaluate(`document.querySelectorAll('[data-message] [data-chip-kind=quote]').length`),
					1,
				);
			}
		} finally {
			await page.close(context);
		}
	},
);
