import { method, obj, type RequestId, Server, SessionId, str } from "@earendil-works/pi-roam/v1";
import { ChoiceAnswer } from "./contract.ts";
import { askPlugin } from "./plugin.ts";

export const ByRequest = obj({ request: str<RequestId>({ min: 1 }) });

// Generic worker notices contain only the request id and status in Roam 1.10.
// The worker cannot supply a session, and no browser can call this method.
export const Answers = askPlugin.remote("answers", {
	version: 2,
	params: {},
	hostAddress: () => Server(),
	admission: obj({ session: SessionId }),
	state: {},
	methods: { read: method(ByRequest, ChoiceAnswer) },
});
