import { defineFacet, PI_WORKSPACE, Translations, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { CodingApp, Project } from "@earendil-works/pi-roam/v1/coding";
import {
	type AppProps,
	appView,
	BoltIcon,
	type ThingViewProps,
	thingPage,
	useAction,
	useHeld,
	useLinks,
	useMessages,
	useWorkspace,
} from "@earendil-works/pi-roam/v1/web";
import { Automations, AutomationsApp, DraftView, Proposal } from "./contract.ts";
import { Dashboard } from "./dashboard.tsx";
import { Language, translator } from "./language.ts";
import { messages } from "./messages.ts";
import type { Data } from "./model.ts";
export default defineFacet((_host, self) => {
	appView(self, { id: AutomationsApp, title: messages.message("app"), icon: BoltIcon, component: App });
	thingPage(self, Proposal, {
		title: messages.message("proposal"),
		icon: BoltIcon,
		views: [
			{ id: DraftView, title: messages.message("proposal"), area: "main", component: DraftScreen, read: ["draft"] },
		],
	});
	self.contribute(Translations, messages.translations);
});
function App({ path }: AppProps) {
	return <Board path={path} />;
}
function DraftScreen({ held }: ThingViewProps<typeof Proposal, ["draft"]>) {
	return <Board path={[]} draft={held.data.draft} />;
}
function Board({ path, draft }: { path: AppProps["path"]; draft?: string }) {
	const t = translator(useMessages(messages).locale);
	const hold = useHeld(Automations, {}, ["snapshot"]);
	const places = useWorkspace(PI_WORKSPACE, ["children"]);
	const links = useLinks();
	const action = useAction(hold.kind === "ready" ? hold.held : undefined);
	if (hold.kind === "unavailable")
		return (
			<p>
				{t(
					"Only owners of this instance can use Automations.",
					"Automations est réservé aux propriétaires de cette instance.",
				)}
			</p>
		);
	if (hold.kind === "failed") return <p>{hold.error}</p>;
	if (places.kind === "failed") return <p>{places.error}</p>;
	if (places.kind === "unavailable") return <p>{t("Projects unavailable.", "Projets indisponibles.")}</p>;
	if (hold.kind !== "ready" || places.kind !== "ready") return <p>{t("Loading…", "Chargement…")}</p>;
	const projects = places.held.data.children.rows
		.filter((r) => r.kind === Project.name)
		.map((r) => ({ id: r.workspace, name: r.name }));
	const current = path.findLast((p) => p.kind === Project.name);
	if (current) {
		const i = projects.findIndex((p) => p.id === current.workspace);
		if (i >= 0) projects.splice(i, 1);
		projects.unshift({ id: current.workspace, name: current.name });
	}
	const act: import("./dashboard-ui.tsx").Act = async (cmd) => {
		const result = await action.run((ctx) => hold.held.plain.act(cmd, ctx));
		if (result.kind !== "done")
			throw new Error(
				result.kind === "failed"
					? result.error
					: t("Another action is in progress.", "Une autre action est en cours."),
			);
		if (result.value) throw new Error(result.value);
	};
	const data: Data = JSON.parse(hold.held.data.snapshot);
	return (
		<Language.Provider value={t}>
			<Dashboard
				suggestion={draft ? JSON.parse(draft) : undefined}
				data={data}
				projects={projects}
				openSession={(id) =>
					links.open({ kind: "workspace", workspace: id as WorkspaceId }, { kind: "app", app: CodingApp })
				}
				act={act}
			/>
		</Language.Provider>
	);
}
