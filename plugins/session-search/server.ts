import { join } from "node:path";
import type { DatabaseSync } from "node:sqlite";
import {
	allow,
	type Ctx,
	callerKeyOf,
	constant,
	defineFacet,
	deny,
	isChordError,
	Locate,
	NOT_ASKED,
	type PersonId,
	type PiRoamPrincipal,
	type Reference,
	type SessionId,
} from "@earendil-works/pi-roam/v1";
import type { SearchHit, SearchPlace, SearchQuery } from "@earendil-works/pi-roam/v1/search";
import { ServerRuntime, SessionAccess } from "@earendil-works/pi-roam/v1/server";
import { candidates, ranked, readIndex } from "./index.server.ts";
import { PrefixSearch } from "./own.ts";
import { extraMatch, type IndexFormat } from "./prefix.ts";

type Context = Ctx<PiRoamPrincipal>;
export default defineFacet((host) => {
	host.serve(
		PrefixSearch,
		(_params, _principal, { person }, self) => {
			const runtime = self.registry(ServerRuntime);
			return {
				search: async (args, ctx) => {
					ctx.abortSignal?.throwIfAborted();
					const file = join(runtime.value.dataDir, "server", "search.sqlite");
					return (await readIndex(file, (db, format) => search(db, format, args, person, ctx))) ?? [];
				},
			};
		},
		{
			admit: (_params, principal) =>
				constant(principal.kind === "person" ? allow({ person: principal.person }) : deny("people only")),
		},
	);
});

function readable(access: Reference<typeof SessionAccess>) {
	const value = access.state.value.kind === "live" ? access.answer.value : null;
	return value?.ticks.includes("read") ? value : null;
}

// Mirror pi.search's Read gate, including checking it again after locating permitted path names.
async function permitted(
	ctx: Context,
	person: PersonId,
	session: SessionId,
	withPlace: boolean,
): Promise<SearchPlace | true | null> {
	const access = await ctx.get(SessionAccess, { session, callerKey: callerKeyOf({ kind: "person", person }) });
	try {
		const grant = readable(access);
		if (!grant) return null;
		if (!withPlace) return true;
		const locate = await ctx.get(Locate, { ...NOT_ASKED, workspace: session, thing: grant.agentThing });
		try {
			const data = locate.state.value.kind === "live" ? locate.located.value : null;
			if (data?.kind !== "ready" || !readable(access)) return null;
			const title = data.path.at(-1)?.name;
			if (title === undefined) return null;
			const path = data.path.slice(0, -1).map(({ workspace, kind, name }) => ({ workspace, kind, name }));
			return { title, path, placement: { kind: "live" } };
		} finally {
			locate.release();
		}
	} catch (error) {
		if (isChordError(error) && error.code === "forbidden") return null;
		throw error;
	} finally {
		access.release();
	}
}
async function search(
	db: DatabaseSync,
	format: IndexFormat,
	{ query, limit }: SearchQuery,
	person: PersonId,
	ctx: Context,
): Promise<SearchHit[]> {
	const match = extraMatch(query, format);
	if (!match) return [];
	const ids = candidates(db, match);
	const visible: SessionId[] = [];
	for (let i = 0; i < ids.length; i += 16) {
		ctx.abortSignal?.throwIfAborted();
		const batch = ids.slice(i, i + 16);
		const allowed = await Promise.all(batch.map((id) => permitted(ctx, person, id, false)));
		visible.push(...batch.filter((_, index) => allowed[index]));
	}
	ctx.abortSignal?.throwIfAborted();
	const rows = ranked(db, match, visible, limit, format);
	const sessions = [...new Set(rows.map((r) => r.session))];
	const places = new Map<SessionId, SearchPlace>();
	for (let i = 0; i < sessions.length; i += 16) {
		ctx.abortSignal?.throwIfAborted();
		await Promise.all(
			sessions.slice(i, i + 16).map(async (id) => {
				const place = await permitted(ctx, person, id, true);
				if (place && place !== true) places.set(id, place);
			}),
		);
	}
	return rows.flatMap((row) => {
		const place = places.get(row.session);
		return place ? [{ ...row, place }] : [];
	});
}
