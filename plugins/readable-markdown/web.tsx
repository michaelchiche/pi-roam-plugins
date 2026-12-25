// The page facet: one style sheet for the whole page, so every Markdown it renders — Markdown documents, a
// transcript's answers, comments — reads at a glance. A page hold lives as long as the page does.
import { defineFacet } from "@earendil-works/pi-roam/v1";
import { pageHold } from "@earendil-works/pi-roam/v1/web";

// Unlayered on purpose: elanor-markdown's own rules sit in `@layer elanor.markdown`, and an unlayered rule wins
// over a layered one whatever its specificity. The root is matched by its CSS-module name prefix, not its hash.
const css = `
[class*="markdown-module_root"] :is(h1, h2, h3, h4, h5, h6) {
	line-height: 1.2;
	scroll-margin-block-start: 1.5rem;
}
[class*="markdown-module_root"] h1 {
	font-size: 1.65em;
	font-weight: 700;
	margin-block: 1.4em 0.6em;
	padding-block-end: 0.3em;
	border-block-end: 2px solid var(--semantic-color-border-primary);
}
[class*="markdown-module_root"] h2 {
	font-size: 1.35em;
	font-weight: 600;
	margin-block: 1.8em 0.6em;
	padding-inline-start: 0.55em;
	border-inline-start: 4px solid var(--semantic-color-border-information);
}
[class*="markdown-module_root"] h3 {
	font-size: 1.15em;
	font-weight: 600;
	margin-block: 1.4em 0.4em;
}
[class*="markdown-module_root"] h4 {
	font-size: 1.05em;
	font-weight: 600;
	margin-block: 1.2em 0.3em;
}
[class*="markdown-module_root"] :is(h1, h2, h3, h4):first-child {
	margin-block-start: 0.2em;
}
[class*="markdown-module_root"] strong {
	font-weight: 650;
}
[class*="markdown-module_root"] hr {
	border: 0;
	border-block-start: 1px dashed var(--semantic-color-border-secondary);
	margin-block: 1.6em;
}
[class*="markdown-module_root"] blockquote {
	margin-inline-start: 0;
	padding-inline-start: 0.9em;
	border-inline-start: 3px solid var(--semantic-color-border-information);
	color: var(--semantic-color-text-secondary);
}
[class*="markdown-module_root"] table {
	font-size: 0.95em;
}
[class*="markdown-module_root"] thead th {
	font-weight: 650;
	border-block-end: 2px solid var(--semantic-color-border-primary);
}
[class*="markdown-module_root"] tbody tr:nth-child(even) {
	background-color: var(--semantic-color-background-fill-secondary);
}
`;

/** Renders nothing but a style element. */
function MarkdownTheme() {
	return <style data-readable-markdown>{css}</style>;
}

export default defineFacet((_host, self) => {
	pageHold(self, MarkdownTheme);
});
