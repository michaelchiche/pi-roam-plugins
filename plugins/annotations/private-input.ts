import { firstOffered, type SessionModelsHold } from "@earendil-works/pi-roam/v1/web/providers";
import type { NearestDefaults } from "@earendil-works/pi-roam/v1/web/sessions";

export function privateInput(defaults: NearestDefaults, offered: SessionModelsHold) {
	if (defaults.kind === "loading" || offered.kind === "loading") return;
	const input = { shared: false, nameFromFirstMessage: false };
	// Let Pi resolve unreadable offers. For a known empty list, send null explicitly:
	// omitting the model would inherit the very preset we know is no longer available.
	if (offered.kind !== "ready") return input;
	const preset = defaults.kind === "ready" ? defaults.defaults?.model : null;
	if (preset) {
		const row = offered.rows.find(({ provider }) => provider === preset.provider);
		if (row?.models.some(({ model }) => model === preset.model)) return { ...input, model: preset };
	}
	return { ...input, model: firstOffered(offered.rows) };
}
