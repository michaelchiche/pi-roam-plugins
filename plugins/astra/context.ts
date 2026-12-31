import type { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import type { ModelProviderInfo, ProviderId, ProviderRows } from "@earendil-works/pi-roam/v1/providers";
import { MODEL } from "./own.ts";

export const SHORT = 272_000;
export const LONG = 872_000;
export const LONG_NAME = "Astra · 872 k";

export type Destination = { provider: ProviderId; name: string; tokens: number };
export type WindowChoice = Destination & {
	choice: ModelChoice;
	type: "openai" | "openai-codex";
	alternative?: Destination;
	ambiguous: boolean;
};

// Only offer what Pi actually lists here. A provider's editable display name is never a capacity or an ID.
export function contextChoice(rows: readonly ProviderRows[], choice: ModelChoice): WindowChoice | undefined {
	if (choice.model !== MODEL) return;
	const current = rows.find((row) => row.provider === choice.provider);
	if (!current || (current.providerName !== "OpenAI" && current.providerName !== "OpenAI Codex")) return;
	const tokens = current.models.find((m) => m.model === MODEL)?.contextWindow;
	if (tokens === undefined) return;
	const other = tokens === SHORT ? LONG : tokens === LONG ? SHORT : undefined;
	const matches =
		other === undefined
			? []
			: rows.filter(
					(row) =>
						row.provider !== current.provider &&
						row.providerName === current.providerName &&
						row.models.some((m) => m.model === MODEL && m.contextWindow === other),
				);
	const only = matches.length === 1 && matches[0].name !== current.name ? matches[0] : undefined;
	return {
		choice,
		type: current.providerName === "OpenAI" ? "openai" : "openai-codex",
		provider: current.provider,
		name: current.name,
		tokens,
		alternative: only && other ? { provider: only.provider, name: only.name, tokens: other } : undefined,
		ambiguous: matches.length !== 0 && !only,
	};
}

// Pin an open draft to the destination the person saw, including across catalog refreshes.
export function sameDestination(left: Destination | undefined, right: Destination | undefined) {
	return left?.provider === right?.provider && left?.name === right?.name && left?.tokens === right?.tokens;
}

export function switchTo(window: WindowChoice, provider: string): ModelChoice | undefined {
	const target = window.alternative;
	if (target?.provider !== provider) return;
	return { ...window.choice, provider: target.provider };
}

// Matching the kind alone isn't enough: OpenAI can use ChatGPT OAuth or a metered API key.
type Login = Pick<ModelProviderInfo, "method" | "status" | "providerType">;
export function sharedMethod(from: Login, to: Login) {
	if (
		from.status !== "signedIn" ||
		to.status !== "signedIn" ||
		from.providerType !== to.providerType ||
		from.method !== to.method
	)
		return;
	return from.method;
}
