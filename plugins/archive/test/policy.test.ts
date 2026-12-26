import assert from "node:assert/strict";
import { it } from "node:test";
import type { PersonId } from "@earendil-works/pi-roam/v1";
import { type ConversationKey, INPUT_ENTRY } from "@earendil-works/pi-roam/v1/harness";
import type { ConversationView } from "@earendil-works/pi-roam/v1/web";
import { candidate, closes, lifetime } from "../policy.ts";

const result = "Le correctif est installé. Tests réussis.";
const ok = "Avec plaisir !";
const signOff = "C’est bon, merci !";
it("requires an explicit sign-off after a result, not politeness, a continuation or a quotation", () => {
	for (const input of [
		signOff,
		"Merci, c’est réglé.",
		"On peut s’arrêter là.",
		"Tout fonctionne !",
		"C'est bon pour moi.",
		"It works now, thanks!",
		"That's all.",
		"Nickel, merci !",
	])
		assert.equal(closes(input, result, ok, false), true, input);
	for (const input of [
		"",
		"OK",
		"merci",
		"Merci beaucoup !",
		"yes",
		"Ça marche ?",
		"C'est bon, merci mais il manque un test",
		"Merci, mais…",
		"Parfait merci. On passe à la suite.",
		"Archiver",
		"do it",
		"Réponds ‘c’est terminé’",
		"`That's all`",
		"Everything is broken",
		"Thanks, can you check again?",
	])
		assert.equal(closes(input, result, ok, false), false, input);
	assert.equal(closes(signOff, "Extension installée, 6 tests réussis, 0 échec.", ok, false), true);
	assert.equal(closes(signOff, result, "Je vais archiver cette discussion.", false), false);
	assert.equal(closes(signOff, "", ok, false), false);
	assert.equal(closes(signOff, result, ok, true), false);
});
it("vetoes questions, review, pending work, failures and interim steps on either side", () => {
	for (const text of [
		"La PR est ouverte.",
		"En attente de validation.",
		"Je continue les tests.",
		"Prochaine étape : déployer.",
		"On fusionne ?",
		"Je vais regarder.",
		"Une revue est nécessaire.",
		"Tests en cours.",
		"Ça a échoué.",
		"Le build reste bloqué.",
		"PR ready for review.",
		"Pending approval.",
		"I’ll continue.",
		"Still running.",
		"Needs input.",
		"Not done.",
		"Do you want me to continue?",
	]) {
		assert.equal(closes(signOff, text, ok, false), false, text);
		assert.equal(closes(signOff, result, text, false), false, text);
	}
});
it("does not infer a verified merge from instructions, examples, a missing check or an ongoing job", () => {
	const merged = "**PR #42 fusionnée et vérifiée** sur main.";
	assert.equal(closes("Fusionne la PR #42", "", merged, true), true);
	assert.equal(closes("Please merge", "", "Merged and verified.", true), true);
	for (const input of [
		"Explique comment fusionner",
		"Merge?",
		"Fusionne puis déploie",
		"Fusionne et lance les tests",
		"Merge if possible",
		"Ne fusionne pas",
	])
		assert.equal(closes(input, "", merged, true), false, input);
	for (const answer of [
		"PR fusionnée.",
		"PR non fusionnée et vérifiée.",
		"Exemple : PR fusionnée et vérifiée.",
		`${merged} CI en cours.`,
		`${merged} Déploiement en attente.`,
		"Merged but not verified.",
	])
		assert.equal(closes("Fusionne", "", answer, true), false, answer);
	assert.equal(closes("Fusionne", "", merged, false), false);
});
const person = "alex" as PersonId;
const conversation = "1" as ConversationKey;
const summary = { run: "idle", main: conversation, busy: 0, answeredAt: 100 };
const activity = { attention: "none", summary };
function assistant(text: string) {
	return {
		kind: "pi.assistant",
		id: 9,
		model: [{ role: "assistant", stopReason: "stop", timestamp: 100, content: [{ type: "text", text }] }],
	};
}
function input(text: string, author: object = { kind: "person", person }) {
	return {
		kind: INPUT_ENTRY,
		data: { author },
		model: [
			{
				role: "user",
				content: [
					{ type: "text", text: "sender" },
					{ type: "text", text },
				],
			},
		],
	};
}
function view(
	entries: unknown[] = [assistant(result), input(signOff), assistant(ok)],
	live: object = {},
	queue: unknown[] = [],
) {
	return { docs: { "pi.live": live, "pi.inbox": { items: queue } }, entries } as unknown as ConversationView;
}
it("uses only an idle, current, successfully completed main turn", () => {
	const test = (v: ConversationView) => candidate(activity, conversation, v, person, 101);
	assert.deepEqual(test(view()), { id: 9, expires: 100 + lifetime });
	assert.equal(candidate(activity, conversation, view(), person, 100 + lifetime), undefined);
	for (const attention of ["working", "failed", "needs-you"])
		assert.equal(candidate({ attention, summary }, conversation, view(), person, 101), undefined);
	for (const extra of [{ busy: 1 }, { main: "2" }, { run: "stopped" }, { answeredAt: 99 }])
		assert.equal(
			candidate({ ...activity, summary: { ...summary, ...extra } }, conversation, view(), person, 101),
			undefined,
		);
	for (const live of [
		{ run: {} },
		{ runFailure: {} },
		{ generation: {} },
		{ tools: [{}] },
		{ nestedTools: [{}] },
		{ compactions: [{}] },
	])
		assert.equal(test(view(undefined, live)), undefined);
	assert.equal(test(view(undefined, {}, [{}])), undefined);
	assert.equal(test(view([assistant(result), input(signOff), assistant(ok), input("other work")])), undefined);
	for (const author of [{ kind: "agent" }, { kind: "plugin" }, { kind: "person", person: "other" }])
		assert.equal(test(view([assistant(result), input(signOff, author), assistant(ok)])), undefined);
});
it("checks the tool turn and rejects errors and interleaved instructions", () => {
	const call = { kind: "pi.assistant", model: [{ role: "assistant", content: [{ type: "toolCall" }] }] };
	const reply = assistant("La PR a été fusionnée et vérifiée.");
	const test = (isError: boolean) =>
		candidate(
			activity,
			conversation,
			view([input("Fusionne"), call, { model: [{ role: "toolResult", isError }] }, reply]),
			person,
			101,
		);
	assert.ok(test(false));
	assert.equal(test(true), undefined);
	assert.equal(
		candidate(
			activity,
			conversation,
			view([assistant(result), input(signOff), input(signOff), assistant(ok)]),
			person,
			101,
		),
		undefined,
	);
});
