import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DEFAULT_MAX_TITLE_LENGTH, DEFAULT_TITLE_MODEL } from "../contract.ts";
import {
	cleanTitle,
	decideTitle,
	defaultTitleState,
	isNativeTitle,
	parseTitleAnswer,
	persistedSnapshot,
	pickTitleModel,
	restoreSnapshot,
	type TitleModels,
} from "../policy.ts";

const proposal = (title: string, kind: "same" | "refine" | "shift" = "shift") => ({
	title,
	kind,
	reason: "Le sujet a évolué",
});

describe("première prise en charge d’une session", () => {
	it("reconnaît le nom natif, mais pas un titre personnalisé préexistant", () => {
		const early = [{ role: "user", text: "Préparer\n  mes vacances" }] as const;
		assert.equal(isNativeTitle("Préparer mes vacances", early), true);
		assert.equal(isNativeTitle("Mon itinéraire", early), false);
		assert.equal(isNativeTitle("Mon itinéraire", []), false);
	});
	it("reproduit la coupure de Pi Roam sans couper un emoji", () => {
		const prefix = "a".repeat(99);
		assert.equal(isNativeTitle(prefix, [{ role: "user", text: `${prefix}🚀 suite` }]), true);
		assert.equal(isNativeTitle(`${prefix}b`, [{ role: "user", text: `${prefix}bc` }]), true);
	});
});

describe("cleanTitle", () => {
	it("retire les guillemets, le préfixe et le point final", () => {
		assert.equal(
			cleanTitle("Titre : « Player vidéo : correction du chargement. »", 60),
			"Player vidéo : correction du chargement",
		);
	});

	it("applique 30 caractères par défaut et accepte une limite personnalisée", () => {
		assert.equal(DEFAULT_MAX_TITLE_LENGTH, 30);
		const full = "Correctif chargement vidéo du player principal";
		assert.equal(cleanTitle(full), null);
		assert.equal(cleanTitle(full, 50), full);
		const exact = "Chargement du lecteur de vidéo";
		assert.equal(exact.length, 30);
		assert.equal(cleanTitle(exact), exact);
		assert.equal(cleanTitle(exact, 29), null);
	});

	it("refuse les coupures au lieu de renvoyer un fragment", () => {
		for (const raw of [
			"Correctif chargement vidéo du",
			"Video loading for",
			"Fixing the",
			"Account settings and",
			"Réglages de la",
			"Accès à l’",
			"Export et",
			"Session :",
			"Liste…",
			"Titres...",
			"Titre pour.",
			"a".repeat(31),
			"Test\uD83D",
		]) {
			assert.equal(cleanTitle(raw), null, raw);
		}
		assert.equal(cleanTitle("Menu du lecteur"), "Menu du lecteur");
		assert.equal(cleanTitle('Title: "Video loading."'), "Video loading");
		assert.equal(cleanTitle("Suivi du réseau"), "Suivi du réseau");
	});
});

describe("parseTitleAnswer", () => {
	it("lit un objet JSON entouré d'un bloc markdown", () => {
		const answer = parseTitleAnswer(
			'```json\n{"title":"WEB-1234 · Fix SSR","kind":"shift","reason":"Nouveau ticket"}\n```',
		);
		assert.deepEqual(answer, { title: "WEB-1234 · Fix SSR", kind: "shift", reason: "Nouveau ticket" });
	});

	it("préfère le titre complet, puis la reformulation si nécessaire, sans jamais découper", () => {
		const full = "Correction du chargement du lecteur vidéo";
		const compact = "Chargement vidéo";
		const answer = JSON.stringify({ title: full, shortTitle: compact, kind: "refine", reason: "Plus précis" });
		assert.equal(parseTitleAnswer(answer, 50)?.title, full);
		assert.deepEqual(parseTitleAnswer(answer), { title: compact, kind: "refine", reason: "Plus précis" });
		assert.equal(parseTitleAnswer(answer, 10), null);
		assert.equal(parseTitleAnswer(JSON.stringify({ title: full })), null);
		assert.equal(parseTitleAnswer(JSON.stringify({ title: "Chargement du", shortTitle: compact }))?.title, compact);
	});

	it("refuse une réponse sans titre ou invalide", () => {
		assert.equal(parseTitleAnswer("pas de json"), null);
		assert.equal(parseTitleAnswer('{"kind":"shift"}'), null);
		assert.equal(parseTitleAnswer('{"title":"  "}'), null);
	});
});

describe("decideTitle", () => {
	it("protège une correction manuelle de la casse sans bloquer une commande explicite", () => {
		const input = {
			state: { ...defaultTitleState(), initialized: true, lastAppliedName: "Api Demo" },
			currentName: "API Demo",
			proposal: proposal("Contrat GraphQL", "refine"),
		};
		const auto = decideTitle({ ...input, force: false });
		assert.equal(auto.renameTo, null);
		assert.equal(auto.patch.manualTitle, true);
		assert.equal(decideTitle({ ...input, force: true }).renameTo, "Contrat GraphQL");
	});

	it("répare un titre auto coupé même sans changement de sujet, mais préserve les titres valides ou manuels", () => {
		const decide = (currentName: string, manualTitle = false) =>
			decideTitle({
				state: { ...defaultTitleState(), initialized: true, lastAppliedName: currentName, manualTitle },
				currentName,
				proposal: proposal("Chargement vidéo", "same"),
				force: false,
			});
		assert.equal(decide("Correctif chargement vidéo du").renameTo, "Chargement vidéo");
		assert.equal(decide("Correctif chargement vidéo du", true).renameTo, null);
		assert.equal(decide("Lecture vidéo").renameTo, null);
		assert.equal(decide("Réparation du chargement des vidéos").renameTo, "Chargement vidéo");
	});

	it("renomme automatiquement le premier titre dans le mode par défaut", () => {
		const decision = decideTitle({
			state: defaultTitleState(),
			currentName: "Fais-moi un truc dans le player…",
			proposal: proposal("Lecture vidéo : gestion du buffering", "refine"),
			force: false,
		});
		assert.equal(decision.renameTo, "Lecture vidéo : gestion du buffering");
	});

	it("met à jour un titre auto en mode auto mais respecte un renommage manuel", () => {
		const auto = {
			...defaultTitleState(),
			initialized: true,
			lastAppliedName: "Ancien sujet",
			manualTitle: false,
		};
		assert.equal(
			decideTitle({ state: auto, currentName: "Ancien sujet", proposal: proposal("Nouveau sujet"), force: false })
				.renameTo,
			"Nouveau sujet",
		);

		const manualDecision = decideTitle({
			state: auto,
			currentName: "Mon titre choisi à la main",
			proposal: proposal("Nouveau sujet"),
			force: false,
		});
		assert.equal(manualDecision.renameTo, null);
		assert.equal(manualDecision.patch.manualTitle, true);
		assert.equal(manualDecision.patch.pending?.title, "Nouveau sujet");
	});

	it("ignore les petites précisions sur un titre manuel et ne répète pas une proposition ignorée", () => {
		const manual = {
			...defaultTitleState(),
			initialized: true,
			lastAppliedName: "Auto",
			manualTitle: true,
			dismissed: "Idée ignorée",
		};
		assert.equal(
			decideTitle({
				state: manual,
				currentName: "Titre perso",
				proposal: proposal("Précision", "refine"),
				force: false,
			}).renameTo,
			null,
		);
		const refine = decideTitle({
			state: manual,
			currentName: "Titre perso",
			proposal: proposal("Précision", "refine"),
			force: false,
		});
		assert.equal(refine.patch.pending, undefined);
		const ignored = decideTitle({
			state: manual,
			currentName: "Titre perso",
			proposal: proposal("Idée ignorée"),
			force: false,
		});
		assert.equal(ignored.patch.pending, undefined);
	});

	it("n'écrase jamais un renommage manuel survenu pendant l'appel au modèle", () => {
		const first = decideTitle({
			state: defaultTitleState(),
			currentName: "Titre choisi par Alex",
			proposal: proposal("Proposition modèle", "refine"),
			force: true,
			renamedDuringCheck: true,
		});
		assert.equal(first.renameTo, null);
		assert.equal(first.patch.pending?.title, "Proposition modèle");
	});

	it("respecte aussi un renommage pendant la première génération en mode ask", () => {
		const decision = decideTitle({
			state: { ...defaultTitleState(), mode: "ask" },
			currentName: "API vidéo",
			proposal: proposal("Player", "refine"),
			force: false,
			renamedDuringCheck: true,
		});
		assert.equal(decision.renameTo, null);
		assert.equal(decision.patch.manualTitle, true);
	});

	it("en mode ask propose au lieu de renommer, et force applique explicitement", () => {
		const ask = { ...defaultTitleState(), mode: "ask" as const, initialized: true, lastAppliedName: "Ancien" };
		const proposed = decideTitle({ state: ask, currentName: "Ancien", proposal: proposal("Nouveau"), force: false });
		assert.equal(proposed.renameTo, null);
		assert.equal(proposed.patch.pending?.title, "Nouveau");

		const forced = decideTitle({ state: ask, currentName: "Ancien", proposal: proposal("Nouveau"), force: true });
		assert.equal(forced.renameTo, "Nouveau");
	});
});

describe("persistance", () => {
	it("survit à un aller-retour et aux sauvegardes corrompues", () => {
		const state = {
			...defaultTitleState(),
			mode: "ask" as const,
			modelProvider: "custom-provider",
			modelId: "my-model",
			effort: "high" as const,
			maxLength: 45,
			initialized: true,
			lastAppliedName: "Mon titre",
			manualTitle: true,
			dismissed: "Ancienne idée",
		};
		const restored = restoreSnapshot(persistedSnapshot(state));
		assert.equal(restored.mode, "ask");
		assert.equal(restored.modelProvider, "custom-provider");
		assert.equal(restored.modelId, "my-model");
		assert.equal(restored.effort, "high");
		assert.equal(restored.maxLength, 45);
		assert.equal(restoreSnapshot('{"mode":"auto"}').maxLength, 30);
		assert.equal(restored.manualTitle, true);
		assert.equal(restored.lastAppliedName, "Mon titre");
		assert.equal(restored.dismissed, "Ancienne idée");
		assert.equal(restoreSnapshot("{casse").mode, "auto");
	});
});

describe("pickTitleModel", () => {
	const kimi = {
		provider: "example-provider",
		id: DEFAULT_TITLE_MODEL.model,
		name: "Kimi K3.2 Flash",
		contextWindow: 1_000_000,
		cost: { input: 0, output: 0 },
	};
	const cheap = {
		provider: "other",
		id: "cheap",
		name: "Cheap",
		contextWindow: 128_000,
		cost: { input: 0.1, output: 0.2 },
	};
	const custom = {
		provider: "custom",
		id: "chosen",
		name: "Chosen",
		contextWindow: 128_000,
		cost: { input: 2, output: 5 },
	};
	const fakeModels = {
		getModel: (provider: string, id: string) =>
			[kimi, cheap, custom].find((m) => m.provider === provider && m.id === id),
		getModels: () => [kimi, cheap, custom],
		getAvailable: async (provider?: string) =>
			[kimi, cheap, custom].filter((m) => !provider || m.provider === provider),
	} as unknown as TitleModels;

	it("utilise Kimi K3.2 Flash par défaut", async () => {
		const model = await pickTitleModel(fakeModels, { provider: "other", model: "cheap" });
		assert.equal(model?.id, "k3.2-flash");
	});

	it("choisit le fournisseur de la session lorsque le modèle par défaut est chargé chez deux fournisseurs", async () => {
		const second = { ...kimi, provider: "session" };
		const models = {
			...fakeModels,
			getModels: () => [kimi, second],
			getAvailable: async () => [kimi, second],
		} as unknown as TitleModels;
		assert.equal(await pickTitleModel(models, { provider: second.provider, model: "chat" }), second);
	});

	it("utilise un modèle personnalisé quand il est configuré", async () => {
		const model = await pickTitleModel(
			fakeModels,
			{ provider: "other", model: "cheap" },
			{ modelProvider: "custom", modelId: "chosen" },
		);
		assert.equal(model?.id, "chosen");
	});

	it("vérifie la disponibilité du couple exact, y compris si le catalogue synchrone est en retard", async () => {
		const seen: (string | undefined)[] = [];
		const late = {
			...fakeModels,
			getModel: () => undefined,
			getAvailable: async (provider?: string) => {
				seen.push(provider);
				return [{ ...custom, provider: cheap.provider }, custom];
			},
		} as unknown as TitleModels;
		assert.equal(await pickTitleModel(late, null, { modelProvider: custom.provider, modelId: custom.id }), custom);
		assert.deepEqual(seen, [custom.provider]);
	});

	it("ne remplace pas un choix explicite indisponible par un homonyme, Kimi ou le modèle de la session", async () => {
		const prefs = { modelProvider: custom.provider, modelId: custom.id };
		const choice = { provider: cheap.provider, model: cheap.id };
		const other = { ...custom, provider: cheap.provider };
		for (const getAvailable of [async () => [other, kimi, cheap], async () => [], async () => Promise.reject()]) {
			const models = { ...fakeModels, getAvailable } as unknown as TitleModels;
			assert.equal(await pickTitleModel(models, choice, prefs), undefined);
		}
	});

	it("ne réutilise pas un modèle absent des modèles accessibles en sélection Auto", async () => {
		const models = { ...fakeModels, getAvailable: async () => [] };
		assert.equal(
			await pickTitleModel(
				models,
				{ provider: cheap.provider, model: cheap.id },
				{ modelProvider: "", modelId: "auto" },
			),
			undefined,
		);
	});

	it("peut revenir au choix automatique du moins cher", async () => {
		const model = await pickTitleModel(
			fakeModels,
			{ provider: "other", model: "cheap" },
			{ modelProvider: "", modelId: "auto" },
		);
		assert.equal(model?.id, "cheap");
	});
});
