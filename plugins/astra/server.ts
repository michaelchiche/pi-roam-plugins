import { defineFacet } from "@earendil-works/pi-roam/v1";
import { Preferences } from "@earendil-works/pi-roam/v1/server/preferences";
import { Profiles } from "./profiles.ts";

export default defineFacet((_host, self) => {
	self.contribute(Preferences, [Profiles]);
});
