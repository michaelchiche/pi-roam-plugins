import type { PersonId } from "@earendil-works/pi-roam/v1";
import { INPUT_ENTRY, inputAuthor, saidParts } from "@earendil-works/pi-roam/v1/harness";
import { ChatEntry } from "@earendil-works/pi-roam/v1/sessions";
import type { EntryRecord } from "@earendil-works/pi-roam/v1/web";

export type Id = EntryRecord["id"];
export type Mark = { id: Id; text: string };

export const PREVIEW_LENGTH = 160;

// Stop as soon as the preview is full. Copy short runs of characters instead of retaining a
// slice backed by a potentially very large prompt in a long-lived slot.
export const excerpt = (raw: string) => {
	let text = "";
	let space = false;
	for (const char of raw) {
		if (/\s/u.test(char)) {
			space = text.length > 0;
			continue;
		}
		if (space) {
			text += " ";
			space = false;
		}
		text += char;
		if (text.length > PREVIEW_LENGTH) {
			return `${text.slice(0, PREVIEW_LENGTH - 1).toWellFormed()}…`;
		}
	}
	return text;
};

// Like the transcript, use the stored sender and only what the person said,
// never model context, mention expansions or plugin-generated entries.
export function own(entries: readonly EntryRecord[], reader: PersonId): Mark[] {
	const marks: Mark[] = [];
	for (const entry of entries) {
		const { id } = entry;
		if (ChatEntry.is(entry)) {
			if (entry.data.author.person === reader) marks.push({ id, text: excerpt(entry.data.said) });
			continue;
		}
		if (entry.kind !== INPUT_ENTRY) continue;
		const author = inputAuthor(entry);
		const message = entry.model?.[0];
		if (
			author?.kind !== "person" ||
			author.person !== reader ||
			message?.role !== "user" ||
			typeof message.content === "string"
		)
			continue;
		const text = saidParts(message.content, entry)
			.map((part) => (part.type === "text" ? part.text : ""))
			.join(" ");
		marks.push({ id, text: excerpt(text) });
	}
	return marks;
}

export function merge(previous: Mark[], incoming: Mark[]) {
	const map = new Map(previous.map((mark) => [mark.id, mark]));
	for (const mark of incoming) map.set(mark.id, mark);
	if (previous.length === map.size && previous.every((mark) => map.get(mark.id)?.text === mark.text)) return previous;
	return Array.from(map.values()).sort((a, b) => a.id - b.id);
}
