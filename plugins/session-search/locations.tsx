import { Button } from "@earendil-works/elanor-react";
import type { RolePlaceRow, SessionId, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { useConversationLocation } from "@earendil-works/pi-roam/v1/web/sessions";
import { useCallback, useEffect, useState } from "react";
import { messages } from "./messages.ts";
import type { Group } from "./results.ts";
import styles from "./search.module.css";

export function projectOptions(projects: readonly RolePlaceRow[]) {
	return projects
		.map((row) => ({
			id: row.workspace,
			label:
				row.path
					.slice(1)
					.map((place) => place.name)
					.join(" / ") || row.name,
		}))
		.sort((a, b) => a.label.localeCompare(b.label));
}
export function inProject(row: RolePlaceRow, project: string, projects: readonly RolePlaceRow[]) {
	if (!project) return true;
	if (project === "none") return !row.path.some((place) => projects.some((p) => p.workspace === place.workspace));
	return row.path.some((place) => place.workspace === project);
}

type Folder = { key: string; path: string; machine: string };
type Found = (session: WorkspaceId, folder: Folder | null) => void;
// Hold only the metadata for a small batch. No session transcript is opened to find its folder.
function ReadFolder({ session, found }: { session: WorkspaceId; found: Found }) {
	const location = useConversationLocation(session as SessionId, undefined);
	const chosen = location.kind === "ready" ? location.chosen : null;
	const loading = location.kind === "loading";
	useEffect(() => {
		if (loading) return;
		found(
			session,
			chosen
				? { key: JSON.stringify([chosen.machine, chosen.folder]), path: chosen.folder, machine: chosen.machine }
				: null,
		);
	}, [session, loading, chosen, found]);
	return null;
}

// Only the results are remounted on retry or while the query is invalid.
export function useLocationFilters() {
	const [project, setProject] = useState("");
	const [selection, select] = useState<string>();
	const [known, setKnown] = useState(new Map<WorkspaceId, Folder | null>());
	const found = useCallback<Found>((id, value) => setKnown((previous) => new Map(previous).set(id, value)), []);
	return { project, setProject, selection, select, known, found };
}

export function useFolders(
	groups: readonly Group[],
	{ selection, select, known, found }: ReturnType<typeof useLocationFilters>,
) {
	const { t } = useMessages(messages);
	const pending = selection === undefined ? [] : groups.filter((g) => !known.has(g.id));
	const options = new Map<string, Folder>();
	for (const group of groups) {
		const folder = known.get(group.id);
		if (folder) options.set(folder.key, folder);
	}
	const selected = selection && [...known.values()].find((f) => f?.key === selection);
	if (selected) options.set(selected.key, selected);
	const folders = [...options.values()].sort((a, b) => a.path.localeCompare(b.path));
	const unavailable = groups.filter((g) => known.get(g.id) === null).length;
	const filtered = selection ? groups.filter((g) => known.get(g.id)?.key === selection) : groups;
	const control =
		selection === undefined ? (
			<Button density="compact" hierarchy="secondary" data-folders="" onClick={() => select("")}>
				{t("chooseFolder")}
			</Button>
		) : (
			<>
				{pending.slice(0, 6).map((g) => (
					<ReadFolder key={g.id} session={g.id} found={found} />
				))}
				<select
					className={styles.select}
					data-folders=""
					aria-label={t("folder")}
					title={selected ? selected.path : t("folder")}
					value={selection}
					onChange={(event) => select(event.target.value)}
					onKeyDown={(event) => event.stopPropagation()}
				>
					<option value="">
						{pending.length
							? t("loadingFolders", groups.length - pending.length, groups.length)
							: folders.length
								? t("allFolders")
								: t("noFolders")}
					</option>
					{folders.map((f) => (
						<option key={f.key} value={f.key}>
							{f.path.split(/[\\/]/).filter(Boolean).at(-1) || f.path} · {f.path}
							{folders.some((other) => other.path === f.path && other.key !== f.key) ? ` · ${f.machine}` : ""}
						</option>
					))}
				</select>
			</>
		);
	return {
		filtered,
		control,
		reset: () => select(undefined),
		loading: !!selection && !!pending.length,
		unavailable: selection !== undefined ? unavailable : 0,
		active: !!selection,
	};
}
