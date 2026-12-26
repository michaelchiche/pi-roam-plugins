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

// A quiet thread is not necessarily finished. Only two narrow paths can qualify.
function normalize(text: string) {
	return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, " ").trim();
}
const signOff =
	/^(?:(?:ok|parfait|super|merci|great|thanks)[,!. ]+)?(?:c'est (?:bon pour moi|tout|termine|regle|resolu|parfait|valide)|tout (?:est bon|fonctionne|marche)|ca (?:fonctionne|marche|me va)|on (?:a fini|peut (?:clore|conclure|s'arreter la))|rien d'autre|c'est bon[,!. ]+merci|(?:parfait|nickel|impeccable)[,!. ]+merci|that's (?:all|it)|all done|(?:it|that) works(?: now)?|looks good[,!. ]+thanks|we're done|problem solved)(?:[,!. ]+(?:merci(?: beaucoup)?|thanks|thank you))?[!. ]*$/;
const unresolved =
	/\?|\b(?:mais|sauf|reste|restent|encore|ensuite|prochaine etape|a faire|a suivre|a (?:re)?voir|a (?:re)?tester|a valider|a confirmer|a fusionner|a relire|attends?|attente|en cours|en suspens|pour l'instant|si tu|a toi|je continue|je poursuis|je lance|je reviens|je te tiens|je vais|je peux|il faut|tu peux|dois|faut|bloqu\w*|echec\w*|echoue\w*|impossible|non|pas|jamais|sans|probleme|erreur\w*|partiel\w*|brouillon|provisoire|propos\w*|revue|review|pending|waiting|awaiting|still|next|todo|to do|i'll|i will|if you|let me know|but|need\w*|should|not|cannot|failed|failure|error\w*|draft|open|in progress|ongoing|blocked|unresolved|remaining|discussion archivee|conversation archived)\b|n't\b/;
const openPr = /\b(?:pr|pull request|mr)\b.{0,70}\b(?:ouvert\w*|creee?|pre[tv]\w*|publiee?|opened|ready|created)\b/;
function clear(text: string) {
	// A successful test summary may contain words such as “échec” or “error”.
	const status = text.replace(/\b(?:0|aucun|aucune|zero|sans|no) (?:echecs?|erreurs?|failures?|errors?)\b/g, "ok");
	return text.length > 0 && text.length <= 6000 && !unresolved.test(status) && !openPr.test(status);
}
export function closes(request: string, previous: string, reply: string, usedTool: boolean) {
	const input = normalize(request);
	const answer = normalize(reply).replace(/[*_]/g, "");
	if (input.length > 300 || !clear(answer) || /\b(?:archiver|archive) (?:ce|cette|la|the|this)\b/.test(answer))
		return false;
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
	let tool = false;
	for (let i = entries.length - 2; i >= 0; i--) {
		const entry = entries[i];
		const m = entry.model?.[0];
		const author = inputAuthor(entry);
		if (author) {
			if (
				entry.kind !== INPUT_ENTRY ||
				author.kind !== "person" ||
				author.person !== person ||
				inputChat(entry) ||
				inputMentions(entry).length ||
				m?.role !== "user" ||
				typeof m.content === "string"
			)
				return;
			const parts = saidParts(m.content, entry);
			const first = parts[0];
			if (parts.length !== 1 || first?.type !== "text") return;
			if (closes(first.text, finalText(entries[i - 1]), answer, tool))
				return { id: last.id, expires: time + lifetime };
			return;
		}
		if (m?.role === "toolResult" && m.isError === false) tool = true;
		else if (m?.role !== "assistant" || !m.content.some((p) => p.type === "toolCall")) return;
	}
	return;
}
