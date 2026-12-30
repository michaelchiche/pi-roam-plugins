import { arr, obj, type Static, str } from "@earendil-works/pi-roam/v1";
import { astra, defaults, isDefault, Options, type State } from "./own.ts";

// Only the choices travel between chats. Never copy a conversation's revision or Pi's native effort.
const Profile = obj({ provider: str({ min: 1, max: 200 }), options: Options });
type Profile = Static<typeof Profile>;
const limit = 64;
export const Profiles = astra.preference<Profile[]>("profiles", {
	version: 1,
	schema: arr(Profile, { max: limit }),
	default: [],
});

export function forNewChat(profiles: Profile[], provider: string): State {
	return { provider, revision: 0, options: profiles.find((row) => row.provider === provider)?.options ?? defaults };
}

export function remember(profiles: Profile[], { provider, options }: Profile): Profile[] {
	const others = profiles.filter((row) => row.provider !== provider);
	return isDefault(options) ? others : [{ provider, options }, ...others].slice(0, limit);
}
