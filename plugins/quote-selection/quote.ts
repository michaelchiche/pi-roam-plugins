// Pi Roam 1.10's native quote chip. The composer turns `text` into a Markdown
// blockquote at send time, even if the person adds words on either side.
export function quoteChip(selection: string) {
	const excerpt = selection
		.replace(/\r\n?|\u2028|\u2029/g, "\n")
		.replace(/^\n+/, "")
		.trimEnd();
	const label = excerpt.trim().replace(/\s+/g, " ");
	if (!label) return null;
	return {
		kind: "quote" as const,
		id: `quote:selection:${crypto.randomUUID()}`,
		label: label.length <= 160 ? label : `${label.slice(0, 159).replace(/[\uD800-\uDBFF]$/, "")}…`,
		text: `Extrait de la réponse de l’assistant (contexte uniquement) :\n${excerpt}`,
	};
}
