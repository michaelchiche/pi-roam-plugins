// App contract: no client-supplied identity or session id.
import {
	arr,
	bool,
	editor,
	int,
	lit,
	map,
	method,
	obj,
	oneOf,
	opt,
	Server,
	str,
	union,
	viewer,
} from "@earendil-works/pi-roam/v1";
import { messages } from "./messages.ts";
import { automationsPlugin as plugin } from "./plugin.ts";
export const AutomationsApp = plugin.app("app");
const stepFields = { prompt: str(), approval: bool(), condition: str(), retries: int() };
const fields = {
	id: str(),
	name: str(),
	project: str(),
	model: str(),
	cron: str(),
	zone: str(),
	enabled: bool(),
	steps: arr(obj(stepFields)),
};
// Do not extend the proposal format: opting in to Mastra is a human decision.
export const Definition = obj({
	...fields,
	revision: opt(int({ min: 0 })),
	workflow: opt(bool()),
	mastra: opt(bool()),
	steps: arr(
		obj({
			...stepFields,
			title: opt(str()),
			offset: opt(obj({ x: int(), y: int() })),
			parallel: opt(bool()),
			model: opt(str()),
			thinking: opt(str()),
		}),
	),
});
export const Action = union([
	obj({ kind: lit("saveRun"), flow: Definition, params: map(str()) }),
	obj({ kind: lit("save"), flow: Definition }),
	obj({ kind: lit("run"), id: str(), params: map(str()) }),
	obj({ kind: oneOf("delete", "cancel"), id: str() }),
	obj({ kind: lit("approve"), id: str(), index: int() }),
]);
export const Automations = plugin.remote("dashboard", {
	version: 5,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: { snapshot: str() },
	methods: { act: method(Action, str()) },
});

// A suggestion in a conversation is not an executable flow. Only a person with dashboard access can import it.
export const DraftView = plugin.view("proposal");
export const Proposal = plugin.thing("proposal", {
	version: 1,
	make: { atLeast: editor },
	state: { draft: str() },
	input: obj({ flow: obj(fields) }),
	ticks: { read: { label: messages.message("read"), gives: ["draft"], atLeast: viewer } },
});
