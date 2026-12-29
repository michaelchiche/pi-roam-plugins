import type { PersonId } from "@earendil-works/pi-roam/v1";
import {
	type ConversationKey,
	INPUT_ENTRY,
	inputAuthor,
	inputChat,
	inputMentions,
	saidParts,
} from "@earendil-works/pi-roam/v1/harness";
import type { ConversationView, EntryRecord, LiveState } from "@earendil-works/pi-roam/v1/web";
import { COMPLETION_MARK, COMPLETION_TOOL } from "./plugin.ts";

// Without a report, only two narrow text-based fallbacks can qualify.
function normalize(text: string) {
	return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, " ").trim();
}
const signOff =
	/^(?:(?:ok|parfait|super|merci|great|thanks)[,!. ]+)?(?:c'est (?:bon pour moi|tout|termine|regle|resolu|parfait|valide)|tout (?:est bon|fonctionne|marche)|ca (?:fonctionne|marche|me va)|on (?:a fini|peut (?:clore|conclure|s'arreter la))|rien d'autre|c'est bon[,!. ]+merci|(?:parfait|nickel|impeccable)[,!. ]+merci|that's (?:all|it)|all done|(?:it|that) works(?: now)?|looks good[,!. ]+thanks|we're done|problem solved)(?:[,!. ]+(?:merci(?: beaucoup)?|thanks|thank you))?[!. ]*$/;
const unresolved =
	/\?|\b(?:mais|sauf|reste|restent|encore|ensuite|prochaine etape|a faire|a suivre|a (?:re)?voir|a (?:re)?tester|a valider|a confirmer|a fusionner|a relire|attends?|attente|en cours|en suspens|pour l'instant|si tu|a toi|je continue|je poursuis|je lance|je reviens|je te tiens|je vais|je peux|il faut|tu peux|dois|faut|bloqu\w*|echec\w*|echoue\w*|impossible|non|pas|jamais|sans|probleme|erreur\w*|partiel\w*|brouillon|provisoire|propos\w*|revue|review|pending|waiting|awaiting|still|next|todo|to do|i'll|i will|if you|let me know|but|need\w*|should|not|cannot|failed|failure|error\w*|draft|open|in progress|ongoing|blocked|unresolved|remaining|discussion archivee|conversation archived)\b|n't\b/;
const openPr = /\b(?:pr|pull request|mr)\b.{0,70}\b(?:ouvert\w*|creee?|pre[tv]\w*|publiee?|opened|ready|created)\b/;
const archivePrompt = /\b(?:archiver|archive) (?:ce|cette|la|the|this)\b/;
// Cancel only specific, negated status phrases. A following clause can still report
// outstanding work, including in an answer accompanied by a completion signal.
function statusText(text: string) {
	return text
		.replace(/[*`]/g, "")
		.replace(/\b(?:0|aucun|aucune|zero|sans|no) (?:echecs?|erreurs?|failures?|errors?|failed)\b/g, "ok")
		.replace(
			/\b(?:(?:il )?ne reste (?:plus )?)?rien (?:d'autre )?a (?:faire|confirmer|valider|tester|deployer|fusionner)\b/g,
			"ok",
		)
		.replace(/\b(?:aucun(?:e)?|0) (?:actions?|taches?|tests?|decisions?|revues?) (?:en attente|en cours)\b/g, "ok")
		.replace(/\bsans (?:redemarrage|interruption)\b/g, "ok")
		.replace(/\b(?:nothing (?:left )?to do|no pending (?:tasks|actions|reviews))\b/g, "ok");
}
const outstanding =
	/\b(?:il (?:me |te |nous )?reste|il faut encore|a faire|a deployer|revue (?:est )?(?:necessaire|requise)|ne (?:fonctionne|marche) (?:pas|plus)|review (?:is )?(?:needed|required)|still to do)\b/;
function clear(text: string) {
	const status = statusText(text);
	return (
		text.length > 0 &&
		text.length <= 6000 &&
		!outstanding.test(status) &&
		!unresolved.test(status) &&
		!openPr.test(status)
	);
}
export function closes(request: string, previous: string, reply: string, usedTool: boolean) {
	const input = normalize(request);
	const answer = normalize(reply).replace(/[*_]/g, "");
	if (input.length > 300 || !clear(answer) || archivePrompt.test(answer)) return false;
	if (!usedTool)
		return signOff.test(input) && previous.length <= 6000 && clear(normalize(previous)) && answer.length <= 240;
	// A tutorial, a plan, or just opening a PR isn't a verified merge. Require an imperative,
	// a successful tool result in this turn, and an affirmative result, not a quoted example.
	return (
		/^(?:(?:ok|please|vas-y)[, ]+)?(?:fusionne|merge|verifie la fusion|check the merge)\b/.test(input) &&
		!/[?;]|\b(?:si|puis|apres|ensuite|if|then|pas|not)\b|\b(?:et|and) (?!verifie\b|verify\b|check\b)/.test(input) &&
		/^(?:(?:la |the )?(?:pr|mr|pull request)(?: #?\d+)? (?:a ete |est |was |is |has been )?)?(?:fusionnee?|merged)\b/.test(
			answer,
		) &&
		/\b(?:verifiee?|verified|checks passed|tests passes|tests reussis)\b/.test(answer)
	);
}

function finalText(entry: EntryRecord | undefined) {
	const m = entry?.model?.[0];
	if (
		entry?.kind !== "pi.assistant" ||
		m?.role !== "assistant" ||
		m.stopReason !== "stop" ||
		m.content.some((p) => p.type === "toolCall")
	)
		return "";
	return m.content
		.map((p) => (p.type === "text" ? p.text : ""))
		.join("")
		.trim();
}

// Only accept the last round, issued alone and paired by call id. A quoted tool name,
// a result from another tool or a call followed by more work cannot mark a turn done.
function completionRound(call: EntryRecord | undefined, result: EntryRecord | undefined) {
	const message = call?.model?.[0];
	const receipt = result?.model?.[0];
	if (
		call?.kind !== "pi.assistant" ||
		message?.role !== "assistant" ||
		message.stopReason !== "toolUse" ||
		result?.kind !== "pi.tool-result" ||
		receipt?.role !== "toolResult" ||
		receipt.toolName !== COMPLETION_TOOL ||
		receipt.isError !== false
	)
		return false;
	const calls = message.content.filter((part) => part.type === "toolCall");
	return (
		calls.length === 1 &&
		calls[0]?.name === COMPLETION_TOOL &&
		!!calls[0].id &&
		calls[0].id === receipt.toolCallId &&
		receipt.details === COMPLETION_MARK
	);
}

// The signal supplies the positive decision, not a particular wording or answer length.
// Obvious contradictions in the final reply still veto a premature report.
function contradictsReport(reply: string) {
	const text = statusText(normalize(reply).replace(/[*_`]/g, ""));
	return (
		archivePrompt.test(text) ||
		outstanding.test(text) ||
		openPr.test(text) ||
		/\b(?:(?:pas|non) (?:encore )?(?:termine|fusionne|deploye|verifie)e?|not (?:yet )?(?:done|merged|deployed|verified))\b/.test(
			text,
		) ||
		/[?？]$|\b(?:en attente|en cours|a confirmer|a valider|a fusionner|a deployer|bloque[es]*|echecs?|echoue[es]*|pending|awaiting|still running|in progress|blocked|failed|failures?)\b/.test(
			text,
		)
	);
}

export const lifetime = 12 * 60 * 60 * 1000;
export function candidate(
	activity: { attention: string; summary: Record<string, unknown> | null },
	conversation: ConversationKey,
	view: ConversationView | null,
	person: PersonId,
	now: number,
) {
	const s = activity.summary;
	if (!view || activity.attention !== "none" || s?.main !== conversation || s.run !== "idle" || s.busy !== 0) return;
	const live = view.docs["pi.live"] as LiveState | undefined;
	const queue = view.docs["pi.inbox"]?.items;
	if (
		!live ||
		live.run ||
		live.runFailure ||
		live.compactionFailure ||
		live.generation ||
		live.tools?.length ||
		live.nestedTools?.length ||
		live.compactions?.length ||
		(queue !== undefined && (!Array.isArray(queue) || queue.length))
	)
		return;
	const entries = view.entries;
	const last = entries.at(-1);
	const answer = finalText(last);
	const time = last?.model?.[0]?.timestamp;
	if (!last || !answer || !time || s.answeredAt !== time || now < time || now - time >= lifetime) return;
	const offer = { id: last.id, expires: time + lifetime };
	const reported = completionRound(entries.at(-3), entries.at(-2));
	let tool = false;
	// Skip the final answer and, if present, the two entries of its verified tool round.
	for (let i = entries.length - (reported ? 4 : 2); i >= 0; i--) {
		const entry = entries[i];
		const m = entry.model?.[0];
		const author = inputAuthor(entry);
		if (author) {
			if (
				entry.kind !== INPUT_ENTRY ||
				author.kind !== "person" ||
				author.person !== person ||
				inputChat(entry) ||
				m?.role !== "user"
			)
				return;
			if (reported) return contradictsReport(answer) ? undefined : offer;
			if (inputMentions(entry).length || typeof m.content === "string") return;
			const parts = saidParts(m.content, entry);
			const first = parts[0];
			if (parts.length !== 1 || first?.type !== "text") return;
			return closes(first.text, finalText(entries[i - 1]), answer, tool) ? offer : undefined;
		}
		// Durable records its prompt after the first input and again when it changes.
		if (entry.kind === "pi.system" && m?.role === "system") continue;
		// A stale or incomplete report must not count as ordinary tool use for the merge fallback.
		if (m?.role === "toolResult") {
			if (m.isError !== false || m.toolName === COMPLETION_TOOL) return;
			tool = true;
		} else if (m?.role === "assistant") {
			const calls = m.content.filter((part) => part.type === "toolCall");
			if (!calls.length || calls.some((c) => c.name === COMPLETION_TOOL)) return;
		} else return;
	}
	return;
}
