import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { BACKGROUND_CONTEXT as context, type RequestId } from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns } from "@earendil-works/pi-roam/v1/testing/page";
import { fireEvent, waitFor, within } from "@testing-library/dom";
import { useState } from "react";
import { AskForm, type AskProps } from "../ask-form.tsx";
import web from "../web.tsx";

let page: PageStandIns;
let replies: { text: string }[];
const input = {
	question: "Which format?",
	options: [{ label: "Note", description: "One page" }, { label: "Slides" }],
};
let restoreDialog: () => void;
beforeEach(async () => {
	replies = [];
	page = await pageStandIns(
		{
			builtIns: ["things", "transcript", "mentions", "preferences"],
			facets: [{ name: "satochiche.ask", facet: web }],
		},
		context,
	);
	// jsdom lacks the modal dialog methods. Native focus and geometry are checked in Chromium.
	const prototype = Object.getPrototypeOf(document.createElement("dialog"));
	const original = Object.getOwnPropertyDescriptors(prototype);
	prototype.showModal = function (this: HTMLDialogElement) {
		this.open = true;
	};
	prototype.close = function (this: HTMLDialogElement) {
		if (this.open) {
			this.open = false;
			queueMicrotask(() => this.dispatchEvent(new Event("close")));
		}
	};
	restoreDialog = () => {
		delete prototype.showModal;
		delete prototype.close;
		Object.defineProperties(prototype, original);
	};
});
afterEach(async () => {
	restoreDialog();
	await page.close(context);
	assert.deepEqual(page.errors, []);
});
function render(props: Partial<AskProps> = {}) {
	function Card() {
		const [draft, setDraft] = useState<AskProps["draft"]>();
		return (
			<AskForm
				request={"test" as RequestId}
				workspace={ids.workspace("pi")}
				place="Global"
				openSheet={() => {}}
				input={input}
				why=""
				asker="Pi"
				mine={undefined}
				progress={{ answered: 0, declined: 0, of: 1 }}
				compact
				status="open"
				canAnswer
				pending={false}
				failed={false}
				refreshing={false}
				draft={draft}
				setDraft={setDraft}
				answer={async (value) => {
					replies.push(value);
				}}
				decline={async () => {}}
				{...props}
			/>
		);
	}
	page.render(<Card />);
}
it("sends a label in one click, not its description", async () => {
	render();
	await page.user.click(await page.screen.findByRole("button", { name: /^Note/ }));
	assert.deepEqual(replies, [{ text: "Note" }]);
});
it("always accepts a typed alternative with Enter, but not a blank one", async () => {
	render({ compact: false });
	const field = await page.screen.findByRole("textbox", { name: "Another option" });
	await page.user.type(field, "   {Enter}");
	assert.deepEqual(replies, []);
	await page.user.type(field, "Audio  {Enter}");
	assert.deepEqual(replies, [{ text: "Audio" }]);
});
it("offers only text when the option list is empty", async () => {
	render({ input: { ...input, options: [] } });
	await page.user.type(await page.screen.findByRole("textbox"), "Other");
	await page.user.click(page.screen.getByRole("button", { name: "Send" }));
	assert.deepEqual(replies, [{ text: "Other" }]);
});
it("submits all selections in display order plus optional text", async () => {
	render({ input: { ...input, multi: true } });
	await page.user.click(await page.screen.findByRole("checkbox", { name: "Slides" }));
	await page.user.click(page.screen.getByRole("checkbox", { name: /^Note/ }));
	await page.user.type(page.screen.getByRole("textbox"), "Audio");
	assert.deepEqual(replies, []);
	await page.user.click(page.screen.getByRole("button", { name: "Confirm" }));
	assert.deepEqual(replies, [{ text: "Note\nSlides\nAudio" }]);
});
for (const state of [{ status: "resolved" as const }, { canAnswer: false }]) {
	it(`renders a read-only reply: ${JSON.stringify(state)}`, async () => {
		render({ ...state, mine: { text: "Audio" } });
		await waitFor(() => assert.ok(page.screen.queryByText("Audio")));
		assert.equal(page.screen.queryByRole("button"), null);
		assert.equal(page.screen.queryByRole("textbox"), null);
	});
}
it("disables actions while pending", async () => {
	render({ pending: true });
	await page.user.click(await page.screen.findByRole("button", { name: /^Note/ }));
	assert.deepEqual(replies, []);
	for (const button of page.screen.getAllByRole("button")) assert.ok(button.hasAttribute("disabled"));
});
it("shows a retryable failure and keeps the draft", async () => {
	render({ failed: true, draft: { text: "Audio" } });
	await page.screen.findByRole("alert");
	assert.ok(page.screen.getByDisplayValue("Audio"));
	await page.user.click(page.screen.getByRole("button", { name: "Send" }));
	assert.deepEqual(replies, [{ text: "Audio" }]);
});

const logo = { src: "data:image/png;base64,AAAA", alt: "The blue symbol" };
const visual = { ...input, options: [{ label: "Logo", image: logo }, { label: "No logo" }] };

it("shows no before/after labels for unrelated choices, even with multiple images", async () => {
	render({ input: { ...visual, options: [...visual.options, { label: "Other", image: logo }] } });
	await page.screen.findByRole("button", { name: "Compare images" });
	assert.equal(page.screen.queryByText(/^(Before|After)$/), null);
});

it("shows selectable code and text only for the relevant choices, outside the voting controls", async () => {
	page.behavior.setLanguage("fr");
	const before = "if (i < n) next();";
	const after = "if (i < n) {\n  next();\n}";
	const options = [
		{ label: "Accolades", comparison: { kind: "code" as const, before, after } },
		{ label: "Texte", comparison: { kind: "text" as const, before: "OK", after: "Enregistrer" } },
		{ label: "Autre" },
	];
	render({ input: { ...input, options } });
	const group = within(await page.screen.findByRole("group", { name: "Accolades" }));
	assert.ok(group.getByText("Avant"));
	assert.ok(group.getByText("Après"));
	const snippets = group.getAllByRole("code");
	assert.deepEqual(
		snippets.map((element) => element.textContent),
		[before, after],
	);
	await page.user.click(snippets[1]);
	await page.user.click(page.screen.getByText("Enregistrer"));
	assert.deepEqual(replies, []);
	assert.equal(page.screen.getAllByText("Avant").length, 2);
	assert.equal(page.screen.queryByRole("img"), null);
	await page.user.click(group.getByRole("button", { name: "Accolades" }));
	assert.deepEqual(replies, [{ text: "Accolades" }]);
});

it("opens just one option's image pair without submitting or modifying a multi-selection", async () => {
	const after = { src: "data:image/png;base64,BBBB", alt: "The red symbol" };
	const options = [
		{ label: "Original", image: { ...logo, alt: "Independent option" } },
		{ label: "Recolor", comparison: { kind: "image" as const, before: logo, after } },
	];
	render({ input: { ...input, options, multi: true }, compact: false });
	await page.user.click(await page.screen.findByRole("checkbox", { name: "Recolor" }));
	await page.user.type(page.screen.getByRole("textbox"), "On desktop");
	assert.equal(page.screen.queryByRole("button", { name: "Compare images" }), null);
	for (const name of [logo.alt, after.alt]) {
		await page.user.click(page.screen.getByRole("img", { name }));
		const modal = within(page.screen.getByRole("dialog"));
		assert.ok(modal.getByText("Before"));
		assert.ok(modal.getByText("After"));
		assert.deepEqual(
			modal.getAllByRole("img").map((image) => image.getAttribute("alt")),
			[logo.alt, after.alt],
		);
		await page.user.click(modal.getByRole("button", { name: "Close" }));
	}
	assert.deepEqual(replies, []);
	await page.user.click(page.screen.getByRole("button", { name: "Confirm" }));
	assert.deepEqual(replies, [{ text: "Recolor\nOn desktop" }]);
});

it("opens a single image without navigation or voting, then sends only the label", async () => {
	render({ input: visual });
	const thumb = await page.screen.findByRole("img", { name: logo.alt });
	await page.user.click(thumb);
	const modal = within(page.screen.getByRole("dialog", { name: "Image gallery" }));
	assert.equal(modal.getByRole("img", { name: logo.alt }).getAttribute("src"), logo.src);
	assert.equal(modal.getAllByRole("button").length, 1);
	await page.user.click(modal.getByRole("button", { name: "Close" }));
	assert.equal(page.screen.queryByRole("dialog"), null);
	assert.deepEqual(replies, []);
	await page.user.click(page.screen.getByRole("button", { name: "Logo" }));
	assert.deepEqual(replies, [{ text: "Logo" }]);
});

it("opens the clicked Inbox image and cycles only through illustrated choices without losing the draft", async () => {
	const option = (label: string) => ({ label, image: { ...logo, alt: `Preview ${label}` } });
	render({
		compact: false,
		input: { ...input, options: [option("Blue"), { label: "Other" }, option("Sky"), option("Night")] },
	});
	await page.user.type(await page.screen.findByRole("textbox"), "My reply");
	await page.user.click(page.screen.getByRole("img", { name: "Preview Sky" }));
	const modal = within(page.screen.getByRole("dialog"));
	const check = (name: string, number: number) => {
		assert.equal(modal.getByRole("img").getAttribute("alt"), `Preview ${name}`);
		assert.ok(modal.getByText(`${number} / 3`));
	};
	check("Sky", 2);
	await page.user.click(modal.getByRole("button", { name: "Next image" }));
	check("Night", 3);
	await page.user.keyboard("{ArrowRight}");
	check("Blue", 1);
	await page.user.keyboard("{ArrowLeft}");
	check("Night", 3);
	fireEvent.error(modal.getByRole("img"));
	await modal.findByText(/Preview unavailable: Preview Night/);
	await page.user.click(modal.getByRole("button", { name: "Previous image" }));
	check("Sky", 2);
	await page.user.click(modal.getByRole("button", { name: "Close" }));
	assert.ok(page.screen.getByDisplayValue("My reply"));
	assert.deepEqual(replies, []);
});

it("keeps multi-selection independent of zoom, even alongside plain options", async () => {
	render({ input: { ...visual, multi: true }, compact: false });
	await page.user.click(await page.screen.findByRole("checkbox", { name: "No logo" }));
	await page.user.click(page.screen.getByRole("img"));
	await page.user.click(page.screen.getByRole("button", { name: "Close" }));
	assert.deepEqual(replies, []);
	await page.user.click(page.screen.getByRole("button", { name: "Confirm" }));
	assert.deepEqual(replies, [{ text: "No logo" }]);
});

it("keeps the option available if its preview fails", async () => {
	render({ input: visual });
	const img = await page.screen.findByRole("img");
	img.dispatchEvent(new Event("error"));
	await page.screen.findByText(/Preview unavailable: The blue symbol/);
	await page.user.click(page.screen.getByRole("button", { name: "Logo" }));
	assert.deepEqual(replies, [{ text: "Logo" }]);
});

const recommendation = "The symbol is easy to recognize on mobile.";
const advised = { ...visual, options: [{ label: "No logo" }, { label: "Logo", image: logo, recommendation }] };

it("marks only the preferred choice without changing order or sending the advice", async () => {
	render({ input: advised });
	const badge = await page.screen.findByText("Recommended");
	const pick = page.screen.getByRole("button", { name: /Logo\s*Recommended\s*The symbol is easy/ });
	assert.ok(pick.contains(badge));
	assert.equal(page.screen.getAllByRole("button")[0].textContent, "No logo");
	await page.user.click(page.screen.getByRole("img"));
	await page.user.click(page.screen.getByRole("button", { name: "Close" }));
	assert.deepEqual(replies, []);
	await page.user.click(badge);
	assert.deepEqual(replies, [{ text: "Logo" }]);
});

it("does not preselect or submit a recommendation in multi mode", async () => {
	render({ input: { ...advised, multi: true }, compact: false });
	await page.screen.findByRole("checkbox", { name: /Logo\s*Recommended/, checked: false });
	assert.ok(page.screen.getByRole("button", { name: "Confirm" }).hasAttribute("disabled"));
	await page.user.click(page.screen.getByRole("checkbox", { name: "No logo" }));
	await page.user.click(page.screen.getByRole("button", { name: "Confirm" }));
	assert.deepEqual(replies, [{ text: "No logo" }]);
});

it("attaches a qualification to a single illustrated option only on confirmation", async () => {
	render({ input: advised });
	await page.user.click(await page.screen.findByRole("button", { name: "Add a note to: Logo" }));
	const field = page.screen.getByRole("textbox");
	assert.equal(document.activeElement, field);
	await page.user.keyboard("   {Enter}");
	await page.user.click(page.screen.getByRole("button", { name: "No logo" }));
	assert.deepEqual(replies, []);
	await page.user.type(field, "With the memo title{Enter}");
	assert.deepEqual(replies, [{ text: "Logo\nNote: With the memo title" }]);
});

it("cancels a qualification without losing an existing free reply or voting", async () => {
	render();
	await page.user.type(await page.screen.findByRole("textbox"), "Audio");
	const opener = page.screen.getByRole("button", { name: "Add a note to: Note" });
	await page.user.click(opener);
	await page.user.keyboard("One page{Escape}");
	assert.equal(document.activeElement, opener);
	assert.ok(page.screen.getByDisplayValue("Audio"));
	assert.deepEqual(replies, []);
});

it("requests new options without sending the checked items, declining or losing drafts on cancel", async () => {
	render({ input: { ...input, multi: true } });
	const box = await page.screen.findByRole("checkbox", { name: /^Note/ });
	await page.user.click(box);
	await page.user.type(page.screen.getByRole("textbox"), "PDF");
	const opener = page.screen.getByRole("button", { name: "Suggest other options" });
	await page.user.click(opener);
	await page.user.click(page.screen.getByRole("button", { name: "Cancel" }));
	assert.equal(document.activeElement, opener);
	assert.ok(page.screen.getByDisplayValue("PDF"));
	assert.equal((box as HTMLInputElement).checked, true);
	await page.user.click(opener);
	await page.user.keyboard("Shorter");
	assert.deepEqual(replies, []);
	await page.user.click(page.screen.getByRole("button", { name: "Ask" }));
	assert.deepEqual(replies, [{ text: "Please suggest other options.\nShorter", alternatives: true }]);
});

it("does not require a reason to request alternatives", async () => {
	render({ compact: false });
	await page.user.click(await page.screen.findByRole("button", { name: "Suggest other options" }));
	assert.deepEqual(replies, []);
	await page.user.keyboard("{Enter}");
	assert.deepEqual(replies, [{ text: "Please suggest other options.", alternatives: true }]);
});

it("does not offer comparison or alternatives for a free-text prompt", async () => {
	render({ input: { ...input, options: [] } });
	await page.screen.findByRole("textbox");
	assert.equal(
		page.screen.queryByRole("button", { name: /Suggest other options|Compare images|Add a note to/ }),
		null,
	);
});

it("compares distinct images with shared zoom, a split and reset, without voting", async () => {
	const options = ["Blue", "Sky", "Night"].map((label) => ({ label, image: { ...logo, alt: `Preview ${label}` } }));
	render({ input: { ...input, options: [...options, { label: "Other" }], multi: true } });
	await page.user.click(await page.screen.findByRole("checkbox", { name: "Sky" }));
	await page.user.click(page.screen.getByRole("button", { name: "Compare images" }));
	const modal = within(page.screen.getByRole("dialog"));
	const a = modal.getByRole("combobox", { name: "Image A" });
	const b = modal.getByRole("combobox", { name: "Image B" });
	await page.user.selectOptions(a, "2");
	await page.user.selectOptions(b, "2");
	assert.deepEqual(
		modal.getAllByRole("img").map((i) => i.getAttribute("alt")),
		["Preview Sky", "Preview Night"],
	);
	const zoom = modal.getByRole("slider", { name: "Synchronized zoom" });
	fireEvent.change(zoom, { target: { value: "250" } });
	for (const img of modal.getAllByRole("img")) assert.match(img.style.transform, /scale\(2.5\)/);
	assert.equal(modal.queryByText(/before|after/i), null);
	await page.user.click(modal.getByRole("button", { name: "Overlay" }));
	fireEvent.change(modal.getByRole("slider", { name: "Image divider" }), { target: { value: "35" } });
	assert.match(modal.getAllByRole("img")[1].parentElement?.style.clipPath ?? "", /35%/);
	await page.user.click(modal.getByRole("button", { name: "Reset" }));
	assert.equal((zoom as HTMLInputElement).value, "100");
	await page.user.click(modal.getByRole("button", { name: "Close" }));
	assert.equal(page.screen.queryByRole("dialog"), null);
	assert.deepEqual(replies, []);
	await page.user.click(page.screen.getByRole("button", { name: "Confirm" }));
	assert.deepEqual(replies, [{ text: "Sky" }]);
});

it("switches to French without changing the options or dropping a note in progress", async () => {
	render({ input: advised });
	await page.user.click(await page.screen.findByRole("button", { name: "Add a note to: Logo" }));
	await page.user.keyboard("En bleu");
	page.behavior.setLanguage("fr-CA");
	await page.screen.findByText("Mon conseil");
	assert.ok(page.screen.getByRole("button", { name: "Préciser mon choix : Logo" }));
	await page.user.click(page.screen.getByRole("button", { name: "Envoyer" }));
	assert.deepEqual(replies, [{ text: "Logo\nPrécision : En bleu" }]);
});

it("uses French controls for previews and asks for alternatives in French", async () => {
	page.behavior.setLanguage("fr");
	render({ input: visual });
	await page.user.click(await page.screen.findByRole("button", { name: /^Agrandir l’aperçu : Logo/ }));
	const modal = within(page.screen.getByRole("dialog", { name: "Galerie d’images" }));
	await page.user.click(modal.getByRole("button", { name: "Fermer" }));
	await page.user.click(page.screen.getByRole("button", { name: "Propose-moi autre chose" }));
	await page.user.keyboard("{Enter}");
	assert.deepEqual(replies, [{ text: "Propose-moi autre chose.", alternatives: true }]);
});
