import assert from "node:assert/strict";
import { cp, mkdtemp, rm } from "node:fs/promises";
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
	TEST_MODEL_PROVIDER,
	testModelProvider,
} from "@earendil-works/pi-roam/v1/testing";

it(
	"animates only the current session’s favicon and restores it on navigation and completion",
	{ skip: BROWSER_SKIP },
	async (t) => {
		const fixture = await mkdtemp(join(tmpdir(), "session-activity-"));
		t.after(() => rm(fixture, { recursive: true, force: true }));
		await cp(join(import.meta.dirname, ".."), fixture, {
			recursive: true,
			filter: (path) => !path.endsWith("/node_modules"),
		});
		const page = await openPage(
			{ plugins: [fixture], shipped: [TEST_MODEL_PROVIDER], as: owner, viewport: DESKTOP, colorScheme: "dark" },
			context,
		);
		t.after(() => page.close(context));
		const { browser: b, server, as: by } = page;
		const workspace = await server.host.root(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx), context);
		const provider = await testModelProvider(
			server,
			{ workspace, by, script: [callAnswer("bash", { command: "sleep 5" }), "Terminé."] },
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
							name: "Activité",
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
		await page.open(`/w/${workspace}/${session}?app=pi.coding.app`);
		const icon = `document.head.querySelector('link[rel="icon"]')`;
		const animated = `${icon}?.href.startsWith('data:image/png')`;
		await b.type("[data-message]", "Teste la session.");
		const original = await b.evaluate(`${icon}.outerHTML`);
		assert.equal(await b.evaluate(animated), false);
		await b.click("[data-composer-send]");
		await b.wait(animated);
		const first = await b.evaluate(`${icon}.href`);
		await b.wait(`${animated} && ${icon}.href !== ${JSON.stringify(first)}`);
		assert.equal(
			await b.evaluate(`!!document.querySelector('[data-composer-field] [data-session-activity]')`),
			false,
		);
		await b.click("[data-coding-new]");
		await b.wait(`${icon}?.outerHTML === ${JSON.stringify(original)}`);
		await b.evaluate("history.back()");
		await b.wait(animated);
		await b.wait(
			`document.body.innerText.includes('Terminé.') && ${icon}?.outerHTML === ${JSON.stringify(original)}`,
		);
	},
);
