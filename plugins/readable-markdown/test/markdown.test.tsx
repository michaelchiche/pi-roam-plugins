import assert from "node:assert/strict";
import { it } from "node:test";
import { Markdown } from "@earendil-works/elanor-markdown/react";
import { Message } from "@earendil-works/elanor-react";
import { closePage, componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import { waitFor } from "@testing-library/dom";

it("styles real Elanor Markdown without touching other headings and releases the page stylesheet", async () => {
	const page = await componentPage({});
	try {
		page.render(
			<>
				<h2>Interface</h2>
				<Markdown text={"## Rapport\n\n| Valeur |\n| --- |\n| A |\n| B |"} />
			</>,
		);
		const title = await page.screen.findByRole("heading", { name: "Rapport" });
		// CSS modules replace the old inline style. No page-owned style may leak across cases.
		assert.equal(document.querySelector("style[data-readable-markdown]"), null);
		assert.equal(window.getComputedStyle(title).fontWeight, "600");
		assert.notEqual(window.getComputedStyle(page.screen.getByText("Interface")).fontWeight, "600");
		assert.equal(window.getComputedStyle(page.screen.getByRole("columnheader")).fontWeight, "650");
		assert.deepEqual(page.errors, []);
	} finally {
		await closePage();
	}
	assert.equal(document.querySelector("style[data-readable-markdown]"), null);
});

function Bubble({ text, sender = "own", pending = false }: { text: string; sender?: string; pending?: boolean }) {
	return (
		<Message.Root data-transcript-user={sender} pending={pending}>
			<Message.Bubble>
				<Message.Text>
					<p>{text}</p>
				</Message.Text>
			</Message.Bubble>
		</Message.Root>
	);
}

it("keeps plain text, pending sends, custom bodies, native quotes and interactive mentions intact", async () => {
	const page = await componentPage({});
	page.render(
		<>
			<Bubble text={"Bonjour   à tous\nA_B_C"} />
			<Bubble text="**En attente**" pending />
			<Bubble text="**Pas un message**" sender="plugin" />
			<Bubble text={`**long**${"a".repeat(64000)}`} />
			<div data-transcript-drawn="">
				<Bubble text="**Carte**" />
			</div>
			<Message.Root data-transcript-user="person">
				<Message.Bubble>
					<Message.Text>
						<p>**Avant**</p>
						<Message.Quote data-transcript-quoted="">Extrait</Message.Quote>
						<p>
							<button type="button" data-mention-copy="">
								@Alex
							</button>{" "}
							**Salut**
						</p>
						<p>*Après*</p>
					</Message.Text>
				</Message.Bubble>
			</Message.Root>
		</>,
	);
	await page.screen.findByText("Après");
	assert.equal(document.querySelectorAll("[data-sent-markdown]").length, 2);
	assert.equal(
		document.querySelector("[data-transcript-quoted]")?.previousElementSibling?.querySelector("strong")?.textContent,
		"Avant",
	);
	assert.ok(page.screen.getByRole("button", { name: "@Alex" }).checkVisibility());
	assert.ok(page.screen.getByText("**En attente**").checkVisibility());
	assert.ok(page.screen.getByText("**Carte**").checkVisibility());
});

it("updates reused bubbles, removes stale previews and restores the original on unmount", async () => {
	const page = await componentPage({});
	const text = "**Brouillon**";
	page.render(<Bubble text={text} pending />);
	const p = await page.screen.findByText(text);
	page.render(<Bubble text={text} />);
	await page.screen.findByText("Brouillon");
	assert.equal(p.checkVisibility(), false);
	page.render(<Bubble text="*Suite*" />);
	await page.screen.findByText("Suite");
	assert.equal(document.querySelectorAll("[data-sent-markdown]").length, 1);
	assert.equal(p.textContent, "*Suite*");
	page.render(<Bubble text="Normal" />);
	await waitFor(() => assert.ok(p.checkVisibility()));
	assert.equal(document.querySelector("[data-sent-markdown]"), null);
	page.render(<Bubble text={text} />);
	await page.screen.findByText("Brouillon");
	const body = p.parentElement;
	assert.ok(body);
	await closePage();
	assert.equal(body.querySelector("[data-sent-markdown]"), null);
	assert.equal(p.textContent, text);
});

it("renders tables, line breaks and code without loading external pictures, scripts or unsafe links", async () => {
	const page = await componentPage({ viewport: { width: 390, height: 844, phone: true }, colorScheme: "light" });
	const text = [
		"## Revue",
		"",
		"Une ligne",
		"Puis une autre",
		"",
		"| Fichier | État |",
		"| --- | --- |",
		`| ${"long".repeat(32)} | OK |`,
		"",
		"```js",
		'const literal = "**test**";',
		"```",
		"",
		"![Image](https://example.org/a.png) [unsafe](javascript:alert(1)) <script>alert(2)</script>",
	].join("\n");
	page.render(<Bubble text={text} sender="agent" />);
	await page.screen.findByRole("heading", { name: "Revue" });
	const rendered = document.querySelector<HTMLElement>("[data-sent-markdown]");
	assert.ok(rendered);
	assert.equal(rendered.querySelectorAll("th").length, 2);
	assert.ok(rendered.querySelector("br"));
	assert.ok(rendered.querySelector("pre")?.textContent?.includes("**test**"));
	assert.equal(rendered.querySelector('img,script,a[href^="javascript:"]'), null);
	assert.equal(page.screen.getByRole("link", { name: "Image" }).getAttribute("href"), "https://example.org/a.png");
	assert.ok(rendered.scrollWidth <= rendered.clientWidth);
});
