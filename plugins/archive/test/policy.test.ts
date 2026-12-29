import assert from "node:assert/strict";
import { it } from "node:test";
import type { PersonId } from "@earendil-works/pi-roam/v1";
import { type ConversationKey, INPUT_ENTRY } from "@earendil-works/pi-roam/v1/harness";
import type { ConversationView } from "@earendil-works/pi-roam/v1/web";
import { COMPLETION_MARK, COMPLETION_TOOL } from "../plugin.ts";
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

const work = input("Parfait, livre la correction et vérifie le déploiement.");
const done = assistant("C’est déjà fait ! La mise à jour est active. Tu peux tester dès maintenant.");
const signalCall = { type: "toolCall", id: "finish-1", name: COMPLETION_TOOL, arguments: {} };
function call(...calls: unknown[]) {
	return { kind: "pi.assistant", model: [{ role: "assistant", stopReason: "toolUse", content: calls }] };
}
function receipt(overrides: object = {}) {
	return {
		kind: "pi.tool-result",
		model: [
			{
				role: "toolResult",
				toolCallId: signalCall.id,
				toolName: COMPLETION_TOOL,
				isError: false,
				details: COMPLETION_MARK,
				...overrides,
			},
		],
	};
}
const report = [call(signalCall), receipt()];
const offer = (entries: unknown[]) => candidate(activity, conversation, view(entries), person, 101);

it("uses a final completion report rather than matching the wording of a task or its answer", () => {
	assert.equal(offer([work, done]), undefined);
	assert.ok(offer([work, { kind: "pi.system", model: [{ role: "system" }] }, ...report, done]));
	assert.deepEqual(offer([work, ...report, done]), { id: 9, expires: 100 + lifetime });
	const release = input("C’est parfait, merge la PR et déploie.");
	const verified = assistant("C’est déjà fait ! PR fusionnée. Version déployée et vérifiée. Aucune erreur.");
	assert.equal(offer([release, verified]), undefined);
	assert.ok(offer([release, ...report, verified]));
	assert.ok(offer([input("Prepare the release notes."), ...report, assistant("The notes are saved.")]));
	assert.ok(offer([work, ...report, assistant("Deployed. 64 passed, 0 failed.")]));
	const check = { ...signalCall, name: "check", id: "check-1" };
	assert.ok(
		offer([
			work,
			call(check),
			receipt({ toolName: check.name, toolCallId: check.id, details: null }),
			...report,
			done,
		]),
	);
});

it("requires a successful, standalone tool call and its matching receipt, never words or a stale signal", () => {
	const other = { ...signalCall, name: "check", id: "check-1" };
	const aborted = call(signalCall);
	aborted.model[0].stopReason = "aborted";
	for (const entries of [
		[work, assistant(`${COMPLETION_TOOL} ${COMPLETION_MARK}`)],
		[work, receipt(), done],
		[work, call(signalCall), done],
		[work, aborted, receipt(), done],
		[assistant(result), input(signOff), call(signalCall), assistant(ok)],
		[input("Fusionne"), call(signalCall), receipt({ toolName: other.name }), assistant("PR fusionnée et vérifiée.")],
		[work, call(signalCall), receipt({ isError: true }), done],
		[work, call(signalCall), receipt({ details: "unrelated" }), done],
		[work, call(signalCall), receipt({ toolCallId: "wrong" }), done],
		[work, call({ ...signalCall, id: "" }), receipt({ toolCallId: "" }), done],
		[work, call(signalCall), receipt({ toolName: other.name }), done],
		[work, call({ ...signalCall, name: "other" }), receipt(), done],
		[work, call(other, signalCall), receipt(), done],
		[work, ...report, call(other), receipt({ toolName: other.name, toolCallId: other.id }), done],
		[work, ...report, done, input("Another task"), done],
		[work, ...report, input("One more change"), done],
		[work, ...report],
		[work, ...report, assistant("")],
		[work, ...report, assistant("Deployment is still pending.")],
		[work, ...report, assistant("Le déploiement a échoué.")],
		[work, ...report, assistant("Je n’ai pas déployé la version.")],
		[work, ...report, assistant("Merged but not deployed.")],
		[work, ...report, assistant("On continue ?")],
		[work, ...report, assistant("La PR est ouverte.")],
		[work, ...report, assistant("Je vais archiver cette discussion.")],
	])
		assert.equal(offer(entries), undefined, JSON.stringify(entries));
});

it("retains the person, main conversation, idle, queue and expiry gates on a reported completion", () => {
	const entries = [work, ...report, done];
	assert.equal(offer([{ ...work, data: { ...work.data, chat: { messages: 1 } } }, ...report, done]), undefined);
	for (const author of [{ kind: "agent" }, { kind: "plugin" }, { kind: "person", person: "other" }])
		assert.equal(offer([input("Fix it", author), ...report, done]), undefined);
	assert.equal(candidate(activity, conversation, view(entries), person, 100 + lifetime), undefined);
	assert.equal(candidate(activity, conversation, view(entries, {}, [{}]), person, 101), undefined);
	assert.equal(candidate(activity, conversation, view(entries, { runFailure: {} }), person, 101), undefined);
	for (const changes of [{ busy: 1 }, { main: "2" }, { run: "running" }, { answeredAt: 99 }])
		assert.equal(
			candidate({ ...activity, summary: { ...summary, ...changes } }, conversation, view(entries), person, 101),
			undefined,
		);
});

it("understands a clean handoff in either path, including a prompt refresh after sign-off", () => {
	const system = { kind: "pi.system", model: [{ role: "system" }] };
	for (const text of [
		"Déploiement terminé. Tu n’as rien à faire de ton côté.",
		"Déploiement terminé. Il ne reste plus rien à faire.",
		"Tout est vérifié. **Rien à faire** de ton côté.",
		"Extension installée sans redémarrage. Aucune action requise.",
		"Livré. Aucune tâche en attente. Aucun test en cours.",
		"Tests réussis. Il n’y a plus rien à valider.",
		"Installed. Nothing left to do. No pending tasks.",
	]) {
		assert.equal(closes(signOff, text, ok, false), true, text);
		assert.ok(offer([assistant(text), input(signOff), system, assistant(ok)]), text);
		assert.ok(offer([work, ...report, assistant(text)]), text);
		assert.equal(offer([work, assistant(text)]), undefined, text);
	}
});
it("does not erase outstanding steps next to a reassuring phrase, even with a completion report", () => {
	for (const text of [
		"Tu n’as rien à faire de ton côté. Une revue est en attente.",
		"Il reste des tests à faire.",
		"Il reste un dernier test.",
		"Rien à faire de ton côté. Revue nécessaire.",
		"Rien à faire de ton côté. Le déploiement est en cours.",
		"Rien à faire pour toi, mais la PR est ouverte.",
		"Rien à faire, ça ne fonctionne pas.",
		"Plus rien à faire ?",
		"Aucune tâche en attente. Il faut encore déployer.",
		"Nothing left to do on your end. Review required.",
	]) {
		assert.equal(closes(signOff, text, ok, false), false, text);
		assert.equal(offer([work, ...report, assistant(text)]), undefined, text);
	}
});
