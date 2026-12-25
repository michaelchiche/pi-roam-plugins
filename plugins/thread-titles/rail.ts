import type { Context, Host, SessionId } from "@earendil-works/pi-roam/v1";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { TitleIcon, useHost } from "@earendil-works/pi-roam/v1/web";
import type { RailAction, RailRow } from "@earendil-works/pi-roam/v1/web/coding";
import { type ComponentType, createElement } from "react";
import { ThreadTitles } from "./contract.ts";
import { messages } from "./messages.ts";
import { threadTitlesPlugin } from "./plugin.ts";

async function getTitlesRef(row: RailRow, ctx: Context) {
	if (!pageHost) throw new Error("Ouvre une session une première fois pour initialiser le renommage.");
	return pageHost.get(ThreadTitles, { session: sessionOfRow(row) }, ctx);
}

type TitlesRef = Awaited<ReturnType<typeof getTitlesRef>>;

let pageHost: Host | undefined;

/** Mémorise le host de la page (capturé à l'ouverture du menu contextuel par les icônes des entrées). */
export function notePageHost(host: Host): void {
	pageHost = host;
}

/** Uniquement les sessions, quel que soit leur emplacement. */
export function isSessionRow(row: RailRow): boolean {
	return row.kind === "workspace" && row.workspaceKind === SessionWorkspace.name;
}

function sessionOfRow(row: RailRow): SessionId {
	if (row.kind !== "workspace") throw new Error("Cette action concerne une session.");
	return row.workspace as SessionId;
}

async function withTitlesRef<T>(row: RailRow, ctx: Context, call: (ref: TitlesRef) => Promise<T>): Promise<T> {
	if (!pageHost) throw new Error("Ouvre une session une première fois pour initialiser le renommage.");
	const ref = await getTitlesRef(row, ctx);
	try {
		return await call(ref);
	} finally {
		ref.release();
	}
}

function menuIcon(Icon: ComponentType) {
	return function MenuItemIcon() {
		notePageHost(useHost());
		return createElement(Icon);
	};
}
const renameIcon = menuIcon(TitleIcon);

export const railActions: readonly RailAction[] = [
	{
		id: threadTitlesPlugin.id("rail-rename"),
		title: messages.message("railRename"),
		icon: renameIcon,
		order: 72,
		appliesTo: isSessionRow,
		run: (row, ctx) =>
			withTitlesRef(row, ctx, async (ref) => {
				const result = await ref.refresh({}, ctx);
				if (!result.ok) throw new Error(result.message);
			}),
	},
];
