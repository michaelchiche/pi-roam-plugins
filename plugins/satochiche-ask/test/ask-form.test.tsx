import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import type { RequestId } from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { type ComponentPage, componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import { fireEvent, waitFor, within } from "@testing-library/dom";
import { useState } from "react";
import { AskForm, type AskProps } from "../ask-form.tsx";

let page: ComponentPage;
let replies: Parameters<AskProps["answer"]>[0][];
const input = {
	question: "Which format?",
	options: [{ label: "Note", description: "One page" }, { label: "Slides" }],
};
beforeEach(async () => {
	replies = [];
	page = await componentPage({ builtIns: ["things", "transcript", "mentions", "preferences"] });
});
afterEach(() => {
	assert.deepEqual(page.errors, []);
});
function render({ draft: initial, ...props }: Partial<AskProps> = {}) {
	function Card(changes: Partial<AskProps>) {
		const [draft, setDraft] = useState(initial);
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
				{...changes}
			/>
		);
	}
	const update = (changes: Partial<AskProps> = {}) => page.render(<Card {...changes} />);
	update();
	return update;
}

async function pick(name: string, role: "radio" | "checkbox" = "radio") {
	const option = await page.screen.findByRole(role, { name });
	assert.ok(option instanceof HTMLInputElement && option.matches("form fieldset input[data-ask-option]"));
	assert.equal(option.value, name);
	const label = option.closest("label");
	assert.ok(label);
	await page.user.click(label);
	return option;
}

function submit(name = "Confirm") {
	const button = page.screen.getByRole("button", { name });
	assert.ok(button instanceof HTMLButtonElement && button.matches("form button[type=submit]"));
	return button;
}

function editor() {
	const field = page.screen.getByRole("textbox");
	assert.ok(field instanceof HTMLTextAreaElement);
	return field;
}

it("selects a single card without sending, then confirms only the last label, not its description", async () => {
	render();
	await page.screen.findByRole("radio", { name: "Note", checked: false });
	assert.ok(submit().disabled);
	assert.ok(!page.screen.queryByRole("textbox"));
	assert.ok(!page.screen.queryByRole("button", { name: /^Add a note to:/ }));
	const slides = await pick("Slides");
	assert.ok(slides.checked);
	await page.user.click(page.screen.getByText("One page"));
	assert.ok(!slides.checked);
	assert.ok(page.screen.getByRole("radio", { name: "Note", checked: true }));
	assert.deepEqual(replies, []);
	await page.user.click(submit());
	assert.deepEqual(replies, [{ kind: "selection", selected: ["Note"], text: "Note" }]);
});

it("opens a custom reply only on request, preserves line breaks and rejects blank text", async () => {
	render({ compact: false });
	const other = await page.screen.findByRole("radio", { name: "Another option" });
	assert.ok(other.matches("input[data-ask-other]"));
	assert.ok(!page.screen.queryByRole("textbox"));
	await page.user.click(other.closest("label")!);
	const field = editor();
	await page.user.type(field, "   ");
	await page.user.keyboard("{Enter}{Control>}{Enter}{/Control}");
	await waitFor(() => assert.ok(submit().disabled));
	await page.user.keyboard("Audio{Enter}and captions  ");
	assert.equal(field.value.trim(), "Audio\nand captions");
	assert.deepEqual(replies, []);
	await page.user.keyboard("{Control>}{Enter}{/Control}");
	assert.deepEqual(replies, [{ kind: "custom", text: "Audio\nand captions" }]);
});

it("offers only text and Send with no options, even for a multi prompt", async () => {
	render({ input: { ...input, options: [], multi: true } });
	await page.screen.findByRole("textbox");
	assert.ok(!page.screen.queryByRole("radio") && !page.screen.queryByRole("checkbox"));
	assert.ok(submit("Send").disabled);
	await page.user.type(editor(), "Other");
	await page.user.click(submit("Send"));
	assert.deepEqual(replies, [{ kind: "custom", text: "Other" }]);
});

it("keeps multi text as a draft until a box is checked, even on a keyboard submit", async () => {
	render({ input: { ...input, multi: true } });
	await page.screen.findByRole("textbox");
	assert.ok(!page.screen.queryByRole("radio"));
	await page.user.type(editor(), "Audio");
	await page.user.keyboard("{Meta>}{Enter}{/Meta}");
	assert.ok(submit().disabled);
	const box = await pick("Slides", "checkbox");
	assert.ok(box.checked && !submit("Confirm · 1 choice").disabled);
	await page.user.click(box.closest("label")!);
	await waitFor(() => assert.ok(submit().disabled));
	fireEvent.submit(submit().form!);
	assert.ok(submit().disabled);
	assert.equal(editor().value, "Audio");
	assert.deepEqual(replies, []);
});

it("updates the multi summary and submits selections in display order with the note", async () => {
	render({ input: { ...input, multi: true } });
	const show = await page.screen.findByRole("button", { name: "Show summary", expanded: false });
	assert.ok(show.matches("[data-ask-review]"));
	await page.user.click(show);
	const summary = document.getElementById(show.getAttribute("aria-controls") ?? "");
	assert.ok(summary);
	assert.ok(summary.matches("dl:not([hidden])"));
	const review = within(summary);
	assert.ok(review.getByText("No choice"));
	await page.user.type(editor(), "Audio");
	assert.ok(review.getByText("Draft note"));
	assert.ok(review.getByText("Audio"));
	await pick("Slides", "checkbox");
	await pick("Note", "checkbox");
	assert.ok(review.getByText("Note · Slides"));
	assert.ok(!review.queryByText("Draft note"));
	assert.ok(review.getByText("Audio"));
	await page.user.click(page.screen.getByRole("button", { name: "Hide summary", expanded: true }));
	assert.ok(summary.hidden || !summary.isConnected);
	assert.deepEqual(replies, []);
	await page.user.click(submit("Confirm · 2 choices"));
	assert.deepEqual(replies, [
		{ kind: "selection", selected: ["Note", "Slides"], note: "Audio", text: "Note\nSlides\nAudio" },
	]);
});
for (const state of [{ status: "resolved" as const }, { canAnswer: false }]) {
	it(`renders a read-only reply: ${JSON.stringify(state)}`, async () => {
		render({ ...state, mine: { text: "Audio" } });
		await waitFor(() => assert.ok(page.screen.queryByText("Audio")));
		assert.ok(!page.screen.queryByRole("button"));
		assert.ok(!page.screen.queryByRole("textbox"));
		assert.ok(!page.screen.queryByRole("radio"));
	});
}
it("disables actions while pending", async () => {
	render({ pending: true });
	const option = await pick("Note");
	assert.ok(!option.checked && option.matches(":disabled"));
	assert.deepEqual(replies, []);
	for (const button of page.screen.getAllByRole("button")) assert.ok(button.matches(":disabled"));
});

it("hides and disables stale choices on refresh without remounting an open note", async () => {
	const update = render();
	await pick("Note");
	await page.user.click(page.screen.getByRole("button", { name: "Add a note to: Note" }));
	const field = editor();
	await page.user.type(field, "PDF");
	update({ refreshing: true, canAnswer: false });
	await waitFor(() => assert.ok(document.querySelector("form fieldset[hidden]:disabled")));
	assert.ok(!page.screen.queryByRole("radio"));
	assert.ok(document.querySelector("form textarea") === field);
	assert.ok(field.readOnly || field.disabled);
	assert.ok(field.form);
	fireEvent.submit(field.form);
	assert.deepEqual(replies, []);
	update();
	await page.screen.findByRole("radio", { name: "Note", checked: true });
	assert.ok(editor() === field);
	assert.equal(field.value, "PDF");
	assert.ok(!field.disabled && !field.readOnly && !submit().disabled);
});

it("shows a retryable failure and keeps the draft", async () => {
	render({ failed: true, input: { ...input, options: [] }, draft: { text: "Audio" } });
	await page.screen.findByRole("alert");
	assert.equal(editor().value, "Audio");
	await page.user.click(submit("Send"));
	assert.deepEqual(replies, [{ kind: "custom", text: "Audio" }]);
});

it("reveals one or two inline answers per card without selecting or sending", async () => {
	const options = [
		{
			label: "Daily",
			questions: [
				{ question: "When?", answer: "At nine." },
				{ question: "What if nothing changed?", answer: "No message." },
			],
		},
		{ label: "Weekly", questions: [{ question: "Which day?", answer: "Friday." }] },
	];
	render({ input: { question: "How often?", options } });
	const daily = within(await page.screen.findByRole("group", { name: "Daily" }));
	const when = daily.getByRole("button", { name: "When?", expanded: false });
	await page.user.click(when);
	assert.ok(daily.getByRole("button", { name: "When?", expanded: true }));
	assert.ok(daily.getByText("At nine."));
	const second = daily.getByRole("button", { name: "What if nothing changed?", expanded: false });
	await page.user.click(second);
	assert.ok(daily.getByRole("button", { name: "When?", expanded: false }));
	assert.ok(daily.getByText("No message."));
	await page.user.click(second);
	assert.ok(daily.getByRole("button", { name: "What if nothing changed?", expanded: false }));
	assert.ok(submit().disabled);
	await pick("Daily");
	const weekly = within(page.screen.getByRole("group", { name: "Weekly" }));
	await page.user.click(weekly.getByRole("button", { name: "Which day?" }));
	assert.ok(weekly.getByText("Friday."));
	assert.ok(daily.getByRole("radio", { checked: true }));
	assert.deepEqual(replies, []);
});

const logo = {
	src: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgCDjxHwADhAIY265XUgAAAABJRU5ErkJggg==",
	alt: "The blue symbol",
};
const visual = { ...input, options: [{ label: "Logo", image: logo }, { label: "No logo" }] };

it("shows no before/after labels for unrelated choices, even with multiple images", async () => {
	render({ input: { ...visual, options: [...visual.options, { label: "Other", image: logo }] } });
	await page.screen.findByRole("button", { name: "Compare images" });
	assert.ok(!page.screen.queryByText(/^(Before|After)$/));
});

it("shows selectable code and text only for the relevant choices, outside the voting controls", async () => {
	page.setLanguage("fr");
	const before = "if (i < n) next();";
	const after = "if (i < n) {\n  next();\n}";
	const options = [
		{ label: "Accolades", comparison: { kind: "code" as const, before, after } },
		{ label: "Texte", comparison: { kind: "text" as const, before: "OK", after: "Enregistrer" } },
		{ label: "Autre" },
	];
	render({ input: { ...input, options } });
	const card = await page.screen.findByRole("group", { name: "Accolades" });
	assert.ok(card.matches("[data-ask-card]"));
	const group = within(card);
	assert.ok(group.getByRole("radio", { name: "Accolades", checked: false }));
	const diff = group.getByRole("button", { name: "Différences", pressed: true });
	const code = group.getByRole("code");
	assert.ok(code.textContent.includes(before));
	assert.ok(code.textContent.includes("if (i < n) {"));
	assert.ok(!group.queryByText("Avant"));
	await page.user.click(group.getByRole("button", { name: "Avant / après", pressed: false }));
	assert.ok(group.getByRole("button", { name: "Avant / après", pressed: true }));
	assert.ok(group.getByText("Avant"));
	assert.ok(group.getByText("Après"));
	const snippets = group.getAllByRole("code");
	assert.deepEqual(
		snippets.map((element) => element.textContent),
		[before, after],
	);
	await page.user.click(snippets[1]);
	const text = within(page.screen.getByRole("group", { name: "Texte" }));
	assert.ok(text.getByRole("button", { name: "Différences", pressed: true }));
	assert.ok(!text.queryByText("Avant"));
	await page.user.click(text.getByRole("button", { name: "Avant / après" }));
	await page.user.click(text.getByText("Enregistrer"));
	assert.deepEqual(replies, []);
	assert.equal(page.screen.getAllByText("Avant").length, 2);
	assert.ok(!text.queryByRole("code") && !page.screen.queryByRole("img"));
	await page.user.click(diff);
	assert.ok(group.getByRole("code"));
	assert.ok(text.getByRole("button", { name: "Avant / après", pressed: true }));
	assert.ok(!page.screen.queryByRole("radio", { checked: true }));
	await pick("Accolades");
	await page.user.click(submit("Valider"));
	assert.deepEqual(replies, [{ kind: "selection", selected: ["Accolades"], text: "Accolades" }]);
});

it("opens either side of a pair and navigates to a standalone image without submitting or modifying a multi-selection", async () => {
	const after = {
		src: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGM4oaHxHwAE7AIY0raoogAAAABJRU5ErkJggg==",
		alt: "The red symbol",
	};
	const options = [
		{ label: "Original", image: { ...logo, alt: "Independent option" } },
		{ label: "Recolor", comparison: { kind: "image" as const, before: logo, after } },
	];
	render({ input: { ...input, options, multi: true }, compact: false });
	await pick("Recolor", "checkbox");
	await page.user.type(editor(), "On desktop");
	assert.ok(!page.screen.queryByRole("button", { name: "Compare images" }));
	for (const name of [logo.alt, after.alt]) {
		await page.user.click(page.screen.getByRole("img", { name }));
		const modal = within(page.screen.getByRole("dialog"));
		assert.ok(modal.getByText("Before"));
		assert.ok(modal.getByText("After"));
		assert.deepEqual(
			modal.getAllByRole("img").map((image) => image.getAttribute("alt")),
			[logo.alt, after.alt],
		);
		assert.ok(modal.getByText("2 / 2"));
		await page.user.keyboard("{ArrowRight}");
		assert.ok(modal.getByText("1 / 2"));
		assert.equal(modal.getByRole("img").getAttribute("alt"), "Independent option");
		await page.user.click(modal.getByTitle("Recolor"));
		assert.ok(modal.getByRole("slider", { name: "Synchronized zoom" }));
		await page.user.click(modal.getByRole("button", { name: "Close" }));
	}
	assert.deepEqual(replies, []);
	await page.user.click(submit("Confirm · 1 choice"));
	assert.deepEqual(replies, [
		{ kind: "selection", selected: ["Recolor"], note: "On desktop", text: "Recolor\nOn desktop" },
	]);
});

it("keeps the viewing mode across proposals, not the zoom, split or an image error", async () => {
	const proposal = (label: string) => ({
		label,
		comparison: {
			kind: "image" as const,
			before: logo,
			after: { ...logo, alt: `Result ${label}` },
		},
	});
	render({ input: { ...input, options: [proposal("One"), { label: "Skip" }, proposal("Two")] } });
	await page.user.click(await page.screen.findByRole("img", { name: "Result Two" }));
	const modal = within(page.screen.getByRole("dialog"));
	const slider = (name: string) => modal.getByRole("slider", { name }) as HTMLInputElement;
	await page.user.click(modal.getByRole("button", { name: "Overlay" }));
	fireEvent.change(slider("Synchronized zoom"), { target: { value: "225" } });
	fireEvent.change(slider("Image divider"), { target: { value: "20" } });
	slider("Image divider").focus();
	await page.user.keyboard("{ArrowLeft}");
	assert.ok(modal.getByText("2 / 2"));
	fireEvent.error(modal.getByRole("img", { name: "Result Two" }));
	await modal.findByText(/Preview unavailable: Result Two/);
	await page.user.click(modal.getByRole("button", { name: "Previous image" }));
	assert.ok(modal.getByRole("img", { name: "Result One" }));
	assert.equal(slider("Image divider").value, "50");
	assert.equal(slider("Synchronized zoom").value, "100");
	await page.user.click(modal.getByRole("button", { name: "After only" }));
	await page.user.keyboard("{ArrowRight}");
	assert.equal(modal.getByRole("img").getAttribute("alt"), "Result Two");
	await page.user.click(modal.getByRole("button", { name: "Side by side" }));
	assert.equal(modal.getAllByRole("img").length, 2);
	assert.deepEqual(replies, []);
});

it("opens a single image without navigation or voting, then sends only the label", async () => {
	render({ input: visual });
	const thumb = await page.screen.findByRole("img", { name: logo.alt });
	await page.user.click(thumb);
	const modal = within(page.screen.getByRole("dialog", { name: "Image gallery" }));
	assert.equal(modal.getByRole("img", { name: logo.alt }).getAttribute("src"), logo.src);
	assert.ok(!modal.queryByRole("button", { name: /Next image|Previous image/ }));
	const zoom = modal.getByRole("button", { name: "Zoom in" });
	const out = modal.getByRole("button", { name: "Zoom out" });
	const fit = modal.getByRole("button", { name: "Fit" });
	assert.ok(out.matches(":disabled") && fit.matches(":disabled"));
	await page.user.click(zoom);
	assert.ok(modal.getByText("150%"));
	await page.user.keyboard("+");
	assert.ok(modal.getByText("200%"));
	await page.user.click(out);
	assert.ok(modal.getByText("150%"));
	await page.user.click(fit);
	assert.ok(modal.getByText("100%"));
	await page.user.click(modal.getByRole("button", { name: "Close" }));
	assert.ok(!page.screen.queryByRole("dialog"));
	assert.ok(submit().disabled);
	await pick("Logo");
	assert.deepEqual(replies, []);
	await page.user.click(submit());
	assert.deepEqual(replies, [{ kind: "selection", selected: ["Logo"], text: "Logo" }]);
});

it("opens the clicked Inbox image and cycles only through illustrated choices without losing the draft", async () => {
	const option = (label: string) => ({ label, image: { ...logo, alt: `Preview ${label}` } });
	render({
		compact: false,
		input: {
			...input,
			options: [option("Blue"), { label: "Other" }, { ...option("Sky"), recommendation }, option("Night")],
		},
	});
	await page.user.click(await page.screen.findByRole("radio", { name: "Another option" }));
	await page.user.type(editor(), "My reply");
	await page.user.click(page.screen.getByRole("img", { name: "Preview Sky" }));
	const modal = within(page.screen.getByRole("dialog"));
	const check = (name: string, number: number) => {
		assert.equal(modal.getByRole("img").getAttribute("alt"), `Preview ${name}`);
		assert.ok(modal.getByText(`${number} / 3`));
		assert.equal(modal.getByRole("button", { current: true }).title, name);
	};
	check("Sky", 2);
	assert.ok(modal.getByText(/Recommended option/));
	assert.ok(page.screen.getByRole("dialog").textContent.includes(recommendation));
	await page.user.click(modal.getByRole("button", { name: "Zoom in" }));
	assert.ok(modal.getByText("150%"));
	await page.user.click(modal.getByRole("button", { name: "Next image" }));
	check("Night", 3);
	assert.ok(modal.getByText("100%"));
	assert.ok(!page.screen.getByRole("dialog").textContent.includes(recommendation));
	await page.user.keyboard("{ArrowRight}");
	check("Blue", 1);
	await page.user.keyboard("{ArrowLeft}");
	check("Night", 3);
	await page.user.click(modal.getByTitle("Blue"));
	check("Blue", 1);
	await page.user.click(modal.getByRole("button", { name: "Previous image" }));
	check("Night", 3);
	fireEvent.error(modal.getByRole("img"));
	await modal.findByText(/Preview unavailable: Preview Night/);
	await page.user.click(modal.getByRole("button", { name: "Previous image" }));
	check("Sky", 2);
	await page.user.click(modal.getByRole("button", { name: "Close" }));
	assert.ok(page.screen.getByRole("radio", { name: "Another option", checked: true }));
	assert.equal(editor().value, "My reply");
	assert.deepEqual(replies, []);
});

it("keeps multi-selection independent of zoom, even alongside plain options", async () => {
	render({ input: { ...visual, multi: true }, compact: false });
	await pick("No logo", "checkbox");
	await page.user.click(page.screen.getByRole("img"));
	await page.user.click(page.screen.getByRole("button", { name: "Close" }));
	assert.deepEqual(replies, []);
	await page.user.click(submit("Confirm · 1 choice"));
	assert.deepEqual(replies, [{ kind: "selection", selected: ["No logo"], text: "No logo" }]);
});

it("keeps the option available if its preview fails", async () => {
	render({ input: visual });
	const img = await page.screen.findByRole("img");
	img.dispatchEvent(new Event("error"));
	await page.screen.findByText(/Preview unavailable: The blue symbol/);
	await pick("Logo");
	await page.user.click(submit());
	assert.deepEqual(replies, [{ kind: "selection", selected: ["Logo"], text: "Logo" }]);
});

const recommendation = "The symbol is easy to recognize on mobile.";
const advised = { ...visual, options: [{ label: "No logo" }, { label: "Logo", image: logo, recommendation }] };

it("marks only the preferred choice without changing order or sending the advice", async () => {
	render({ input: advised });
	const badge = await page.screen.findByText(/^Recommended/);
	const option = page.screen.getByRole("radio", { name: "Logo", description: /The symbol is easy/, checked: false });
	assert.ok(option.closest("label")?.contains(badge));
	assert.deepEqual(
		Array.from(document.querySelectorAll<HTMLInputElement>("[data-ask-option]"), (box) => box.value),
		["No logo", "Logo"],
	);
	await page.user.click(page.screen.getByRole("img"));
	await page.user.click(page.screen.getByRole("button", { name: "Close" }));
	assert.deepEqual(replies, []);
	await page.user.click(badge);
	assert.ok(option.matches(":checked"));
	assert.deepEqual(replies, []);
	await page.user.click(submit());
	assert.deepEqual(replies, [{ kind: "selection", selected: ["Logo"], text: "Logo" }]);
});

it("does not preselect or submit a recommendation in multi mode", async () => {
	render({ input: { ...advised, multi: true }, compact: false });
	await page.screen.findByRole("checkbox", { name: "Logo", description: /Recommended/, checked: false });
	assert.ok(submit().disabled);
	await pick("No logo", "checkbox");
	await page.user.click(submit("Confirm · 1 choice"));
	assert.deepEqual(replies, [{ kind: "selection", selected: ["No logo"], text: "No logo" }]);
});

it("keeps notes per choice, separate from the custom reply, and submits only the active one with Cmd+Enter", async () => {
	render({ input: advised });
	const other = await page.screen.findByRole("radio", { name: "Another option" });
	await page.user.click(other.closest("label")!);
	await page.user.type(editor(), "Use a photo");
	await pick("Logo");
	assert.ok(!page.screen.queryByRole("textbox"));
	const opener = page.screen.getByRole("button", { name: "Add a note to: Logo" });
	assert.ok(opener.matches("[data-ask-note]") && !opener.closest("fieldset"));
	await page.user.click(opener);
	assert.ok(document.activeElement === editor());
	await page.user.keyboard("With the memo title{Enter}in blue");
	await pick("No logo");
	await page.user.click(page.screen.getByRole("button", { name: "Add a note to: No logo" }));
	assert.equal(editor().value, "");
	await page.user.keyboard("Just the title");
	await page.user.click(other.closest("label")!);
	assert.equal(editor().value, "Use a photo");
	await pick("Logo");
	assert.equal(editor().value, "With the memo title\nin blue");
	assert.deepEqual(replies, []);
	await page.user.click(editor());
	await page.user.keyboard("{Meta>}{Enter}{/Meta}");
	assert.deepEqual(replies, [
		{
			kind: "selection",
			selected: ["Logo"],
			note: "With the memo title\nin blue",
			text: "Logo\nNote: With the memo title\nin blue",
		},
	]);
});

it("closes an empty note with Escape and keeps the selected option", async () => {
	render();
	await pick("Note");
	const opener = () => page.screen.getByRole("button", { name: "Add a note to: Note" });
	await page.user.click(opener());
	assert.ok(document.activeElement === editor());
	await page.user.keyboard("{Escape}");
	assert.ok(document.activeElement === opener());
	assert.ok(!page.screen.queryByRole("textbox"));
	assert.ok(page.screen.getByRole("radio", { name: "Note", checked: true }));
	assert.deepEqual(replies, []);
	await page.user.click(opener());
	await page.user.keyboard("    ");
	await page.user.click(submit());
	assert.deepEqual(replies, [{ kind: "selection", selected: ["Note"], text: "Note" }]);
});

it("requests new options without sending the checked items, declining or losing drafts on cancel", async () => {
	let declined = false;
	render({
		input: { ...input, multi: true },
		decline: async () => {
			declined = true;
		},
	});
	await pick("Note", "checkbox");
	await page.user.type(editor(), "PDF");
	const opener = () => page.screen.getByRole("button", { name: "Suggest other options" });
	await page.user.click(opener());
	assert.ok(document.activeElement === editor());
	assert.equal(editor().value, "");
	assert.ok(!page.screen.queryByRole("button", { name: "Show summary" }));
	await page.user.click(page.screen.getByRole("button", { name: "Cancel" }));
	assert.ok(document.activeElement === opener());
	assert.equal(editor().value, "PDF");
	assert.ok(page.screen.getByRole("checkbox", { name: "Note", checked: true }));
	await page.user.click(opener());
	await page.user.keyboard("Shorter{Enter}");
	assert.deepEqual(replies, []);
	await page.user.click(submit("Ask"));
	assert.ok(!declined);
	assert.deepEqual(replies, [
		{ kind: "alternatives", text: "Please suggest other options.\nShorter", alternatives: true, note: "Shorter" },
	]);
});

it("does not require a reason to request alternatives", async () => {
	render({ compact: false });
	await page.user.click(await page.screen.findByRole("button", { name: "Suggest other options" }));
	assert.deepEqual(replies, []);
	await page.user.keyboard("{Control>}{Enter}{/Control}");
	assert.deepEqual(replies, [{ kind: "alternatives", text: "Please suggest other options.", alternatives: true }]);
});

it("does not offer comparison or alternatives for a free-text prompt", async () => {
	render({ input: { ...input, options: [] } });
	await page.screen.findByRole("textbox");
	assert.ok(
		!page.screen.queryByRole("button", { name: /Suggest other options|Compare images|Add a note to|Show summary/ }),
	);
});

it("compares distinct images with shared zoom, a split and reset, without voting", async () => {
	const options = ["Blue", "Sky", "Night"].map((label) => ({ label, image: { ...logo, alt: `Preview ${label}` } }));
	render({ input: { ...input, options: [...options, { label: "Other" }], multi: true } });
	await pick("Sky", "checkbox");
	await page.user.click(page.screen.getByRole("button", { name: "Compare images" }));
	const modal = within(page.screen.getByRole("dialog"));
	const a = modal.getByRole("combobox", { name: "Image A" });
	const b = modal.getByRole("combobox", { name: "Image B" });
	fireEvent.change(a, { target: { value: "2" } });
	fireEvent.change(b, { target: { value: "2" } });
	assert.deepEqual(
		modal.getAllByRole("img").map((i) => i.getAttribute("alt")),
		["Preview Sky", "Preview Night"],
	);
	const zoom = modal.getByRole("slider", { name: "Synchronized zoom" });
	fireEvent.change(zoom, { target: { value: "250" } });
	for (const img of modal.getAllByRole("img")) assert.match(img.style.transform, /scale\(2.5\)/);
	assert.ok(!modal.queryByText(/before|after/i));
	await page.user.click(modal.getByRole("button", { name: "Overlay" }));
	fireEvent.change(modal.getByRole("slider", { name: "Image divider" }), { target: { value: "35" } });
	assert.match(modal.getAllByRole("img")[1].parentElement?.style.clipPath ?? "", /35%/);
	await page.user.click(modal.getByRole("button", { name: "Reset" }));
	assert.equal((zoom as HTMLInputElement).value, "100");
	await page.user.click(modal.getByRole("button", { name: "Close" }));
	assert.ok(!page.screen.queryByRole("dialog"));
	assert.deepEqual(replies, []);
	await page.user.click(submit("Confirm · 1 choice"));
	assert.deepEqual(replies, [{ kind: "selection", selected: ["Sky"], text: "Sky" }]);
});

it("switches to French without changing the options or dropping a note in progress", async () => {
	render({ input: advised });
	await pick("Logo");
	await page.user.click(page.screen.getByRole("button", { name: "Add a note to: Logo" }));
	await page.user.keyboard("En bleu");
	page.setLanguage("fr-CA");
	await page.screen.findByText(/^Mon conseil/);
	assert.ok(page.screen.getByRole("radio", { name: "Autre réponse" }));
	assert.ok(page.screen.getByRole("radio", { name: "Logo", checked: true }));
	assert.equal(editor().value, "En bleu");
	await page.user.click(submit("Valider"));
	assert.deepEqual(replies, [
		{ kind: "selection", selected: ["Logo"], note: "En bleu", text: "Logo\nPrécision : En bleu" },
	]);
});

it("uses French controls for previews and asks for alternatives in French", async () => {
	page.setLanguage("fr");
	render({ input: visual });
	await page.user.click(await page.screen.findByRole("button", { name: /^Agrandir l’aperçu : Logo/ }));
	const modal = within(page.screen.getByRole("dialog", { name: "Galerie d’images" }));
	await page.user.click(modal.getByRole("button", { name: "Fermer" }));
	await pick("Logo");
	await page.user.click(page.screen.getByRole("button", { name: "Préciser mon choix : Logo" }));
	await page.user.keyboard("En bleu");
	const suggest = () => page.screen.getByRole("button", { name: "Propose-moi autre chose" });
	await page.user.click(suggest());
	await page.user.click(page.screen.getByRole("button", { name: "Annuler" }));
	assert.equal(editor().value, "En bleu");
	await page.user.click(suggest());
	await page.user.click(submit("Demander"));
	assert.deepEqual(replies, [{ kind: "alternatives", text: "Propose-moi autre chose.", alternatives: true }]);
});
