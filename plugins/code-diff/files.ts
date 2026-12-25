export type FileRef = { path: string; line?: number };

// Read file names from the Markdown, not the DOM: a file chip can show only the basename.
export function introducedBy(node: unknown): FileRef | undefined {
	if (!node || typeof node !== "object" || !("type" in node) || (node.type !== "heading" && node.type !== "paragraph"))
		return;
	const names: string[] = [];
	function read(value: unknown) {
		if (!value || typeof value !== "object" || !("type" in value)) return;
		if (value.type === "inlineCode" && "code" in value && typeof value.code === "string") names.push(value.code);
		if (value.type === "fileReference" && "path" in value && typeof value.path === "string") names.push(value.path);
		if ("children" in value && Array.isArray(value.children)) value.children.forEach(read);
	}
	read(node);
	const paths = names.filter(
		(name) =>
			!/[\r\n]|:\/\//.test(name) &&
			/^(?:[^`<>|]+[\\/])?(?:[^\\/\s]+\.[a-z0-9]{1,10}|Dockerfile|Makefile|\.env)(?::\d+)?$/i.test(name),
	);
	if (paths.length !== 1) return;
	const path = paths[0].replace(/:\d+$/, "");
	if (
		!/[\\/]/.test(path) &&
		!/^(?:Dockerfile|Makefile|\.env|.*\.(?:[cm]?[jt]sx?|jsonc?|mdx?|css|scss|html|py|rb|sh|rs|go|java|kt|php|vue|svelte|sql|graphql|ya?ml|toml|xml|swift|cpp|h|c|cs))$/i.test(
			path,
		)
	)
		return;
	const line = Number(/:(\d+)$/.exec(paths[0])?.[1]);
	return line ? { path, line } : { path };
}
function pathOf(header: string) {
	const raw = header.split("\t")[0].trim();
	if (raw === "/dev/null") return "";
	return raw.replace(/^"(.*)"$/, "$1").replace(/^[ab]\//, "");
}
export function patchFiles(code: string): FileRef[] {
	const files: FileRef[] = [];
	for (const section of code.split(/^(?=diff --git )/m)) {
		const header = section.split(/^@@ /m, 1)[0];
		const pair = /^--- (.+)\n\+\+\+ (.+)$/m.exec(header);
		const git = /^diff --git (?:"a\/.+?"|a\/.+?) ("?b\/.+)$/m.exec(header);
		const path = pair ? pathOf(pair[2]) || pathOf(pair[1]) : git ? pathOf(git[1]) : "";
		if (!path) continue;
		const line = Number(/^@@ -\d+(?:,\d+)? \+(\d+)/m.exec(section)?.[1]);
		files.push(line ? { path, line } : { path });
	}
	return files;
}
