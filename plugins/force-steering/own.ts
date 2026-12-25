import { arr, int, method, obj, oneOf, Session, SessionId, str } from "@earendil-works/pi-roam/v1";
import { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { steering } from "./plugin.ts";

export const Steering = steering.remote("steering", {
	version: 3,
	params: { session: SessionId, conversation: ConversationKey },
	hostAddress: ({ session }) => Session({ session }),
	admission: obj({}),
	state: { forced: obj({ entries: arr(int({ min: 1 })) }) },
	methods: {
		force: method(
			obj({ item: int({ min: 1 }), task: int({ min: 1 }), queue: arr(int({ min: 1 })), confirmed: arr(str()) }),
			oneOf("ok", "changed"),
		),
	},
	ticks: { read: { gives: ["forced"] }, stop: { gives: ["force"] }, send: { gives: [] } },
});
