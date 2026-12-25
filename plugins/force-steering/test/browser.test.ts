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
	callAnswer,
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

for (const mode of ["streaming", "tool", "shortcut", "immediate", "delayed"])
	it(
		`interrupts ${mode} and delivers the original steer once without touching a new draft`,
		{ skip: BROWSER_SKIP },
		async (t) => {
			// A temporary copy of the test provider echoes the actual last model input on turn two.
			const providerDir = await mkdtemp(join(tmpdir(), "steering-echo-"));
			t.after(() => rm(providerDir, { recursive: true, force: true }));
			await cp(TEST_MODEL_PROVIDER, providerDir, { recursive: true });
			const worker = join(providerDir, "worker.ts");
			const source = await readFile(worker, "utf8");
			assert.ok(source.includes("faux.setResponses([answerOf("));
			await writeFile(
				worker,
				source
					.replace("fauxProvider({ provider:", "fauxProvider({ tokensPerSecond: 50, provider:")
					.replace(
						"faux.setResponses([answerOf(",
						`faux.setResponses([answerOf(JSON.stringify(context.messages.at(-1)).includes("List the changes") ? "The latest release adds dark mode, keyboard shortcuts and faster search. ".repeat(80) : JSON.stringify(context.messages).includes("Focus on dark mode") ? "~~~json\\n" + JSON.stringify(context.messages.at(-1)) + "\\n~~~" : `,
					),
			);
			const fixture = await mkdtemp(join(tmpdir(), "steering-plugin-"));
			t.after(() => rm(fixture, { recursive: true, force: true }));
			await cp(join(import.meta.dirname, ".."), fixture, {
				recursive: true,
				filter: (path) => !path.endsWith("/node_modules") && !path.endsWith("/.git"),
			});
			const page = await openPage(
				{
					plugins: [fixture],
					shipped: [providerDir],
					as: async (server, ctx) => {
						// Use a synthetic name instead of the test machine’s login in screenshots.
						const account = await owner(server, ctx);
						const name = "Alex";
						await (await thingsStore(server.host, ctx)).renamePerson({ person: account.person, name }, ctx);
						return { ...account, name };
					},
					viewport: DESKTOP,
					colorScheme: "dark",
				},
				context,
			);
			const { browser: b, server, as: by } = page;
			try {
				await b.call("Emulation.setUserAgentOverride", {
					userAgent: await b.evaluate<string>("navigator.userAgent"),
					acceptLanguage: "en-US,en",
				});
				const workspace = await server.host.root(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx), context);
				const releaseNotes = [
					"The new release makes it easier to work at night. Dark mode now follows your system preferences, and you can switch themes at any time.",
					"## Keyboard shortcuts",
					"Find any action in the command palette and assign a shortcut that fits your workflow. Your choices follow you across devices.",
					"## Search",
					"Find a conversation by title or search within a project. Search results now include a preview of each matching message.",
				]
					.join("\n\n")
					.repeat(18);
				const provider = await testModelProvider(
					server,
					{
						workspace,
						by,
						script: [
							mode !== "tool" ? releaseNotes : callAnswer("bash", { command: "sleep 40" }),
							mode === "streaming" ? releaseNotes : "Too late",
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
									name: "Steering",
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
				if (["immediate", "delayed", "tool"].includes(mode)) {
					await page.open(`${path}&modal=pi.chrome.me/preferences`);
					const pref = '[data-preference-choice="satochiche.steering.timing"]';
					await b.wait(`document.querySelector('${pref}')?.innerText.includes('Manual')`);
					await b.click(pref);
					const seconds = mode === "delayed" ? 10 : 0;
					await b.wait(`document.querySelector('[data-pick-option="${seconds}"]')`);
					await b.settled(`[data-pick-option="${seconds}"]`);
					await b.screenshot(join(SHOTS, `settings-${mode}.png`));
					await b.click(`[data-pick-option="${seconds}"]`);
					await b.wait(
						`document.querySelector('${pref}')?.innerText.includes('${seconds ? "After 10 s" : "Immediately"}')`,
					);
					if (mode === "delayed") {
						await b.click('[data-preference-choice="pi.chrome.language"]');
						await b.click('[data-pick-option="fr"]');
						await b.wait(`document.querySelector('${pref}')?.innerText.includes('Après 10 s')`);
					}
				}
				await page.open(path);
				const stopped = '[data-transcript-marker="stopped"]';
				const forced = "[data-steering-forced]";
				if (mode === "streaming") {
					await b.type("[data-message]", "List the changes");
					await b.click("[data-composer-send]");
					await b.wait(`document.body.innerText.includes('The latest release')`);
					await b.click("[data-composer-stop]");
					await b.wait(`document.querySelector('${stopped}')`);
					assert.equal(await b.text(stopped), "Stopped");
				}
				await b.type(
					"[data-message]",
					mode === "tool" ? "Wait 40 seconds before drafting the release notes" : "Draft the release notes",
				);
				await b.click("[data-composer-send]");
				await b.wait(`document.body.innerText.includes('${mode !== "tool" ? "The new release" : "sleep 40"}')`);
				const button = "[data-force-steering]";
				const visible = `document.querySelector('${button}')`;
				assert.equal(await b.evaluate(`!!${visible}`), false);
				if (mode === "tool") {
					await b.type("[data-message]", "Keep it short");
					await b.click("[data-composer-send]");
					await b.wait(`document.querySelector('[data-steering-notice]')`);
				}
				await b.type("[data-message]", "Focus on dark mode");
				const sent = Date.now();
				if (mode === "shortcut") {
					for (const type of ["keyDown", "keyUp"])
						await b.call("Input.dispatchKeyEvent", {
							type,
							modifiers: 3,
							key: "Enter",
							code: "Enter",
							windowsVirtualKeyCode: 13,
						});
				} else await b.click("[data-composer-send]");
				let start = sent;
				if (mode === "tool" || mode === "streaming") {
					const inline = `[data-row-key^="q:"] [data-transcript-actions] > ${button}`;
					await b.wait(`document.querySelector('${inline}')`);
					assert.equal(await b.evaluate(`document.querySelectorAll('${button}').length`), 1);
					if (mode === "tool") {
						await b.wait(`document.querySelector('[data-force-count]')?.innerText === '2'`);
						await b.wait(`document.querySelector('[data-steering-notice]')`);
						assert.match(await b.text("[data-steering-notice]"), /Automatic steering paused/);
						assert.match(
							(await b.evaluate(`${visible}.getAttribute('aria-description')`)) as string,
							/Running: bash/,
						);
					}
					assert.equal(
						await b.evaluate(`${visible}.getAttribute('aria-label')`),
						mode === "tool" ? "Force all 2 messages" : "Force now",
					);
					assert.equal(
						await b.evaluate(`${visible}.parentElement.querySelectorAll('[data-transcript-action]').length`),
						2,
					);
					assert.equal(
						await b.evaluate(
							`${visible}.getBoundingClientRect().x < ${visible}.parentElement.querySelector('[data-transcript-action="edit"]').getBoundingClientRect().x`,
						),
						true,
					);
					await b.type("[data-message]", "Add a link to the guide");
					await b.screenshot(join(SHOTS, `steering-${mode}-desktop.png`));
					await b.size(PHONE);
					await b.colorScheme("light");
					await b.settled(inline);
					await b.screenshot(join(SHOTS, `steering-${mode}-phone.png`));
					if (mode === "streaming") {
						await b.size(DESKTOP);
						await b.wait(`document.querySelector('${inline}')`);
						// Simulate a host version without the message toolbar and then a remount.
						await b.evaluate(`(() => {
							const bar = ${visible}.parentElement;
							const parent = bar.parentElement;
							window.restoreToolbar = () => parent.appendChild(bar);
							bar.remove();
						})()`);
						await b.wait(`document.querySelector('[data-composer-below] ${button}')`);
						assert.equal(await b.text(button), "Force now");
						await b.evaluate(`void window.restoreToolbar()`);
						await b.wait(`document.querySelector('${inline}')`);
						assert.equal(await b.evaluate(`document.querySelectorAll('${button}').length`), 1);
						await b.evaluate(`(() => {
							const el = ${visible};
							const observer = new MutationObserver(() => {
								if (el.disabled && el.getAttribute('aria-busy') === 'true' && el.querySelector('span') && !el.querySelector('svg')) {
									window.sawSpinner = true;
									observer.disconnect();
								}
							});
							observer.observe(el,{attributes:true,childList:true});
						})()`);
					}
					start = Date.now();
					await b.click(inline);
					if (mode === "tool") {
						const sheet = "[data-steering-confirm]";
						await b.wait(`document.querySelector('${sheet}')?.innerText.includes('bash')`);
						assert.match(await b.text(sheet), /Interrupt the current task/);
						await b.settled("[data-things-confirm-go]");
						await b.screenshot(join(SHOTS, "confirm.png"));
						await b.click("[data-things-confirm-cancel]");
						await b.wait(`!document.querySelector('${sheet}')`);
						await b.click(inline);
						await b.click("[data-things-confirm-go]");
					}
				} else await b.type("[data-message]", "Add a link to the guide");
				// An inner content block also ends with a closing brace while the model is streaming.
				const answer = 'article[data-transcript-answer="final"] [data-transcript-markdown] pre code';
				await b.wait(`document.querySelector('${answer}')`);
				if (mode === "delayed") assert.ok(Date.now() - sent >= 10000);
				assert.ok(Date.now() - start < (mode === "delayed" ? 20000 : 10000));
				const code = await b.text(answer);
				assert.equal(JSON.parse(code).role, "user");
				assert.equal(code.split("Focus on dark mode").length, 2);
				assert.equal(await b.evaluate(`!!${visible}`), false);
				assert.match(await b.text("[data-message]"), /Add a link to the guide/);
				assert.equal(
					await b.evaluate(`document.querySelectorAll('[data-transcript-user]').length`),
					mode === "streaming" || mode === "tool" ? 3 : 2,
				);
				if (mode === "streaming") {
					assert.equal(await b.evaluate("window.sawSpinner"), true);
					const labels = `Array.from(document.querySelectorAll('${stopped}'), el => el.innerText.trim())`;
					await b.screenshot(join(SHOTS, "steering-markers.png"));
					assert.deepEqual(await b.evaluate(labels), ["Stopped", "Forced steering"]);
					await b.reload();
					await b.wait(`document.querySelector('${forced}')`);
					assert.deepEqual(await b.evaluate(labels), ["Stopped", "Forced steering"]);
					await b.size(PHONE);
					await b.screenshot(join(SHOTS, "steering-markers-phone.png"));
				}
			} catch (error) {
				console.error((await b.text("body")).slice(-1000));
				throw error;
			} finally {
				await page.close(context);
			}
		},
	);
