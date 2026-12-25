// A test-only server facet. No remote, scheduler or access to the installed plugin's tables.
import {
	arr,
	bool,
	defineFacet,
	lit,
	map,
	method,
	obj,
	opt,
	plugin,
	type Static,
	str,
	union,
} from "@earendil-works/pi-roam/v1";
import { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import { approve, bind, finish, type Job, type Run, reserve, start } from "./plan.ts";

export const lab = plugin("satochiche.automations-lab");
const Step = obj({ id: str(), parents: arr(str()), prompt: str(), approval: opt(bool()), model: opt(ModelChoice) });
const Ticket = { requestId: str(), session: str() };
const Event = union([
	obj({ kind: lit("start"), steps: arr(Step), params: map(str()) }),
	obj({ kind: lit("read") }),
	obj({ kind: lit("reserve") }),
	obj({ kind: lit("bind"), ...Ticket }),
	obj({ kind: lit("finish"), ...Ticket, output: str() }),
	obj({ kind: lit("approve"), requestId: str() }),
]);
export type Event = Static<typeof Event>;
const Runs = lab.table("runs", { version: 1, columns: { id: str(), snapshot: str() }, key: ["id"] });
export const Checkpoints = lab.local("checkpoints", {
	version: 1,
	params: {},
	members: {
		act: method(
			obj({ id: str(), event: Event }),
			obj({
				accepted: bool(),
				snapshot: str(),
				jobs: arr(obj({ step: str(), requestId: str(), text: str(), model: opt(ModelChoice) })),
			}),
		),
	},
});

// A transaction reads the latest state before folding one event, never a caller's old copy.
// This throwaway store has a single owner and no public client. Production must scope keys by owner.
export default defineFacet((host) => {
	host.serve(Checkpoints, (_params, self) => {
		const rows = self.table(Runs);
		return {
			act: ({ id, event }, ctx) =>
				self.tx(async (tx) => {
					const row = await tx.get(rows, { id });
					let accepted = true;
					let jobs: Job[] = [];
					let run: Run;
					if (event.kind === "start") {
						if (row) throw Error("Already started");
						run = start(id, event.steps, event.params);
					} else {
						if (!row) throw Error("Unknown run");
						run = JSON.parse(row.snapshot);
						switch (event.kind) {
							case "reserve":
								jobs = reserve(run);
								break;
							case "bind":
								accepted = bind(run, event.requestId, event.session);
								break;
							case "finish":
								accepted = finish(run, event.requestId, event.session, { output: event.output });
								break;
							case "approve":
								accepted = approve(run, event.requestId);
								break;
							case "read":
								break;
						}
					}
					const snapshot = JSON.stringify(run);
					if (snapshot !== row?.snapshot) tx.put(rows, { id, snapshot });
					return { accepted, jobs, snapshot };
				}, ctx),
		};
	});
});
