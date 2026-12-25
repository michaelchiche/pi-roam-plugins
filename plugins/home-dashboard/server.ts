import { defineFacet } from "@earendil-works/pi-roam/v1";
import { serveSelections } from "@earendil-works/pi-roam/v1/server";
import { FollowUp, Recent, Working } from "./own.ts";

export default defineFacet((host) => {
	serveSelections(host, [FollowUp, Working, Recent]);
});
