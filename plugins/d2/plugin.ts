import { plugin } from "@earendil-works/pi-roam/v1";

export const d2Plugin = plugin("satochiche.d2");
// Version the worker and keep it paired with the WASM from scripts/assets.mjs.
export const D2_WORKER = d2Plugin.route("d2-0.5.0.js");
