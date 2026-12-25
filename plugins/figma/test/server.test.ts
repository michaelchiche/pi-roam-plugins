import assert from "node:assert/strict";
import { once } from "node:events";
import { readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { join } from "node:path";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { ids, owner, person, refused, testServer } from "@earendil-works/pi-roam/v1/testing";
import { FigmaAuth, FigmaBackend, FigmaStatus } from "../contract.ts";
import { figmaFixture } from "./fixture.ts";

it("limits sign-in to owners, keeps worker status read-only and ignores an exchange completed after logout", async (t) => {
	let attempts = 0;
	let exchanges = 0;
	const inFlight = Promise.withResolvers<void>();
	const release = Promise.withResolvers<void>();
	const refreshing = Promise.withResolvers<void>();
	const refreshed = Promise.withResolvers<void>();
	let refreshes = 0;
	const fake = createServer(async (req, res) => {
		if (req.url === "/v1/oauth/mcp/register") {
			attempts++;
			if (attempts === 1) return res.writeHead(403).end("private-error");
			return res.end(JSON.stringify({ client_id: "test-client", client_secret: "test-secret" }));
		}
		if (req.url === "/v1/oauth/token") {
			let data = "";
			for await (const chunk of req) data += chunk;
			if (new URLSearchParams(data).get("grant_type") === "refresh_token") {
				refreshes++;
				refreshing.resolve();
				await refreshed.promise;
				return res.end(JSON.stringify({ access_token: "late-token", expires_in: 3600 }));
			}
			exchanges++;
			if (exchanges === 1) {
				inFlight.resolve();
				await release.promise;
			}
			return res.end(JSON.stringify({ access_token: "test-token", refresh_token: "test-refresh", expires_in: 10 }));
		}
		res.writeHead(404).end();
	});
	fake.listen(0, "127.0.0.1");
	await once(fake, "listening");
	t.after(() => {
		release.resolve();
		fake.closeAllConnections();
		fake.close();
	});
	const origin = fake.address();
	assert.ok(origin && typeof origin === "object");
	const fixture = await figmaFixture(t, `http://127.0.0.1:${origin.port}`);
	const server = await testServer({ plugins: [fixture] }, context);
	try {
		const admin = await server.client(await owner(server, context), context);
		const user = await server.client(await person(server, { name: "Max" }, context), context);
		const worker = await server.client({ kind: "worker", session: ids.session("figma") }, context);
		for (const client of [user, worker])
			await refused(
				client.root(async (c) => {
					await c.get(FigmaAuth, {});
				}, context),
			);
		const status = () => worker.root(async (c) => (await c.get(FigmaStatus, {})).statusNow({}, c), context);
		await admin.root(async (c) => {
			const auth = await c.get(FigmaAuth, {});
			await assert.rejects(auth.start({ clientName: "Ancien client" }, c));
			assert.equal(attempts, 0);
			await assert.rejects(auth.start({}, c));
			assert.equal(attempts, 1);
			assert.match((await auth.statusNow({}, c)).error, /Figma refused.*HTTP 403/);
			assert.doesNotMatch(JSON.stringify(await status()), /private-error/);
			async function start(language?: "en" | "fr") {
				const url = new URL((await auth.start({ language }, c)).authorizationUrl);
				const callback = new URL(url.searchParams.get("redirect_uri")!);
				callback.searchParams.set("state", url.searchParams.get("state")!);
				callback.searchParams.set("code", "fake-code");
				return callback.href;
			}
			const french = new URL(await start("fr"));
			french.searchParams.set("state", "not-the-right-state");
			const invalidFrench = await fetch(french);
			assert.equal(invalidFrench.status, 400);
			assert.match(await invalidFrench.text(), /ne correspond pas/);
			const first = await start();
			assert.equal((await status()).status, "pending");
			const invalidEnglish = new URL(first);
			invalidEnglish.searchParams.delete("code");
			assert.match(await (await fetch(invalidEnglish)).text(), /exactly one authorization code/);
			const delayed = auth.complete({ redirectUrl: first }, c);
			await Promise.race([inFlight.promise, delayed.then(() => assert.fail("premature completion"))]);
			await auth.logout({}, c);
			release.resolve();
			assert.equal((await delayed).ok, false);
			assert.deepEqual(await status(), { status: "signedOut", signedIn: false, error: "" });
			const second = await start();
			assert.equal((await auth.complete({ redirectUrl: first }, c)).ok, false);
			const invalid = new URL(second);
			invalid.port = "1";
			assert.equal((await auth.complete({ redirectUrl: invalid.href }, c)).ok, false);
			assert.equal(exchanges, 1);
			const results = await Promise.all([
				auth.complete({ redirectUrl: second }, c),
				auth.complete({ redirectUrl: second }, c),
			]);
			assert.ok(
				results.some((result) => result.ok),
				JSON.stringify(results),
			);
			assert.equal(exchanges, 2);
			assert.deepEqual(await status(), { status: "signedIn", signedIn: true, error: "" });
			const bearer = () =>
				server.host.root(async (ctx) => (await ctx.get(FigmaBackend, {})).bearerToken({}, ctx), context);
			const renewals = Promise.all([bearer(), bearer()]);
			await Promise.race([refreshing.promise, renewals.then(() => assert.fail("refresh skipped"))]);
			await auth.logout({}, c);
			refreshed.resolve();
			assert.deepEqual(await renewals, [null, null]);
			assert.equal(refreshes, 1);
			assert.equal(await bearer(), null);
			assert.equal((await status()).signedIn, false);
		}, context);
		assert.deepEqual(server.errors, []);
	} finally {
		refreshed.resolve();
		release.resolve();
		await server.close(context);
	}
});

it("does not load or silently rename a v1 registration with a different client identity", async (t) => {
	const fixture = await figmaFixture(t, "http://127.0.0.1:1");
	const path = join(fixture, "server.ts");
	const source = await readFile(path, "utf8");
	const saved = source.replace(
		'secretToken: "", serverThing: "", clientName: DEFAULT_CLIENT_NAME',
		'secretToken: "unused", serverThing: "old", clientName: "Ancienne application"',
	);
	assert.notEqual(saved, source);
	await writeFile(path, saved);
	const server = await testServer({ plugins: [fixture] }, context);
	try {
		await server.host.root(async (ctx) => {
			const backend = await ctx.get(FigmaBackend, {});
			assert.equal(await backend.bearerToken({}, ctx), null);
			const status = await backend.statusNow({}, ctx);
			assert.equal(status.signedIn, false);
			assert.match(status.error, /previous OAuth identity is disabled/);
		}, context);
		assert.deepEqual(server.errors, []);
	} finally {
		await server.close(context);
	}
});
