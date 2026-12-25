import {
	bool,
	eq,
	type FacetHost,
	method,
	obj,
	PersonId,
	type PiRoamPrincipal,
	queries,
	query,
	str,
} from "@earendil-works/pi-roam/v1";
import { admitOwner } from "@earendil-works/pi-roam/v1/server";
import { Action, Automations } from "./contract.ts";
import type { Run } from "./model.ts";
import { automationsPlugin as plugin } from "./plugin.ts";
import { apply, empty, type State, schedule } from "./state.ts";

const columns = { person: PersonId, snapshot: str(), active: bool(), scheduled: bool() };
const Accounts = plugin.table("accounts", { version: 1, columns, key: ["person"] });
// Only the server can advance a run. Re-read inside the write to preserve concurrent edits and cancellations.
export const Store = plugin.local("store", {
	version: 5,
	params: {},
	members: {
		accounts: queries(obj(columns), { one: obj({ person: PersonId }) }),
		flags: queries(obj({ person: PersonId, active: bool(), scheduled: bool() }), { all: obj({}) }),
		act: method(obj({ person: PersonId, cmd: Action }), str()),
		tick: method(obj({ person: PersonId })),
		progress: method(obj({ person: PersonId, before: str(), after: str() }), bool()),
	},
});
function read(row?: { snapshot: string }): State {
	return row ? JSON.parse(row.snapshot) : empty();
}
function record(person: PersonId, state: State) {
	return {
		person,
		snapshot: JSON.stringify(state),
		active: state.runs.some((r) => r.status === "queued" || r.status === "running"),
		scheduled: state.flows.some((f) => f.enabled && !!f.cron),
	};
}
export function serveStore(host: FacetHost<PiRoamPrincipal>) {
	const factory: import("@earendil-works/pi-roam/v1").Factory<typeof Store, PiRoamPrincipal> = (_params, self) => {
		const rows = self.table(Accounts);
		return {
			// Primary key lookup for one owner, and full primary key walk for the scheduler, without prompt data.
			accounts: self.queries(
				rows,
				{ map: (r) => ({ ...r }) },
				{ one: ({ person }: { person: PersonId }) => query(Accounts).where((r) => eq(r.person, person)) },
			),
			flags: self.queries(
				rows,
				{
					map: ({ person, active, scheduled }) => ({ person, active, scheduled }),
					reads: ["person", "active", "scheduled"],
				},
				{ all: (_params: Record<string, never>) => query(Accounts) },
			),
			act: ({ person, cmd }, ctx) =>
				self.tx(async (tx) => {
					const state = read(await tx.get(rows, { person }));
					try {
						apply(state, cmd, Date.now());
					} catch (e) {
						return e instanceof Error ? e.message : "Action invalide.";
					}
					tx.put(rows, record(person, state));
					return "";
				}, ctx),
			tick: ({ person }, ctx) =>
				self.tx(async (tx) => {
					const state = read(await tx.get(rows, { person }));
					if (schedule(state, Date.now())) tx.put(rows, record(person, state));
					return null;
				}, ctx),
			progress: ({ person, before, after }, ctx) =>
				self.tx(async (tx) => {
					const state = read(await tx.get(rows, { person }));
					const updated: Run = JSON.parse(after);
					const i = state.runs.findIndex((r) => r.id === updated.id);
					// Both engines must win this compare-and-swap before sending to a session.
					if (i < 0 || JSON.stringify(state.runs[i]) !== before) return false;
					state.runs[i] = updated;
					tx.put(rows, record(person, state));
					return true;
				}, ctx),
		};
	};
	host.serve(Store, factory);
	host.serve(
		Automations,
		(_params, principal, _grant, self) => {
			if (principal.kind !== "person") throw new Error("Une personne est requise.");
			const person = principal.person;
			const store = self.get(Store, {});
			return {
				snapshot: self.derive(
					[self.liveQuery(store.accounts.one, { person }, { first: 1 })],
					([{ rows }]) => rows[0]?.snapshot ?? JSON.stringify(empty()),
				),
				act: (cmd, ctx) => store.act({ person, cmd }, ctx),
			};
		},
		{ admit: admitOwner },
	);
}
