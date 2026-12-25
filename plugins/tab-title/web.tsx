import { defineFacet, type ThingId } from "@earendil-works/pi-roam/v1";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { pageHold, usePageView, useTargetNames } from "@earendil-works/pi-roam/v1/web";
import { useLayoutEffect } from "react";

// Coding keeps the previous workspace in the path on these non-conversation screens.
const otherScreens = new Set(["~new", "~settings", "~inbox"]);

/** In Coding, the focused pane is part of the session route, not the page target. */
function focusedThing(piece: readonly string[]): ThingId | undefined {
	const offset = piece[0] === "~c" ? 2 : 0;
	const id = piece[offset + 1];
	// TargetNames encodes IDs as a comma-separated list. Never pass arbitrary URL segments.
	return piece[offset] === "~thing" && id && /^[a-zA-Z0-9_-]{1,36}$/.test(id) ? (id as ThingId) : undefined;
}

function clean(name: string | undefined) {
	return name?.trim().replace(/\s+/g, " ");
}

/** Follow only the active view, independently of the visible sidebar and background panes. */
function TabTitle() {
	const page = usePageView();
	const app = page.kind === "app" && !otherScreens.has(page.piece[0]) ? page : undefined;
	const current = app?.target?.kind === "workspace" ? app.path.at(-1) : undefined;
	const session = current?.kind === SessionWorkspace.name ? current : undefined;
	const pane = app && session ? focusedThing(app.piece) : undefined;
	const names = useTargetNames(pane ? { things: [pane], at: session?.workspace } : {});
	const direct = page.kind === "target" ? page : app;
	const thingName = clean(
		pane ? names.things.get(pane)?.name : direct?.target?.kind === "thing" ? direct.end : undefined,
	);
	const sessionName = clean(session?.name);
	const name =
		thingName && sessionName && thingName !== sessionName
			? `${thingName} — ${sessionName}`
			: thingName || sessionName;

	useLayoutEffect(() => {
		if (!name) return;
		const previous = document.title;
		const title = `${name} — Pi Roam`;
		document.title = title;
		return () => {
			if (document.title === title) document.title = previous;
		};
	}, [name]);
	return null;
}

export default defineFacet((_host, self) => {
	pageHold(self, TabTitle);
});
