import assert from "node:assert/strict";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as ctx } from "@earendil-works/pi-roam/v1";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	BROWSER_SKIP,
	DESKTOP,
	openPage,
	owner,
	PHONE,
	SHOTS,
	TEST_MODEL_PROVIDER,
	testModelProvider,
} from "@earendil-works/pi-roam/v1/testing";

it(
	"resumes the saved session from Home and defers and completes from Inbox without a decision",
	{ skip: BROWSER_SKIP },
	async (t) => {
		const temp = await mkdtemp(join(tmpdir(), "followup-"));
		t.after(() => rm(temp, { force: true, recursive: true }));
		const plugins = [];
		for (const name of ["followup", "home-dashboard", "inbox"]) {
			const path = join(temp, name);
			plugins.push(path);
			await cp(join(import.meta.dirname, "../..", name), path, {
				recursive: true,
				filter: (file) => !file.endsWith("/node_modules") && !file.endsWith("/test"),
			});
		}
		const page = await openPage({ plugins, as: owner, shipped: [TEST_MODEL_PROVIDER], viewport: DESKTOP }, ctx);
		t.after(() => page.close(ctx));
		const { server, browser: b, as: by } = page;
		const pi = await server.host.root(async (c) => (await c.get(Things, {})).pi({}, c), ctx);
		await testModelProvider(server, { workspace: pi, by, name: "Local" }, ctx);
		const session = await server.host.root(
			async (c) =>
				(
					await makeWorkspace(
						await c.get(Things, {}),
						SessionWorkspace,
						{
							workspace: pi,
							by: { kind: "person", person: by.person },
							name: "Release notes",
							input: { model: null },
						},
						c,
					)
				).workspace,
			ctx,
		);
		const path = `/w/${pi}/${session}`;
		const panel = `${path}/-/~side/satochiche.followup.panel?app=pi.coding.app`;
		const wait = (selector: string) => b.wait(`!!document.querySelector('${selector}')`);
		await page.open(panel);
		await wait("[data-followup-editor] button");
		await b.click("[data-followup-editor] button");
		await b.type("[data-followup-editor] input", "Check mobile playback");
		await b.enter();
		await wait("[data-followup-item] a");
		await page.open("/?app=pi.home.app");
		await wait('[data-followup-list="home"] a');
		await b.screenshot(join(SHOTS, "followup-home.png"));
		await b.click('[data-followup-list="home"] a');
		await b.wait(`location.pathname.endsWith(${JSON.stringify(path)})`);
		await page.open(`/w/${pi}?app=pi.coding.app`);
		await wait("[data-satochiche-inbox-open]");
		await b.click("[data-satochiche-inbox-open]");
		await wait('[data-followup-list="inbox"] a');
		await b.size(PHONE);
		await b.colorScheme("dark");
		await b.wait(`document.querySelector('[data-followup-list="inbox"]').clientWidth>0`);
		await b.screenshot(join(SHOTS, "followup-inbox.png"));
		assert.ok(await b.evaluate(`document.body.scrollWidth <= innerWidth+1`));
		await b.click("[data-followup-item] button[title]");
		await wait("[data-followup-list] summary");
		await b.click("[data-followup-list] summary");
		await wait("details [data-followup-item]");
		await b.click("details [data-followup-item] button[title]");
		await b.wait(`!document.querySelector('[data-followup-list] summary')`);
		await b.click("[data-followup-item] button:last-child");
		await wait("[data-followup-list] output");
		await b.click("[data-followup-list] output + button");
		await wait("[data-followup-item]");
		await b.click("[data-followup-item] button:last-child");
		await wait("[data-followup-list] output");
		await page.open(panel);
		await wait("[data-followup-editor] button");
		assert.equal(await b.evaluate(`!!document.querySelector('[data-followup-item]')`), false);
		assert.deepEqual(b.errors, []);
	},
);
