import { Button, Marker, SearchDialog, Stack, Text } from "@earendil-works/elanor-react";
import { defineFacet, PI_WORKSPACE, QUERY_MAX, RolePlaces, Translations, wordsOf } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import type { SearchHit } from "@earendil-works/pi-roam/v1/search";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	ChatBubbleIcon,
	type Command,
	command,
	ForumIcon,
	pageHold,
	useCommand,
	useComponent,
	useHeld,
	useLinks,
} from "@earendil-works/pi-roam/v1/web";
import { CommandResultContent, useCommandMenuQuery } from "@earendil-works/pi-roam/v1/web/commands";
import { useRoute } from "@earendil-works/pi-roam/v1/web/kit";
import { TranscriptEntryLink } from "@earendil-works/pi-roam/v1/web/transcript";
import { useState } from "react";
import { inProject, projectOptions, useFolders, useLocationFilters } from "./locations.tsx";
import { messages } from "./messages.ts";
import { registerPassages } from "./native.ts";
import { finder } from "./plugin.ts";
import { excerpt, type Group, LIMIT, results, type Scope } from "./results.ts";
import styles from "./search.module.css";
import { useSearch } from "./use-search.ts";

const find: Command = {
	id: finder.id("find"),
	title: messages.message("title"),
	icon: ForumIcon,
	keys: ["mod+shift+f"],
	priority: 1,
	forQuery: { title: () => messages.message("query"), placeholder: messages.message("placeholder") },
};
export default defineFacet((_host, self) => {
	self.contribute(Translations, messages.translations);
	command(self, find);
	pageHold(self, function Hold() {
		const link = useComponent(TranscriptEntryLink);
		useCommand(find, link ? () => ({ page: <Finder /> }) : undefined);
		return null;
	});
	registerPassages(self);
});
const PLACES = { under: PI_WORKSPACE, kind: SessionWorkspace.name, containers: false, makes: "", activity: true };
const PROJECTS = { ...PLACES, kind: Project.name, activity: false };
const LIST = ["list"] as const;
const filters = { all: "Tout", user: "Demandes", assistant: "Réponses", title: "Titres" } as const;
function Finder() {
	const query = useCommandMenuQuery().trim();
	const [scope, setScope] = useState<Scope>("all");
	const [retry, setRetry] = useState(0);
	const locations = useLocationFilters();
	const words = wordsOf(query);
	return (
		<>
			<div className={styles.filters}>
				{(Object.keys(filters) as Scope[]).map((id) => (
					<Button
						key={id}
						data-filter={id}
						aria-pressed={scope === id}
						density="compact"
						hierarchy={scope === id ? "secondary" : "tertiary"}
						onKeyDown={(event) => {
							if (event.key === "Enter") event.stopPropagation();
						}}
						onClick={() => setScope(id)}
					>
						{filters[id]}
					</Button>
				))}
			</div>
			{query.length > QUERY_MAX ? (
				<SearchDialog.Message>Limite de {QUERY_MAX} caractères.</SearchDialog.Message>
			) : query && !words.length ? (
				<SearchDialog.Message>Saisis au moins un mot.</SearchDialog.Message>
			) : (
				<Matches
					locations={locations}
					key={retry}
					query={query}
					scope={scope}
					words={words}
					retry={() => setRetry(retry + 1)}
				/>
			)}
		</>
	);
}
function Matches({
	query,
	scope,
	words,
	retry,
	locations,
}: {
	query: string;
	scope: Scope;
	words: string[];
	retry: () => void;
	locations: ReturnType<typeof useLocationFilters>;
}) {
	const route = useRoute();
	const current = route.kind === "target" || route.kind === "at" ? route.target.workspace : undefined;
	const { project, setProject } = locations;
	const places = useHeld(RolePlaces, PLACES, LIST);
	const projectList = useHeld(RolePlaces, PROJECTS, LIST);
	const projects = projectList.kind === "ready" ? projectList.held.data.list.rows : [];
	const hits = useSearch(scope === "title" ? "" : query);
	const rows = places.kind === "ready" ? places.held.data.list.rows : [];
	const ids = new Set(rows.filter((row) => inProject(row, project, projects)).map((row) => row.workspace));
	const all = results(rows, hits ?? [], query, scope, current);
	const candidates = project ? all.filter((g) => ids.has(g.id) && projectList.kind === "ready") : all;
	const folders = useFolders(candidates, locations);
	const groups = folders.filtered;
	const loading = hits === undefined || places.kind === "loading" || folders.loading;
	const error = hits === null || (places.kind !== "loading" && places.kind !== "ready");
	const count = groups.length;
	const limit = query || project || folders.active ? LIMIT : 6;
	return (
		<>
			<div className={styles.locations}>
				<select
					className={styles.select}
					data-project=""
					aria-label="Projet"
					value={project}
					disabled={projectList.kind !== "ready"}
					onChange={(event) => {
						setProject(event.target.value);
						folders.reset();
					}}
					onKeyDown={(event) => event.stopPropagation()}
				>
					<option value="">
						{projectList.kind === "ready"
							? "Tous les projets"
							: projectList.kind === "loading"
								? "Projets…"
								: "Projets indisponibles"}
					</option>
					{projectOptions(projects).map((p) => (
						<option key={p.id} value={p.id}>
							{p.label}
						</option>
					))}
					<option value="none">Hors projet</option>
				</select>
				{folders.control}
			</div>
			<output className={styles.info}>
				{loading
					? "Recherche…"
					: !query && !project && !folders.active
						? "Sessions récentes"
						: `${count > limit ? `${limit} sur ` : ""}${count} session${count === 1 ? "" : "s"}`}
				{hits?.length === LIMIT ? " · 100 premiers messages, précise ta recherche" : ""}
				{folders.unavailable > 0 && ` · ${folders.unavailable} sans dossier connu`}
			</output>
			{error && (
				<SearchDialog.Message>
					{hits === null ? "Messages indisponibles." : "Titres indisponibles."}{" "}
					<Button density="compact" hierarchy="secondary" onClick={retry}>
						Réessayer
					</Button>
				</SearchDialog.Message>
			)}
			{!loading && !error && !count && (
				<SearchDialog.Message>
					{project || folders.active
						? "Aucune session ici. Élargis les filtres de lieu."
						: !query
							? "Saisis un mot pour chercher dans les messages."
							: scope !== "all"
								? "Aucun résultat avec ce filtre. Essaie « Tout »."
								: "Aucun résultat. Essaie un seul mot ou vérifie les archives."}
				</SearchDialog.Message>
			)}
			{groups.slice(0, limit).map((group) => (
				<Session key={`${scope}/${query}/${group.id}`} group={group} current={group.id === current} words={words} />
			))}
		</>
	);
}
function Session({ group, current, words }: { group: Group; current: boolean; words: string[] }) {
	const [expanded, setExpanded] = useState(false);
	const links = useLinks();
	const extra = group.hits.length - 1;
	const title = (
		<Text render={<Marker.Label />} title={group.title}>
			{group.title || "Sans titre"}
			<SearchDialog.ResultContext>
				{group.parent && ` · ${group.parent}`}
				{current && " · Ici"}
			</SearchDialog.ResultContext>
		</Text>
	);
	if (!group.hits.length)
		return (
			<SearchDialog.Result data-session-title="" href={links.href({ kind: "workspace", workspace: group.id })}>
				<CommandResultContent icon={<ForumIcon />} timestamp={group.at}>
					{title}
				</CommandResultContent>
			</SearchDialog.Result>
		);
	return (
		<>
			{group.hits.slice(0, expanded ? undefined : 1).map((hit) => (
				<TranscriptEntryLink
					key={`${hit.conversation}/${hit.entry}`}
					session={hit.session}
					conversation={hit.conversation}
					entry={hit.entry}
				>
					{(href) => (
						<SearchDialog.Result data-session-hit={hit.role} data-pi-roam-reactivate="" href={href}>
							<CommandResultContent icon={<ChatBubbleIcon />} timestamp={hit.messageAt}>
								<Stack gap="xxSmall" align="stretch">
									{title}
									<Preview hit={hit} words={words} />
								</Stack>
							</CommandResultContent>
						</SearchDialog.Result>
					)}
				</TranscriptEntryLink>
			))}
			{extra > 0 && (
				<div className={styles.more}>
					<Button
						density="compact"
						hierarchy="tertiary"
						data-toggle-passages=""
						aria-expanded={expanded}
						onKeyDown={(event) => {
							if (event.key === "Enter") event.stopPropagation();
						}}
						onClick={() => setExpanded(!expanded)}
					>
						{expanded ? "Réduire" : `${extra} autre${extra > 1 ? "s" : ""} passage${extra > 1 ? "s" : ""}`}
					</Button>
				</div>
			)}
		</>
	);
}
function Preview({ hit, words }: { hit: SearchHit; words: string[] }) {
	return (
		<Text>
			<SearchDialog.ResultExcerpt>
				{hit.role === "user" ? "Demande" : "Réponse"} ·{" "}
				{excerpt(hit.snippet, words).map((part, i) =>
					part.match ? (
						<mark key={`${i}:${part.text}`} className={styles.highlight}>
							{part.text}
						</mark>
					) : (
						part.text
					),
				)}
			</SearchDialog.ResultExcerpt>
		</Text>
	);
}
