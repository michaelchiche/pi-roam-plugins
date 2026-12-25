import assert from "node:assert/strict";
import { it, type TestContext } from "node:test";
import { BACKGROUND_CONTEXT as context, defineFacet, Pi, Translations } from "@earendil-works/pi-roam/v1";
import { SessionModels } from "@earendil-works/pi-roam/v1/providers";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { pageStandIns } from "@earendil-works/pi-roam/v1/testing/page";
import { componentOf } from "@earendil-works/pi-roam/v1/web";
import { Composer, type ComposerProps } from "@earendil-works/pi-roam/v1/web/transcript";
import { fireEvent, waitFor } from "@testing-library/dom";
import { useImperativeHandle, useState } from "react";
import type { Draft } from "../annotation.ts";
import { messages } from "../messages.ts";
import { Review } from "../review.tsx";

// Load the real catalogs without installing the transcript’s composer over our test double.
const facet = defineFacet((_host, self) => {
	self.contribute(Translations, messages.translations);
});

const session = ids.session("origin");
const target = ids.workspace("private");
const png = new Blob(["test"], { type: "image/png" });

async function setup(t: TestContext) {
	const reply = Promise.withResolvers<{ workspace: typeof target }>();
	const appends: Draft[] = [];
	const inserted: string[] = [];
	const attached: string[] = [];
	const make = { answer: () => reply.promise };
	const media = { encode: (accept: BlobCallback) => accept(png), attachable: true };
	function DraftComposer({ ref, where }: ComposerProps) {
		assert.equal(where.session, target);
		useImperativeHandle(
			ref,
			() => ({
				insert: (text) => inserted.push(String(text)),
				attach: media.attachable ? (files) => attached.push(...files.map((file) => file.name)) : undefined,
				fill: assert.fail,
				quote: () => assert.fail("No quoted answer"),
			}),
			[],
		);
		return <div data-test-composer="" />;
	}
	const page = await pageStandIns(
		{
			tree: {
				workspace: ids.workspace("pi"),
				kind: Pi.name,
				name: "Global",
				makes: [SessionWorkspace.name],
				children: [{ workspace: session, kind: SessionWorkspace.name, name: "Origin" }],
			},
			builtIns: ["things", "preferences"],
			facets: [{ name: messages.namespace, facet }],
			components: [componentOf(Composer, DraftComposer)],
			answers: ({ method }) => (method === "makeWorkspace" ? make.answer() : undefined),
		},
		context,
	);
	t.after(async () => {
		reply.resolve({ workspace: target });
		await page.close(context);
		assert.deepEqual(page.errors, []);
	});
	page.behavior.failHolds(SessionModels, "No test model");
	// jsdom does not implement modal dialogs or the canvas encoder.
	HTMLDialogElement.prototype.showModal = function () {
		this.open = true;
	};
	HTMLDialogElement.prototype.close = function () {
		this.open = false;
	};
	Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
		value(this: HTMLCanvasElement) {
			return { canvas: this, drawImage() {} };
		},
	});
	HTMLCanvasElement.prototype.toBlob = (accept) => media.encode(accept);
	const pixels = document.createElement("canvas");
	function TestReview() {
		const [open, show] = useState(true);
		return open ? (
			<Review
				image={{ language: "image", title: "Image", pixels }}
				session={session}
				close={() => show(false)}
				here={(draft) => {
					appends.push(draft);
					show(false);
					return true;
				}}
			/>
		) : null;
	}
	page.render(<TestReview />);
	const note = (await page.screen.findByRole("textbox")) as HTMLTextAreaElement;
	await page.user.type(note, "Needs work.");
	const prepare = page.screen.getByRole("button", { name: "Create thread and draft" }) as HTMLButtonElement;
	await waitFor(() => assert.equal(prepare.disabled, false), { timeout: 2000 });
	const calls = () => page.log.calls.filter((call) => call.method === "makeWorkspace");
	return { page, prepare, note, reply, make, media, appends, inserted, attached, calls };
}

it("Escape stops a pending creation immediately; a retry uses the same request and only the revised notes", async (t) => {
	const { page, prepare, note, reply, calls, inserted, attached, appends } = await setup(t);
	await page.user.dblClick(prepare);
	await waitFor(() => assert.equal(calls().length, 1), { timeout: 2000 });
	assert.equal(prepare.disabled, true);
	const dialog = page.screen.getByRole("dialog");
	assert.equal(fireEvent(dialog, new Event("cancel", { cancelable: true })), false);
	await waitFor(() => assert.equal(note.readOnly, false), { timeout: 1500 });
	assert.equal(note.value, "Needs work.");
	await page.user.type(note, " New note.");
	await page.user.click(prepare);
	assert.equal(note.readOnly, true);
	reply.resolve({ workspace: target });
	await waitFor(() => assert.equal(note.isConnected, false), { timeout: 2000 });
	assert.equal(calls().length, 1);
	assert.deepEqual(inserted, ["Image · Comment\nNeeds work. New note."]);
	assert.deepEqual(attached, ["image-annotated.png"]);
	assert.deepEqual(appends, []);
	assert.deepEqual(calls()[0].args, {
		kind: SessionWorkspace.name,
		name: "Image · Comments",
		input: { shared: false, nameFromFirstMessage: false },
	});
	assert.ok(page.log.calls.every((call) => call.method !== "send"));
});

it("a creation deadline unlocks the dialog; a late workspace cannot stage a draft or navigate", async (t) => {
	const { page, prepare, note, reply, calls, inserted, attached, appends } = await setup(t);
	const clock = t.mock.method(globalThis, "setTimeout");
	const origin = page.history.url;
	await page.user.click(prepare);
	await waitFor(() => assert.equal(calls().length, 1), { timeout: 2000 });
	await page.screen.findByText("Creating a private thread…");
	// Exercise the real deadline callback without holding a test process for twelve seconds.
	const expire = clock.mock.calls.findLast((call) => call.arguments[1] === 12000)?.arguments[0];
	assert.ok(typeof expire === "function");
	expire();
	await page.screen.findByRole("alert", {}, { timeout: 2000 });
	assert.equal(note.readOnly, false);
	assert.equal(note.value, "Needs work.");
	assert.equal(prepare.disabled, false);
	reply.resolve({ workspace: target });
	await page.screen.findByText(/The private thread is ready/, {}, { timeout: 2000 });
	assert.equal(prepare.textContent, "Resume preparation");
	await page.user.type(note, " Again.");
	assert.deepEqual(inserted, []);
	assert.deepEqual(attached, []);
	assert.equal(appends.length, 0);
	assert.equal(page.history.url, origin);
	await page.user.click(page.screen.getByRole("button", { name: "This thread" }));
	await page.user.click(prepare);
	assert.deepEqual(
		appends.map((draft) => draft.text),
		["Image · Comment\nNeeds work. Again."],
	);
	assert.equal(calls().length, 1);
});

it("stopping a delayed PNG export leaves the notes intact and ignores the old encoder", async (t) => {
	const { page, prepare, note, media, appends, calls } = await setup(t);
	const encoders: BlobCallback[] = [];
	media.encode = (accept) => {
		encoders.push(accept);
	};
	await page.user.click(page.screen.getByRole("button", { name: "This thread" }));
	await page.user.click(prepare);
	assert.equal(encoders.length, 1);
	const stop = page.screen.getByRole("button", { name: "Cancel preparation" });
	assert.ok(document.activeElement === stop);
	await page.user.click(stop);
	assert.equal(note.value, "Needs work.");
	await page.user.type(note, " Edited.");
	await page.user.click(prepare);
	assert.equal(encoders.length, 2);
	encoders[0](png);
	await new Promise<void>((resolve) => setImmediate(resolve));
	assert.equal(note.readOnly, true);
	assert.equal(appends.length, 0);
	encoders[1](png);
	await waitFor(() => assert.equal(note.isConnected, false), { timeout: 2000 });
	assert.deepEqual(
		appends.map((draft) => draft.text),
		["Image · Comment\nNeeds work. Edited."],
	);
	assert.deepEqual(calls(), []);
});

it("Close stops waiting for attachments; a retry uses the existing private workspace", async (t) => {
	const { page, prepare, note, reply, media, inserted, attached, calls } = await setup(t);
	media.attachable = false;
	reply.resolve({ workspace: target });
	await page.user.click(prepare);
	await waitFor(() => assert.ok(document.querySelector("[data-test-composer]")), { timeout: 2000 });
	await page.user.click(page.screen.getByRole("button", { name: "Close" }));
	assert.ok(!document.querySelector("[data-test-composer]"));
	assert.equal(note.readOnly, false);
	assert.deepEqual(inserted, []);
	media.attachable = true;
	await page.user.click(prepare);
	await waitFor(() => assert.equal(note.isConnected, false), { timeout: 2000 });
	assert.equal(calls().length, 1);
	assert.deepEqual(inserted, ["Image · Comment\nNeeds work."]);
	assert.deepEqual(attached, ["image-annotated.png"]);
});

it("a refused creation is retryable; it never falls back to the original draft", async (t) => {
	const { page, prepare, note, make, calls, inserted, appends } = await setup(t);
	make.answer = async () => {
		throw Error("Denied");
	};
	await page.user.click(prepare);
	await page.screen.findByRole("alert", {}, { timeout: 2000 });
	assert.equal(note.value, "Needs work.");
	assert.equal(note.readOnly, false);
	make.answer = async () => ({ workspace: target });
	await page.user.click(prepare);
	await waitFor(() => assert.equal(note.isConnected, false), { timeout: 2000 });
	assert.equal(calls().length, 2);
	assert.deepEqual(inserted, ["Image · Comment\nNeeds work."]);
	assert.deepEqual(appends, []);
});

it("abandoning a stopped review never opens or changes a late destination", async (t) => {
	const { page, prepare, note, reply, calls, inserted, attached, appends } = await setup(t);
	const origin = page.history.url;
	await page.user.click(prepare);
	await waitFor(() => assert.equal(calls().length, 1), { timeout: 2000 });
	await page.user.click(page.screen.getByRole("button", { name: "Cancel preparation" }));
	await page.user.click(page.screen.getByRole("button", { name: "Close" }));
	await page.user.click(page.screen.getByRole("button", { name: "Keep editing" }));
	assert.equal(note.value, "Needs work.");
	await page.user.click(page.screen.getByRole("button", { name: "Close" }));
	await page.user.click(page.screen.getByRole("button", { name: "Discard" }));
	assert.equal(note.isConnected, false);
	reply.resolve({ workspace: target });
	await new Promise<void>((resolve) => setImmediate(resolve));
	assert.equal(page.history.url, origin);
	assert.deepEqual(inserted, []);
	assert.deepEqual(attached, []);
	assert.deepEqual(appends, []);
});

it("switches languages without losing pins or changing the user's text, then prepares a French draft", async (t) => {
	const { page, prepare, note, reply, calls, inserted, attached, media } = await setup(t);
	const board = page.screen.getByRole("button", { name: "Place a pin on the image" });
	fireEvent.click(board, { detail: 0 });
	await page.screen.findByRole("button", { name: "Show pin 1" });
	page.behavior.setLanguage("fr-CA");
	await page.screen.findByRole("dialog", { name: "Annoter · Image" });
	assert.equal(page.screen.getByRole("textbox", { name: "Commentaire 1" }), note);
	assert.equal(note.value, "Needs work.");
	assert.equal(prepare.textContent, "Créer le fil et son brouillon");
	await page.user.click(page.screen.getByRole("button", { name: "Supprimer le repère 1" }));
	await page.user.type(note, "Plus de contraste.");
	media.encode = (accept) => accept(null);
	await page.user.click(prepare);
	assert.equal((await page.screen.findByRole("alert")).textContent, "Impossible de créer la copie annotée.");
	assert.equal(calls().length, 0);
	media.encode = (accept) => accept(png);
	reply.resolve({ workspace: target });
	await page.user.click(prepare);
	await waitFor(() => assert.equal(note.isConnected, false), { timeout: 2000 });
	assert.deepEqual(inserted, ["Image · Commentaire\nPlus de contraste."]);
	assert.deepEqual(attached, ["image-annote.png"]);
	assert.deepEqual(calls()[0].args, {
		kind: SessionWorkspace.name,
		name: "Image · Commentaires",
		input: { shared: false, nameFromFirstMessage: false },
	});
});
