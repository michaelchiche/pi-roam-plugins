import { int, method, obj, oneOf, Session, SessionId, type Static, str } from "@earendil-works/pi-roam/v1";
import { ConversationKey } from "@earendil-works/pi-roam/v1/harness";

import { astraPlugin as astra } from "./plugin.ts";
export { astra };
export const MODEL = "gpt-6.3-astra";
export const Options = obj({
	speed: oneOf("standard", "fast"),
	mode: oneOf("normal", "ultra", "persistent"),
	detail: oneOf("default", "low", "medium", "high"),
	summary: oneOf("default", "auto", "concise", "detailed", "none"),
});
export type Options = Static<typeof Options>;
export const defaults: Options = { speed: "standard", mode: "normal", detail: "default", summary: "default" };
export function sameOptions(a: Options, b: Options) {
	return (Object.keys(defaults) as (keyof Options)[]).every((k) => a[k] === b[k]);
}
export function isDefault(options: Options) {
	return sameOptions(options, defaults);
}
// The composer and request encoder must agree on when Pi's saved level stops applying.
export function effortOverride(mode: Options["mode"]) {
	return mode === "ultra" ? "max" : undefined;
}
const State = obj({ revision: int({ min: 0 }), provider: str({ max: 200 }), options: Options });
export type State = Static<typeof State>;
export const Controls = astra.remote("controls", {
	version: 1,
	params: { session: SessionId, conversation: ConversationKey },
	hostAddress: ({ session }) => Session({ session }),
	admission: obj({}),
	state: { current: State },
	methods: { save: method(State, oneOf("ok", "changed")) },
	ticks: { read: { gives: ["current"] }, configure: { gives: ["save"] } },
});

// A read on Apply only. Keep the v1 controls contract usable across a live update.
export const CheckWindow = astra.remote("check-window", {
	version: 1,
	params: { session: SessionId, conversation: ConversationKey },
	hostAddress: ({ session }) => Session({ session }),
	admission: obj({}),
	methods: {
		check: method(
			obj({ provider: str({ max: 200 }), revision: int({ min: 0 }), tokens: int({ min: 1 }) }),
			oneOf("ok", "changed", "tooLong"),
		),
	},
	ticks: { configure: { gives: ["check"] } },
});
