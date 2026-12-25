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
	question: "Quel format ?",
	options: [{ label: "Note", description: "Une page" }, { label: "Diaporama" }],
};
let restoreDialog: () => void;
beforeEach(async () => {
	replies = [];
	page = await pageStandIns(
		{ builtIns: ["things", "transcript", "mentions", "preferences"], facets: [{ name: "hermes.ask", facet: web }] },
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
	const field = await page.screen.findByRole("textbox", { name: "Autre option" });
	await page.user.type(field, "   {Enter}");
	assert.deepEqual(replies, []);
	await page.user.type(field, "Audio  {Enter}");
	assert.deepEqual(replies, [{ text: "Audio" }]);
});
it("offers only text when the option list is empty", async () => {
	render({ input: { ...input, options: [] } });
	await page.user.type(await page.screen.findByRole("textbox"), "Autre");
	await page.user.click(page.screen.getByRole("button", { name: "Envoyer" }));
	assert.deepEqual(replies, [{ text: "Autre" }]);
});
it("submits all selections in display order plus optional text", async () => {
	render({ input: { ...input, multi: true } });
	await page.user.click(await page.screen.findByRole("checkbox", { name: "Diaporama" }));
	await page.user.click(page.screen.getByRole("checkbox", { name: /^Note/ }));
	await page.user.type(page.screen.getByRole("textbox"), "Audio");
	assert.deepEqual(replies, []);
	await page.user.click(page.screen.getByRole("button", { name: "Valider" }));
	assert.deepEqual(replies, [{ text: "Note\nDiaporama\nAudio" }]);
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
	await page.user.click(page.screen.getByRole("button", { name: "Envoyer" }));
	assert.deepEqual(replies, [{ text: "Audio" }]);
});

const logo = { src: "data:image/png;base64,AAAA", alt: "Le symbole bleu" };
const visual = { ...input, options: [{ label: "Logo", image: logo }, { label: "Sans logo" }] };

it("opens a single image without navigation or voting, then sends only the label", async () => {
	render({ input: visual });
	const thumb = await page.screen.findByRole("img", { name: logo.alt });
	await page.user.click(thumb);
	const modal = within(page.screen.getByRole("dialog", { name: "Galerie d’images" }));
	assert.equal(modal.getByRole("img", { name: logo.alt }).getAttribute("src"), logo.src);
	assert.equal(modal.getAllByRole("button").length, 1);
	await page.user.click(modal.getByRole("button", { name: "Fermer" }));
	assert.equal(page.screen.queryByRole("dialog"), null);
	assert.deepEqual(replies, []);
	await page.user.click(page.screen.getByRole("button", { name: "Logo" }));
	assert.deepEqual(replies, [{ text: "Logo" }]);
});

it("opens the clicked Inbox image and cycles only through illustrated choices without losing the draft", async () => {
	const option = (label: string) => ({ label, image: { ...logo, alt: `Aperçu ${label}` } });
	render({
		compact: false,
		input: { ...input, options: [option("Bleu"), { label: "Autre" }, option("Ciel"), option("Nuit")] },
	});
	await page.user.type(await page.screen.findByRole("textbox"), "Ma réponse");
	await page.user.click(page.screen.getByRole("img", { name: "Aperçu Ciel" }));
	const modal = within(page.screen.getByRole("dialog"));
	const check = (name: string, number: number) => {
		assert.equal(modal.getByRole("img").getAttribute("alt"), `Aperçu ${name}`);
		assert.ok(modal.getByText(`${number} / 3`));
	};
	check("Ciel", 2);
	await page.user.click(modal.getByRole("button", { name: "Image suivante" }));
	check("Nuit", 3);
	await page.user.keyboard("{ArrowRight}");
	check("Bleu", 1);
	await page.user.keyboard("{ArrowLeft}");
	check("Nuit", 3);
	fireEvent.error(modal.getByRole("img"));
	await modal.findByText(/Aperçu indisponible : Aperçu Nuit/);
	await page.user.click(modal.getByRole("button", { name: "Image précédente" }));
	check("Ciel", 2);
	await page.user.click(modal.getByRole("button", { name: "Fermer" }));
	assert.ok(page.screen.getByDisplayValue("Ma réponse"));
	assert.deepEqual(replies, []);
});

it("keeps multi-selection independent of zoom, even alongside plain options", async () => {
	render({ input: { ...visual, multi: true }, compact: false });
	await page.user.click(await page.screen.findByRole("checkbox", { name: "Sans logo" }));
	await page.user.click(page.screen.getByRole("img"));
	await page.user.click(page.screen.getByRole("button", { name: "Fermer" }));
	assert.deepEqual(replies, []);
	await page.user.click(page.screen.getByRole("button", { name: "Valider" }));
	assert.deepEqual(replies, [{ text: "Sans logo" }]);
});

it("keeps the option available if its preview fails", async () => {
	render({ input: visual });
	const img = await page.screen.findByRole("img");
	img.dispatchEvent(new Event("error"));
	await page.screen.findByText(/Aperçu indisponible : Le symbole bleu/);
	await page.user.click(page.screen.getByRole("button", { name: "Logo" }));
	assert.deepEqual(replies, [{ text: "Logo" }]);
});

const recommendation = "Le symbole reste lisible sur mobile.";
const advised = { ...visual, options: [{ label: "Sans logo" }, { label: "Logo", image: logo, recommendation }] };

it("marks only the preferred choice without changing order or sending the advice", async () => {
	render({ input: advised });
	const badge = await page.screen.findByText("Mon conseil");
	const pick = page.screen.getByRole("button", { name: /Logo\s*Mon conseil\s*Le symbole reste lisible/ });
	assert.ok(pick.contains(badge));
	assert.equal(page.screen.getAllByRole("button")[0].textContent, "Sans logo");
	await page.user.click(page.screen.getByRole("img"));
	await page.user.click(page.screen.getByRole("button", { name: "Fermer" }));
	assert.deepEqual(replies, []);
	await page.user.click(badge);
	assert.deepEqual(replies, [{ text: "Logo" }]);
});

it("does not preselect or submit a recommendation in multi mode", async () => {
	render({ input: { ...advised, multi: true }, compact: false });
	await page.screen.findByRole("checkbox", { name: /Logo\s*Mon conseil/, checked: false });
	assert.ok(page.screen.getByRole("button", { name: "Valider" }).hasAttribute("disabled"));
	await page.user.click(page.screen.getByRole("checkbox", { name: "Sans logo" }));
	await page.user.click(page.screen.getByRole("button", { name: "Valider" }));
	assert.deepEqual(replies, [{ text: "Sans logo" }]);
});

it("attaches a qualification to a single illustrated option only on confirmation", async () => {
	render({ input: advised });
	await page.user.click(await page.screen.findByRole("button", { name: "Préciser mon choix : Logo" }));
	const field = page.screen.getByRole("textbox");
	assert.equal(document.activeElement, field);
	await page.user.keyboard("   {Enter}");
	await page.user.click(page.screen.getByRole("button", { name: "Sans logo" }));
	assert.deepEqual(replies, []);
	await page.user.type(field, "Avec le titre de la note{Enter}");
	assert.deepEqual(replies, [{ text: "Logo\nPrécision : Avec le titre de la note" }]);
});

it("cancels a qualification without losing an existing free reply or voting", async () => {
	render();
	await page.user.type(await page.screen.findByRole("textbox"), "Audio");
	const opener = page.screen.getByRole("button", { name: "Préciser mon choix : Note" });
	await page.user.click(opener);
	await page.user.keyboard("Une page{Escape}");
	assert.equal(document.activeElement, opener);
	assert.ok(page.screen.getByDisplayValue("Audio"));
	assert.deepEqual(replies, []);
});

it("requests new options without sending the checked items, declining or losing drafts on cancel", async () => {
	render({ input: { ...input, multi: true } });
	const box = await page.screen.findByRole("checkbox", { name: /^Note/ });
	await page.user.click(box);
	await page.user.type(page.screen.getByRole("textbox"), "PDF");
	const opener = page.screen.getByRole("button", { name: "Propose-moi autre chose" });
	await page.user.click(opener);
	await page.user.click(page.screen.getByRole("button", { name: "Annuler" }));
	assert.equal(document.activeElement, opener);
	assert.ok(page.screen.getByDisplayValue("PDF"));
	assert.equal((box as HTMLInputElement).checked, true);
	await page.user.click(opener);
	await page.user.keyboard("Plus court");
	assert.deepEqual(replies, []);
	await page.user.click(page.screen.getByRole("button", { name: "Demander" }));
	assert.deepEqual(replies, [{ text: "Propose-moi autre chose.\nPlus court", alternatives: true }]);
});

it("does not require a reason to request alternatives", async () => {
	render({ compact: false });
	await page.user.click(await page.screen.findByRole("button", { name: "Propose-moi autre chose" }));
	assert.deepEqual(replies, []);
	await page.user.keyboard("{Enter}");
	assert.deepEqual(replies, [{ text: "Propose-moi autre chose.", alternatives: true }]);
});

it("does not offer comparison or alternatives for a free-text prompt", async () => {
	render({ input: { ...input, options: [] } });
	await page.screen.findByRole("textbox");
	assert.equal(page.screen.queryByRole("button", { name: /Propose-moi|Comparer|Préciser/ }), null);
});

it("compares distinct images with shared zoom, a split and reset, without voting", async () => {
	const options = ["Bleu", "Ciel", "Nuit"].map((label) => ({ label, image: { ...logo, alt: `Aperçu ${label}` } }));
	render({ input: { ...input, options: [...options, { label: "Autre" }], multi: true } });
	await page.user.click(await page.screen.findByRole("checkbox", { name: "Ciel" }));
	await page.user.click(page.screen.getByRole("button", { name: "Comparer les images" }));
	const modal = within(page.screen.getByRole("dialog"));
	const a = modal.getByRole("combobox", { name: "Image A" });
	const b = modal.getByRole("combobox", { name: "Image B" });
	await page.user.selectOptions(a, "2");
	await page.user.selectOptions(b, "2");
	assert.deepEqual(
		modal.getAllByRole("img").map((i) => i.getAttribute("alt")),
		["Aperçu Ciel", "Aperçu Nuit"],
	);
	const zoom = modal.getByRole("slider", { name: "Zoom synchronisé" });
	fireEvent.change(zoom, { target: { value: "250" } });
	for (const img of modal.getAllByRole("img")) assert.match(img.style.transform, /scale\(2.5\)/);
	await page.user.click(modal.getByRole("button", { name: "Avant / après" }));
	fireEvent.change(modal.getByRole("slider", { name: "Séparation avant / après" }), { target: { value: "35" } });
	assert.match(modal.getAllByRole("img")[1].parentElement?.style.clipPath ?? "", /35%/);
	await page.user.click(modal.getByRole("button", { name: "Réinitialiser" }));
	assert.equal((zoom as HTMLInputElement).value, "100");
	await page.user.click(modal.getByRole("button", { name: "Fermer" }));
	assert.equal(page.screen.queryByRole("dialog"), null);
	assert.deepEqual(replies, []);
	await page.user.click(page.screen.getByRole("button", { name: "Valider" }));
	assert.deepEqual(replies, [{ text: "Ciel" }]);
});
