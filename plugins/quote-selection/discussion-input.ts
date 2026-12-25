import type { ModelChoiceOrNull } from "@earendil-works/pi-roam/v1/sessions";
import { firstOffered, type SessionModelsHold } from "@earendil-works/pi-roam/v1/web/providers";
import type { NearestDefaults } from "@earendil-works/pi-roam/v1/web/sessions";

// A session may have a provider of its own. Only copy choices the new session
// can actually use, including when the parent's default has gone stale.
export function discussionInput(current: ModelChoiceOrNull, nearest: NearestDefaults, offered: SessionModelsHold) {
	if (offered.kind === "loading" || nearest.kind === "loading") return;
	const draft = { shared: false, nameFromFirstMessage: true };
	// Without a readable list, let the server resolve its own defaults.
	if (offered.kind !== "ready") return draft;
	const preset = nearest.kind === "ready" ? nearest.defaults?.model : null;
	for (const choice of [current, preset]) {
		if (!choice) continue;
		const row = offered.rows.find(({ provider }) => provider === choice.provider);
		if (row?.models.some(({ model }) => model === choice.model)) return { ...draft, model: choice };
	}
	// An explicit null keeps the draft usable even with no offers and a stale preset.
	return { ...draft, model: firstOffered(offered.rows) };
}
