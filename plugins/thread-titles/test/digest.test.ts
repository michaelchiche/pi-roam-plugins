import assert from "node:assert/strict";
import { it } from "node:test";
import { INPUT_ENTRY } from "@earendil-works/pi-roam/v1/harness";
import type { EntryRecord } from "@earendil-works/pi-roam/v1/worker";
import { buildThreadDigest, buildTitlePrompt } from "../policy.ts";
import { readThreadSamples, requestTitle } from "../worker.ts";

const inputEntry = (id: number, text: string): EntryRecord =>
	({
		id,
		kind: INPUT_ENTRY,
		data: { author: { kind: "person", person: "p1", name: "Alex" } },
		model: [
			{
				role: "user",
				content: [
					{ type: "text", text: "<sender/>" },
					{ type: "text", text },
				],
			},
		],
	}) as unknown as EntryRecord;

const toolEntry = (id: number): EntryRecord =>
	({
		id,
		kind: "pi.tool.result",
		model: [{ role: "toolResult", content: [{ type: "text", text: "tool output" }] }],
	}) as unknown as EntryRecord;

it("reproduit le piège des pages de 100 entrées et prouve que le digest voit tout le fil", async () => {
	// 40 messages humains séparés par 60 entrées d'outils : la dernière page de 100 brutes ne contient qu'1 message humain.
	const entries: EntryRecord[] = [];
	let id = 1;
	for (let turn = 0; turn < 40; turn++) {
		entries.push(inputEntry(id++, `Sujet utilisateur numéro ${turn} ${turn === 0 ? "PLUGIN TITRES INITIAL" : ""}`));
		for (let tool = 0; tool < 60; tool++) entries.push(toolEntry(id++));
	}

	const fakeFetch = async (query: { order: "ascending" | "descending" }, limit: number, cursor: unknown) => {
		const offset = typeof cursor === "number" ? cursor : 0;
		const ordered = query.order === "ascending" ? entries : [...entries].reverse();
		const items = ordered.slice(offset, offset + limit);
		const nextOffset = offset + items.length;
		return { items, next: nextOffset < ordered.length ? (nextOffset as never) : undefined };
	};

	const naiveLastPage = await fakeFetch({ order: "descending" }, 100, undefined);
	const userTextsOnLastRawPage = naiveLastPage.items.filter((e) => e.kind === INPUT_ENTRY).length;
	assert.equal(userTextsOnLastRawPage, 1);

	const samples = await readThreadSamples(fakeFetch, {} as never);
	const earlyUserTexts = samples.early.filter((t) => t.role === "user").map((t) => t.text);
	const recentUserTexts = samples.recent.filter((t) => t.role === "user").map((t) => t.text);

	assert.ok(earlyUserTexts[0]?.includes("PLUGIN TITRES INITIAL"));
	assert.ok(recentUserTexts.length >= 24, `seulement ${recentUserTexts.length} messages humains récents lus`);
	assert.ok(recentUserTexts.some((t) => t.includes("numéro 39")));

	const digest = buildThreadDigest(samples.early, samples.recent);
	assert.ok(digest.includes("PLUGIN TITRES INITIAL"));
	assert.ok(digest.includes("numéro 39"));
	assert.ok(digest.includes("OPENING"));
	assert.ok(digest.length < 20_000);

	const prompt = buildTitlePrompt("Ancien titre", digest, "auto", 30);
	assert.doesNotMatch(prompt, /Demo/);
	assert.ok(prompt.includes("HARD LIMIT"));
	assert.ok(prompt.includes("30"));
});

it("follows the conversation language rather than the UI or previous title", () => {
	for (const text of ["Fix the video loader", "Corrige le chargement vidéo"]) {
		const digest = buildThreadDigest([{ role: "user", text }], [{ role: "assistant", text: "OK" }]);
		const prompt = buildTitlePrompt("Old title", digest, "auto");
		assert.ok(prompt.includes(text));
		assert.match(prompt, /English for English conversations and French for French conversations/);
		assert.match(prompt, /If unclear, use English/);
		assert.doesNotMatch(prompt, /in French,|French label|French phrase|Utilisateur|Titre actuel/);
	}
});

it("utilise la variante courte sans deuxième appel", async () => {
	let calls = 0;
	const result = await requestTitle("sujet", 30, new AbortController().signal, async () => {
		calls++;
		return JSON.stringify({
			title: "Renommage automatique des sessions",
			shortTitle: "Titres des sessions",
			kind: "refine",
		});
	});
	assert.equal(result?.title, "Titres des sessions");
	assert.equal(calls, 1);
});

it("redemande une reformulation une seule fois puis renonce si nécessaire", async () => {
	for (const retry of ["Menu vidéo", "Menus de la"]) {
		const prompts: string[] = [];
		const result = await requestTitle("sujet", 12, new AbortController().signal, async (prompt) => {
			prompts.push(prompt);
			return JSON.stringify({ title: prompts.length === 1 ? "Réglage des menus" : retry, kind: "refine" });
		});
		assert.equal(prompts.length, 2);
		assert.match(prompts[1]!, /Rewrite in the user’s language.*12 characters/);
		assert.equal(result?.title ?? null, retry === "Menu vidéo" ? retry : null);
	}
});

it("n'appelle pas le fournisseur si la demande est annulée et ignore une réponse tardive, même valide", async () => {
	const controller = new AbortController();
	let calls = 0;
	const complete = async () => {
		calls++;
		controller.abort();
		return JSON.stringify({ title: "Trop tard" });
	};
	assert.equal(await requestTitle("sujet", 30, controller.signal, complete), null);
	assert.equal(await requestTitle("sujet", 30, controller.signal, complete), null);
	assert.equal(calls, 1);
});

it("ne réessaie pas si le délai est écoulé", async () => {
	const controller = new AbortController();
	let calls = 0;
	const result = await requestTitle("sujet", 30, controller.signal, async () => {
		calls++;
		controller.abort();
		return "{}";
	});
	assert.equal(result, null);
	assert.equal(calls, 1);
});
