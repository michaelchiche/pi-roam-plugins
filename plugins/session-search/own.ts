import { arr, int, method, obj, PersonId, QUERY_MAX, Server, str } from "@earendil-works/pi-roam/v1";
import { MatchFields, SearchPlace } from "@earendil-works/pi-roam/v1/search";
import { finder } from "./plugin.ts";

// Only the extra matches. Neither the identity nor an allowlist is supplied by the page.
export const PrefixSearch = finder.remote("prefix", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({ person: PersonId }),
	methods: {
		search: method(
			obj({ query: str({ max: QUERY_MAX }), limit: int({ min: 1, max: 100 }) }),
			arr(obj({ ...MatchFields, place: SearchPlace })),
		),
	},
});
