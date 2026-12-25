import { defineFacet, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { pageHold, usePageView, useWorkspace } from "@earendil-works/pi-roam/v1/web";
import { useEffect } from "react";
import { animateFavicon } from "./favicon.ts";

export default defineFacet((_host, self) => {
	pageHold(self, SessionActivity);
});

// Like satochiche.tabtitle, ignore routes that keep a session in the path but don't show it.
const otherScreens = new Set(["~new", "~settings", "~inbox"]);
const ACTIVITY = ["activity"] as const;

function SessionActivity() {
	const page = usePageView();
	if (page.kind !== "app" || page.target?.kind !== "workspace" || otherScreens.has(page.piece[0])) return null;
	const current = page.path.at(-1);
	return current?.kind === SessionWorkspace.name ? (
		<ActivityIcon key={current.workspace} session={current.workspace} />
	) : null;
}

function ActivityIcon({ session }: { readonly session: WorkspaceId }) {
	const hold = useWorkspace(session, ACTIVITY);
	const working = hold.kind === "ready" && hold.held.data.activity.attention === "working";
	useEffect(() => {
		if (working) return animateFavicon();
	}, [working]);
	return null;
}
