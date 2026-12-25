import type { RunEndApi } from "@earendil-works/pi-roam/v1/worker";
import {
	DEFAULT_MAX_TITLE_LENGTH,
	DEFAULT_TITLE_EFFORT,
	DEFAULT_TITLE_MODEL,
	INITIAL_TITLE_STATE,
	type PendingTitle,
	type TitleEffort,
	type TitleMode,
	type TitleState,
} from "./contract.ts";

const MAX_REASON_LENGTH = 160;

export type TitleModels = RunEndApi["models"];
export type TitleModel = ReturnType<TitleModels["getModels"]>[number];

export interface TitleProposal {
	readonly title: string;
	readonly kind: "same" | "refine" | "shift";
	readonly reason: string;
}

export interface TitleTurn {
	readonly role: "user" | "assistant";
	readonly text: string;
}

// Une fin suspendue reste un fragment, même si elle tient dans la limite.
const UNFINISHED_END =
	/(?:…|\.{2,}|[,;:·|/’'–—-]|(?:^|\s)(?:à|au|aux|avec|dans|de|des|du|en|entre|et|la|le|les|ou|par|pour|sans|sur|un|une|vers|via))$/iu;

/** Nettoie la présentation, mais ne fabrique jamais un titre en découpant la proposition. */
export function cleanTitle(raw: string, maxLength: number = DEFAULT_MAX_TITLE_LENGTH): string | null {
	let value = raw.replace(/[\s\p{Cc}\p{Cf}]+/gu, " ").trim();
	value = value.replace(/^(?:titre|title)\s*:\s*/i, "");
	while (
		value.length >= 2 &&
		((value.startsWith("«") && value.endsWith("»")) ||
			(value.startsWith('"') && value.endsWith('"')) ||
			(value.startsWith("'") && value.endsWith("'")) ||
			(value.startsWith("`") && value.endsWith("`")))
	) {
		value = value.slice(1, -1).trim();
	}
	value = value.replace(/(?<!\.)\.$/u, "").trimEnd();
	if (value.length < 2 || value.length > maxLength || !value.isWellFormed() || UNFINISHED_END.test(value)) return null;
	return value;
}

/** Lit la réponse JSON du modèle, avec ou sans bloc Markdown autour. */
export function parseTitleAnswer(text: string, maxLength: number = DEFAULT_MAX_TITLE_LENGTH): TitleProposal | null {
	const start = text.indexOf("{");
	const end = text.lastIndexOf("}");
	if (start < 0 || end <= start) return null;
	let parsed: unknown;
	try {
		parsed = JSON.parse(text.slice(start, end + 1));
	} catch {
		return null;
	}
	if (parsed === null || typeof parsed !== "object") return null;
	const row = parsed as Record<string, unknown>;
	const candidate = (value: unknown) => (typeof value === "string" ? cleanTitle(value, maxLength) : null);
	const title = candidate(row.title) ?? candidate(row.shortTitle);
	if (title === null) return null;
	const kind = row.kind === "refine" || row.kind === "shift" ? row.kind : "same";
	const reason =
		typeof row.reason === "string"
			? row.reason
					.replace(/[\s\p{Cc}\p{Cf}]+/gu, " ")
					.trim()
					.slice(0, MAX_REASON_LENGTH)
			: "";
	return { title, kind, reason };
}

const sameText = (a: string, b: string): boolean =>
	a.trim().toLocaleLowerCase("fr") === b.trim().toLocaleLowerCase("fr");

/** Le nom natif de Pi Roam vient du premier message (sessions/naming.ts, 100 unités UTF-16). */
export function isNativeTitle(name: string, early: readonly TitleTurn[]): boolean {
	const first = early.find((turn) => turn.role === "user");
	if (!first) return false;
	const prefix = first.text
		.replace(/[\s\p{Cc}]+/gu, " ")
		.trim()
		.slice(0, 100);
	return name === prefix.replace(/[\uD800-\uDBFF]$/, "").trimEnd();
}

export function defaultTitleState(): TitleState {
	return { ...INITIAL_TITLE_STATE };
}

/** Champs persistés d'un état, hors état transitoire (requête en cours, erreur d'affichage). */
export function persistedSnapshot(state: TitleState): string {
	return JSON.stringify({
		mode: state.mode,
		modelProvider: state.modelProvider,
		modelId: state.modelId,
		effort: state.effort,
		maxLength: state.maxLength,
		initialized: state.initialized,
		lastAppliedName: state.lastAppliedName,
		manualTitle: state.manualTitle,
		pending: state.pending,
		notice: null,
		dismissed: state.dismissed,
	});
}

/** Restaure prudemment une sauvegarde (une version antérieure ou corrompue ne casse pas le worker). */
export function restoreSnapshot(raw: string, fallbackMode: TitleMode = "auto"): TitleState {
	const base = { ...defaultTitleState(), mode: fallbackMode };
	if (raw === "") return base;
	try {
		const value = JSON.parse(raw) as Record<string, unknown>;
		if (value === null || typeof value !== "object") return base;
		const mode = value.mode === "auto" || value.mode === "ask" || value.mode === "off" ? value.mode : fallbackMode;
		const pending = value.pending as Record<string, unknown> | null | undefined;
		const effort = VALID_EFFORTS.has(value.effort as string) ? (value.effort as TitleEffort) : DEFAULT_TITLE_EFFORT;
		return {
			...base,
			mode,
			modelProvider: typeof value.modelProvider === "string" ? value.modelProvider : "",
			modelId: typeof value.modelId === "string" ? value.modelId : "",
			effort,
			maxLength:
				typeof value.maxLength === "number" &&
				Number.isInteger(value.maxLength) &&
				value.maxLength >= 10 &&
				value.maxLength <= 200
					? value.maxLength
					: DEFAULT_MAX_TITLE_LENGTH,
			initialized: value.initialized === true,
			lastAppliedName: typeof value.lastAppliedName === "string" ? value.lastAppliedName : null,
			manualTitle: value.manualTitle === true,
			pending:
				pending &&
				typeof pending.title === "string" &&
				typeof pending.previous === "string" &&
				typeof pending.reason === "string"
					? { title: pending.title, previous: pending.previous, reason: pending.reason }
					: null,
			dismissed: typeof value.dismissed === "string" ? value.dismissed : null,
		};
	} catch {
		return base;
	}
}

export interface DecisionInput {
	readonly state: TitleState;
	readonly currentName: string;
	readonly proposal: TitleProposal | null;
	readonly force: boolean;
	/** Vrai si le nom du thread a changé pendant l'appel au modèle (renommage manuel probable). */
	readonly renamedDuringCheck?: boolean;
}

export interface Decision {
	readonly patch: Partial<TitleState>;
	readonly renameTo: string | null;
}

/**
 * Règle de décision pure :
 * - premier titre proposé : renommage automatique (sauf mode « off », ou renommage manuel déjà posé) ;
 * - en mode « auto », un titre géré par le plugin se met à jour quand le sujet se précise ou change ;
 * - un titre choisi à la main n'est jamais écrasé en silence : on propose (changement de thème net uniquement) ;
 * - « ask » demande validation pour les renommages suivants ; une demande explicite (`force`) s'applique.
 */
export function decideTitle({
	state,
	currentName,
	proposal,
	force,
	renamedDuringCheck = false,
}: DecisionInput): Decision {
	if (proposal === null) return { patch: {}, renameTo: null };

	// A person may have corrected just an acronym. Only compare suggestions case-insensitively.
	const renamedExternally =
		state.initialized && state.lastAppliedName !== null && currentName !== state.lastAppliedName;
	const manual = state.manualTitle || renamedExternally || renamedDuringCheck;
	const basePatch: Partial<TitleState> = { manualTitle: manual };

	if (sameText(proposal.title, currentName)) {
		return {
			patch: {
				...basePatch,
				initialized: true,
				lastAppliedName: manual ? state.lastAppliedName : currentName,
				pending: null,
			},
			renameTo: null,
		};
	}

	// Même sujet ne veut pas dire bon titre : réparer aussi les anciennes coupures du plugin.
	if (proposal.kind === "same" && cleanTitle(currentName, state.maxLength) !== null) {
		const pending = state.pending && sameText(state.pending.title, currentName) ? null : state.pending;
		return { patch: { ...basePatch, pending }, renameTo: null };
	}

	const propose = (): Decision => {
		if (sameText(proposal.title, state.dismissed ?? "")) return { patch: basePatch, renameTo: null };
		const pending: PendingTitle = {
			title: proposal.title,
			previous: currentName,
			reason: proposal.reason,
		};
		return { patch: { ...basePatch, pending }, renameTo: null };
	};

	if (force) {
		// Un renommage manuel pendant l'appel au modèle prime toujours sur l'application directe.
		if (renamedDuringCheck) return propose();
		return { patch: { ...basePatch, manualTitle: false }, renameTo: proposal.title };
	}

	if (state.mode === "off") {
		return { patch: basePatch, renameTo: null };
	}

	if (!state.initialized) {
		// Le premier titre n'est automatique, même en mode « ask », que si le nom reste natif.
		if (manual) {
			return proposal.kind === "shift" ? propose() : { patch: basePatch, renameTo: null };
		}
		return { patch: { ...basePatch, manualTitle: false }, renameTo: proposal.title };
	}

	if (!manual && state.mode === "auto") {
		return { patch: basePatch, renameTo: proposal.title };
	}

	if (manual && proposal.kind !== "shift") return { patch: basePatch, renameTo: null };
	return propose();
}

export const TITLE_SYSTEM_INSTRUCTIONS = [
	"You write concise titles for conversations on any topic. Infer the domain from the conversation, never assume a particular project.",
	"A thread's title must express the thread's OVERALL subject and goal — never just what its last message is about.",
	"Answer ONLY with one JSON object, no Markdown fence, no extra text:",
	'{"title":"...","shortTitle":"...","kind":"same|refine|shift","reason":"..."}',
	"Rules:",
	"- title: in French, specific and immediately recognizable in a sidebar, plain text without quotes, emoji or trailing period. Use a self-contained noun phrase, not a sentence. Put the distinctive subject first.",
	"- shortTitle: a second, more compact French label for the same topic. Keep the key subject, drop secondary details. Both titles must make sense on their own. Never cut a word or phrase, use ellipses or end on a connecting word.",
	"- Example of rewriting: 'Correction du chargement des vidéos' becomes 'Chargement vidéo', never 'Correction du chargement des'.",
	"- Judge the thread's identity primarily from the OUVERTURE (opening messages that created the thread) and the main arc of user requests in SUITES. Use ÉCHANGES RÉCENTS only to refine or detect a genuine pivot.",
	"- A follow-up about a detail, a test, a parameter, a rename, a length limit or a UI tweak of the SAME feature is NOT a new subject.",
	"- kind 'same': the current title already matches the thread's overall subject well, even if the latest message deals with a detail.",
	"- kind 'refine': same overall subject, but the current title is vague, raw (a truncated first message) or incomplete, and your title describes the thread better.",
	"- kind 'shift': ONLY when the thread has genuinely and durably pivoted to a different main task or project (not a brief side question, test or one-off tweak).",
	"- Keep a ticket key or PR number ONLY if present in the conversation and central to its subject. Never invent one.",
	"- reason: a very short French phrase (max 12 words) explaining a proposal, or '' when kind is 'same'.",
].join("\n");

const flat = (text: string): string => text.replace(/\s+/g, " ").trim();

function cutText(text: string, max: number): string {
	const clean = flat(text);
	if (clean.length <= max) return clean;
	const cut = clean.slice(0, max);
	const space = cut.lastIndexOf(" ");
	const base = space >= Math.floor(max * 0.6) ? cut.slice(0, space) : cut;
	return `${base.trimEnd()}…`;
}

function uniqueTexts(texts: readonly string[]): string[] {
	const seen = new Set<string>();
	const out: string[] = [];
	for (const raw of texts) {
		const value = flat(raw);
		if (value === "" || seen.has(value)) continue;
		seen.add(value);
		out.push(value);
	}
	return out;
}

function sampleEvenly<T>(items: readonly T[], max: number): T[] {
	if (items.length <= max) return [...items];
	const out: T[] = [];
	for (let i = 0; i < max; i++) {
		const index = Math.round((i * (items.length - 1)) / (max - 1));
		const item = items[index]!;
		if (item !== undefined && !out.includes(item)) out.push(item);
	}
	return out;
}

/**
 * Construit un digest couvrant toute la vie du thread (ouverture, milieu échantillonné, récents),
 * sans jamais laisser le dernier message représenter à lui seul la discussion.
 */
export function buildThreadDigest(earlyTurns: readonly TitleTurn[], recentTurns: readonly TitleTurn[]): string {
	const earlyUsers = uniqueTexts(earlyTurns.filter((t) => t.role === "user").map((t) => t.text));
	const recentUsers = uniqueTexts(recentTurns.filter((t) => t.role === "user").map((t) => t.text));
	const opening = (earlyUsers.length > 0 ? earlyUsers : recentUsers).slice(0, 4).map((t) => cutText(t, 700));

	const middlePool = uniqueTexts([
		...earlyUsers.slice(4),
		...recentUsers.slice(0, Math.max(0, recentUsers.length - 8)),
	]).filter((text) => !opening.some((o) => text.startsWith(o.replace(/…$/, "").slice(0, 80))));
	const middle = sampleEvenly(middlePool, 10).map((t) => cutText(t, 220));

	const recentChrono = recentTurns.slice(-14).map((t) => ({
		role: t.role,
		text: cutText(t.text, 550),
	}));

	const sections: string[] = [];
	if (opening.length > 0) {
		sections.push(
			"OUVERTURE DU THREAD (objectif initial qui a créé le fil — base principale du titre) :\n" +
				opening.map((t, i) => `${i + 1}. « ${t} »`).join("\n"),
		);
	}
	if (middle.length > 0) {
		sections.push(
			"SUITES DE LA DISCUSSION (sujets abordés entre l'ouverture et la fin, échantillon chronologique) :\n" +
				middle.map((t) => `- « ${t} »`).join("\n"),
		);
	}
	if (recentChrono.length > 0) {
		sections.push(
			"ÉCHANGES RÉCENTS (derniers développements — utiles pour préciser, PAS pour définir seuls le thread) :\n" +
				recentChrono.map((t) => `${t.role === "user" ? "Utilisateur" : "Assistant"} : ${t.text}`).join("\n"),
		);
	}
	return sections.join("\n\n");
}

export function buildTitlePrompt(
	currentName: string,
	digest: string,
	mode: TitleMode,
	maxLength: number = DEFAULT_MAX_TITLE_LENGTH,
): string {
	return [
		TITLE_SYSTEM_INSTRUCTIONS,
		`- HARD LIMIT: each title MUST contain AT MOST ${maxLength} characters, including spaces, ticket keys and punctuation. Aim for ${Math.floor(maxLength * 0.7)} or fewer for shortTitle.`,
		`- If the current title exceeds ${maxLength} characters or looks cut off, use 'refine' even if the topic is unchanged.`,
		"",
		`Titre actuel du thread : « ${currentName} »`,
		`Mode choisi par la personne : ${mode}`,
		"",
		"Voici la synthèse de l'ensemble du fil (du premier message aux plus récents) :",
		digest,
		"",
		"Rappel : nomme le SUJET GLOBAL du thread en te fondant d'abord sur son objectif initial et son déroulé général, pas sur le dernier message isolément.",
	].join("\n");
}

const VALID_EFFORTS = new Set<string>(["off", "minimal", "low", "medium", "high", "xhigh", "max"]);

/**
 * Un choix explicite autorise uniquement ce couple fournisseur/modèle. En l'absence de choix,
 * distinguer Kimi non chargé de Kimi absent de la session avant tout repli sur la sélection Auto.
 */
export async function pickTitleModel(
	models: TitleModels,
	choice: { readonly provider: string; readonly model: string } | null,
	prefs: { readonly modelProvider: string; readonly modelId: string } = {
		modelProvider: "",
		modelId: "",
	},
	lookup: {
		readonly signal?: AbortSignal;
		/** Fournisseurs de Kimi dans le catalogue complet de la session ; inconnu si encore en chargement. */
		readonly defaultProviders?: () => Promise<readonly string[] | undefined>;
	} = {},
): Promise<TitleModel | undefined> {
	const available = async (provider?: string) => {
		try {
			return await models.getAvailable(provider, { signal: lookup.signal });
		} catch {
			// Un échec de lecture n'autorise pas à changer de fournisseur.
			return undefined;
		}
	};
	const exact = async (provider: string, id: string) =>
		(await available(provider))?.find((model) => model.provider === provider && model.id === id);

	if (prefs.modelProvider || (prefs.modelId && prefs.modelId !== "auto")) {
		if (!prefs.modelProvider || !prefs.modelId) return undefined;
		return exact(prefs.modelProvider, prefs.modelId);
	}
	if (prefs.modelId === "") {
		const { model: id } = DEFAULT_TITLE_MODEL;
		// Le SDK 1.10 ne charge dans le worker que les définitions de chat déjà utilisées.
		const loaded = models.getModels().filter((model) => model.id === id);
		const offered = lookup.defaultProviders ? await lookup.defaultProviders() : loaded.map((model) => model.provider);
		if (!offered) return undefined;
		if (choice && loaded.some((model) => model.provider === choice.provider) && offered.includes(choice.provider))
			return exact(choice.provider, id);
		const other = loaded.find((model) => offered.includes(model.provider))?.provider ?? offered[0];
		if (other) return exact(other, id);
	}

	// Auto : modèle le moins cher disponible chez le fournisseur du thread, sinon ailleurs.
	let candidates = await available(choice?.provider);
	if (choice && candidates?.length === 0) candidates = await available();
	if (!candidates) return undefined;
	const roomy = candidates.filter((model) => (model.contextWindow ?? 32_000) >= 16_000);
	const pool = roomy.length > 0 ? roomy : candidates;
	let best: TitleModel | undefined;
	let bestCost = Number.POSITIVE_INFINITY;
	for (const model of pool) {
		const cost = model.cost ? model.cost.input + model.cost.output : Number.POSITIVE_INFINITY;
		if (best === undefined || cost < bestCost) {
			best = model;
			bestCost = cost;
		}
	}
	return best;
}
