import { messages, type Translate } from "./messages.ts";

const MESSAGE_LIMIT = 1600;

// A snapshot of the exchange as displayed, never the agent's internal context.
// Stop at the selected answer even when it is far back in the conversation.
export function recentContext(body: Element, selection: string | undefined, t: Translate): string {
	const transcript = body.closest("[data-transcript]");
	const current = body.closest<HTMLElement>('[data-transcript-answer="final"]');
	if (!transcript || !current) return "";
	const rows = Array.from(
		transcript.querySelectorAll<HTMLElement>(
			'[data-transcript-answer="final"], [data-transcript-user="own"], [data-transcript-user="person"]',
		),
	);
	const lines: string[] = [];
	// A whole reply already has its own chip. Count it once, without
	// reading it again or treating an earlier repeat as the quoted reply.
	const whole = selection === undefined;
	const start = rows.indexOf(current) - (whole ? 1 : 0);
	const limit = whole ? 5 : 6;
	for (let i = start; i >= 0 && lines.length < limit; i--) {
		const row = rows[i];
		if (!row || row.closest("[data-transcript]") !== transcript) continue;
		if (row.hasAttribute("data-transcript-answer")) {
			const answer = row.querySelector<HTMLElement>("[data-transcript-markdown]");
			if (!answer) continue;
			const text = contextText(answer.innerText, row === current ? selection : undefined, t);
			if (text) lines.unshift(t("pi", text));
		} else {
			// Chat-only and queued messages have a footer. Only take the person's
			// prose, not previous quote chips, attachments or plugin-rendered cards.
			if (
				row.hasAttribute("data-pending") ||
				row.children.length !== 1 ||
				row.querySelector("[data-transcript-drawn]")
			)
				continue;
			const text = contextText(Array.from(row.querySelectorAll("p"), (p) => p.innerText).join("\n"));
			if (text) lines.unshift(t(row.dataset.transcriptUser === "own" ? "me" : "participant", text));
		}
	}
	return lines.join("\n\n");
}

// Never mark a different occurrence when the same phrase appears twice.
// Keep the full selection in its own chip, even for very long answers.
export function contextText(raw: string, selection?: string, t: Translate = messages) {
	let text = raw.replace(/\r\n?|\u2028|\u2029/g, "\n").trim();
	const excerpt = selection?.trim();
	if (text === excerpt) return "";
	let center = 0;
	if (excerpt && text.indexOf(excerpt) === text.lastIndexOf(excerpt)) {
		center = Math.max(0, text.indexOf(excerpt));
		text = text.replace(excerpt, t("marker"));
	}
	if (text.length <= MESSAGE_LIMIT) return text;
	const start = Math.max(0, Math.min(center - MESSAGE_LIMIT / 2, text.length - MESSAGE_LIMIT));
	const end = start + MESSAGE_LIMIT;
	return `${start ? "…" : ""}${text.slice(start, end).toWellFormed()}${end < text.length ? "…" : ""}`;
}
