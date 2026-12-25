import assert from "node:assert/strict";
import { copyFile, mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context, until, withAbortSignal } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import {
	ids,
	owner,
	person,
	TEST_MODEL_PROVIDER,
	testModelProvider,
	testServer,
} from "@earendil-works/pi-roam/v1/testing";
import { Automations } from "../contract.ts";
import type { Data } from "../model.ts";

const read = (s: string): Data => JSON.parse(s);
it("owner launches a private workflow, approves the next step and gets the second answer", async () => {
	const folder = await mkdtemp(join(tmpdir(), "automations-"));
	// Do not nest the test plugin around the built-in plugins in its node_modules.
	const root = join(import.meta.dirname, "..");
	const fixture = await mkdtemp(join(root, "node_modules", "automation-test-"));
	for (const name of await readdir(root))
		if (/\.(ts|tsx|css|json)$/.test(name)) await copyFile(join(root, name), join(fixture, name));
	let server = await testServer({ plugins: [fixture, TEST_MODEL_PROVIDER] }, context);
	try {
		const by = await owner(server, context);
		const guest = await person(server, { name: "Guest" }, context);
		const guestClient = await server.client(guest, context);
		await assert.rejects(
			guestClient.root(async (ctx) => {
				await ctx.get(Automations, {});
			}, context),
		);
		const project = await server.host.root(async (ctx) => {
			const things = await ctx.get(Things, {});
			const pi = await things.pi({}, ctx);
			return (
				await makeWorkspace(
					things,
					Project,
					{
						workspace: pi,
						name: "Demo",
						input: { folder: ids.folder(folder) },
						by: { kind: "person", person: by.person },
					},
					ctx,
				)
			).workspace;
		}, context);
		const provider = await testModelProvider(server, { workspace: project, by, script: ["HELLO", "WORLD"] }, context);
		const client = await server.client(by, context);
		const checkpoint = await client.root(
			async (ctx) => {
				const board = await ctx.get(Automations, {});
				const first = { prompt: "Say {{name}}", retries: 0, condition: "", approval: false };
				assert.equal(
					await board.act(
						{
							kind: "saveRun",
							params: { name: "hello" },
							flow: {
								id: "",
								name: "Test",
								project,
								cron: "",
								zone: "UTC",
								enabled: false,
								model: `${provider}/faux-1`,
								steps: [first, { ...first, prompt: "After {{previous}}", condition: "HELLO", approval: true }],
							},
						},
						ctx,
					),
					"",
				);
				async function paused() {
					return read(
						await until(
							board.snapshot,
							(s) => ["waiting", "failed", "done"].includes(read(s).runs[0]?.status),
							ctx,
						),
					).runs[0];
				}
				const wait = await paused();
				assert.equal(wait.status, "waiting", JSON.stringify(wait));
				assert.equal(wait.output, "HELLO");
				assert.ok(wait.session);
				const edited = { ...wait.flow, name: "Nouveau titre" };
				assert.equal(await board.act({ kind: "save", flow: edited }, ctx), "");
				assert.match(await board.act({ kind: "save", flow: wait.flow }, ctx), /edited elsewhere/);
				return wait;
			},
			withAbortSignal(AbortSignal.timeout(45000), context),
		);
		// This is a throwaway test server, never the active Pi.
		server = await server.restart(context);
		const resumed = await server.client(by, context);
		await resumed.root(
			async (ctx) => {
				const board = await ctx.get(Automations, {});
				const wait = read(board.snapshot.value).runs[0];
				assert.deepEqual(wait, checkpoint);
				assert.equal(await board.act({ kind: "approve", id: wait.id, index: wait.index }, ctx), "");
				const end = read(await until(board.snapshot, (s) => !!read(s).runs[0].end, ctx)).runs[0];
				assert.equal(end.status, "done", JSON.stringify(end));
				assert.equal(end.output, "WORLD");
				assert.equal(end.session, wait.session);
			},
			withAbortSignal(AbortSignal.timeout(45000), context),
		);
	} finally {
		await server.close(context);
		await rm(fixture, { recursive: true, force: true });
		await rm(folder, { recursive: true, force: true });
	}
});
