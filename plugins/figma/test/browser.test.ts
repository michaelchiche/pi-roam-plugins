import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { join } from "node:path";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { Things } from "@earendil-works/pi-roam/v1/server";
import { BROWSER_SKIP, DESKTOP, openPage, owner, PHONE, SHOTS } from "@earendil-works/pi-roam/v1/testing";
import { figmaFixture } from "./fixture.ts";

it(
	"shows the registration refusal, a clean retry and no callback field after cancellation",
	{ skip: BROWSER_SKIP },
	async (t) => {
		let refused = true;
		const fake = createServer((_req, res) => {
			if (refused) return res.writeHead(403).end("private-error");
			res.end(JSON.stringify({ client_id: "test-client", client_secret: "test-secret" }));
		});
		fake.listen(0, "127.0.0.1");
		await once(fake, "listening");
		t.after(() => {
			fake.closeAllConnections();
			fake.close();
		});
		const address = fake.address();
		assert.ok(address && typeof address === "object");
		const fixture = await figmaFixture(t, `http://127.0.0.1:${address.port}`);
		const page = await openPage({ plugins: [fixture], as: owner, viewport: DESKTOP, colorScheme: "dark" }, context);
		const { server, browser: b } = page;
		try {
			const pi = await server.host.root(async (c) => (await c.get(Things, {})).pi({}, c), context);
			await page.open(`/w/${pi}?modal=pi.chrome.me/figma`);
			const pane = '[data-testid="figma-mcp-settings"]';
			await b.wait(`document.querySelector('${pane} button')`);
			await b.click(`${pane} button`);
			await b.wait(`document.querySelector('${pane}').innerText.includes('HTTP 403')`);
			assert.doesNotMatch(await b.text(pane), /private-error/);
			await b.settled(pane);
			await b.screenshot(join(SHOTS, "figma-desktop.png"));
			refused = false;
			await b.click(`${pane} button`);
			await b.wait(`document.querySelector('${pane} input')`);
			assert.doesNotMatch(await b.text(pane), /HTTP 403/);
			await b.size(PHONE);
			await b.colorScheme("light");
			await b.settled(pane);
			await b.screenshot(join(SHOTS, "figma-phone.png"));
			assert.equal(
				await b.evaluate(
					`(()=>{const el=document.querySelector('${pane}');return el.scrollWidth<=el.clientWidth+1 && el.getBoundingClientRect().right<=innerWidth})()`,
				),
				true,
			);
			await b.click(`${pane} button:nth-child(2)`);
			await b.wait(`!document.querySelector('${pane} input')`);
			assert.doesNotMatch(await b.text(pane), /attente|HTTP 403/);
			assert.deepEqual(server.errors, []);
		} finally {
			await page.close(context);
		}
	},
);
