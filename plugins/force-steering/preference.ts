import { oneOf } from "@earendil-works/pi-roam/v1";
import { steering } from "./plugin.ts";

export const delays = [-1, 10, 15, 30, 60, 0] as const;
export type Delay = (typeof delays)[number];
export const Timing = steering.preference<Delay>("timing", {
	version: 1,
	schema: oneOf(...delays),
	default: -1,
});
