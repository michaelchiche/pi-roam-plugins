// Contrôles en concurrence, renommages manuels et modèles chargés : facette réelle, SDK et fournisseur simulés.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
	BACKGROUND_CONTEXT,
	type Ctx,
	constant,
	type Implementation,
	type PiRoamPrincipal,
	Workspace,
} from "@earendil-works/pi-roam/v1";
import { INPUT_ENTRY } from "@earendil-works/pi-roam/v1/harness";
import { SessionModels } from "@earendil-works/pi-roam/v1/providers";
import { WorkerBusy, WorkerRuntime, withChordHost } from "@earendil-works/pi-roam/v1/worker";
import { HarnessPlugins, SessionHarness, SessionSettings } from "@earendil-works/pi-roam/v1/worker/harness";
import {
	DEFAULT_TITLE_CONFIG,
	DEFAULT_TITLE_MODEL,
	GlobalTitleSettings,
	type ThreadTitles,
	type TitleConfig,
	TitlePersistence,
} from "../contract.ts";
import { threadTitlesPlugin } from "../plugin.ts";
import worker, { type ThreadSamples } from "../worker.ts";

type Call = Ctx<PiRoamPrincipal>;
type Manager = Implementation<typeof ThreadTitles, Call> & {
	runEnded(input: ThreadSamples & { runKey: number }, ctx: Call): Promise<null>;
};

const native = "Fil vidéo";
const loaded = { provider: "session", id: "chat", contextWindow: 32_000, cost: { input: 1, output: 1 } };
const answer = (title: string) => JSON.stringify({ title, kind: "refine" });

/** Chaque test a son worker, son état et ses promesses de synchronisation ; aucun serveur ou modèle réel. */
function fixture(config: Partial<TitleConfig> = { modelId: "auto" }) {
	const firstCall = Promise.withResolvers<void>();
	const readRecent = Promise.withResolvers<void>();
	const calls: string[] = [];
	const renames: string[] = [];
	const world = {
		name: native,
		config: { ...DEFAULT_TITLE_CONFIG, ...config },
		complete: true,
		offersKimi: false,
		loaded: true,
		ready: async () => {},
		busy: { value: 0 },
		beforeRename: () => {},
		reply: async (index: number) => answer(`Proposition ${index}`),
	};
	const models = {
		getModel: (provider: string, id: string) =>
			provider === loaded.provider && id === loaded.id ? loaded : undefined,
		getModels: () => [loaded],
		getAvailable: async (provider?: string) => (!provider || provider === loaded.provider ? [loaded] : []),
		completeSimple: async (
			model: typeof loaded,
			input: { messages: { content: string }[] },
			opts: { maxTokens: number },
		) => {
			assert.equal(model, loaded);
			assert.equal(opts.maxTokens, 2048);
			calls.push(input.messages[0]!.content);
			firstCall.resolve();
			return { stopReason: "stop", content: [{ type: "text", text: await world.reply(calls.length) }] };
		},
	};
	const ctx = {
		...BACKGROUND_CONTEXT,
		get: async (type: unknown, params: { workspace: string; agents?: string }) => {
			assert.equal(params.workspace, "test");
			if (type === SessionModels) {
				assert.equal(params.agents, "own");
				return {
					complete: constant(world.complete),
					granted: new Set(["worker"]),
					list: async () =>
						world.offersKimi
							? [{ provider: "example-provider", models: [{ model: DEFAULT_TITLE_MODEL.model }] }]
							: [],
					release() {},
				};
			}
			assert.equal(type, Workspace);
			return {
				info: {
					get value() {
						return { name: world.name };
					},
				},
				get granted() {
					world.beforeRename();
					return new Set(["rename"]);
				},
				setName: async ({ name }: { name: string }) => {
					renames.push(name);
					world.name = name;
				},
				release() {},
			};
		},
	} as unknown as Call;
	const conversation = {
		entries: async ({ order }: { order: string }) => {
			if (order === "descending") readRecent.resolve();
			return {
				items: [
					{
						id: 1,
						kind: INPUT_ENTRY,
						data: {
							author: { kind: "person", person: "p1", name: "Test" },
							chat: { messages: 1 },
							mentions: [{ blocks: 1 }],
						},
						model: [
							{
								role: "user",
								content: [
									{ type: "text", text: "<sender/>" },
									{ type: "text", text: "<chat/>" },
									{ type: "text", text: "Demande explicite" },
									{ type: "text", text: "<mention/>" },
								],
							},
						],
					},
				],
			};
		},
	};
	let onRunEnd: (end: unknown, api: unknown, context: unknown) => Promise<void>;
	const self = {
		registry(type: unknown) {
			if (type === WorkerRuntime) return constant({ session: "test" });
			if (type === SessionSettings)
				return constant({ known: true, main: "1", model: { provider: loaded.provider, model: loaded.id } });
			assert.equal(type, SessionHarness);
			// Registre natif : la fixture utilise l'observable constant de Chord avec son faux harness.
			return constant({
				closing: false,
				ready: () => world.ready(),
				durable: { conversation: async () => conversation },
			} as never);
		},
		get(type: unknown): unknown {
			if (type === TitlePersistence) return { load: async () => "", save: async () => null };
			if (type === GlobalTitleSettings)
				return {
					read: async () => world.config,
					config: {
						get value() {
							return world.config;
						},
					},
				};
			return manager;
		},
		writable<T>(value: T) {
			return {
				value,
				set(next: T) {
					this.value = next;
				},
			};
		},
		derive: ([source]: unknown[]) => source,
		onLive() {},
		contribute(type: unknown, value: unknown) {
			if (type === WorkerBusy) world.busy = value as { value: number };
			if (type === HarnessPlugins) {
				const extensions = value as {
					hooks: {
						handlers: { beforeRequest(request: unknown, api: unknown): void; onRunEnd: typeof onRunEnd };
					}[];
				}[];
				const handlers = extensions[0]!.hooks[0]!.handlers;
				handlers.beforeRequest({}, { models });
				onRunEnd = handlers.onRunEnd;
			}
		},
	};
	const factories = new Map<string, (params: object, self: unknown) => unknown>();
	worker.setup(
		{
			serve: (type: { name: string }, factory: (params: object, self: unknown) => unknown) =>
				factories.set(type.name, factory),
		} as never,
		{ contribute() {} },
	);
	const manager = factories.get(threadTitlesPlugin.id("manager"))!({}, self) as Manager;
	factories.get(threadTitlesPlugin.id("run-end"))!({}, self);
	const run = (runKey: number) =>
		manager.runEnded(
			{ runKey, early: [{ role: "user", text: native }], recent: [{ role: "user", text: `Échange ${runKey}` }] },
			ctx,
		);
	return {
		world,
		calls,
		renames,
		manager,
		ctx,
		firstCall: firstCall.promise,
		readRecent: readRecent.promise,
		run,
		refresh: () => manager.refresh({}, ctx),
		end: () =>
			onRunEnd(
				{ kind: "answered", last: 1 },
				{
					conversationId: 1,
					...conversation,
					get models() {
						return world.loaded ? models : { getModel: () => undefined, getAvailable: async () => [] };
					},
				},
				withChordHost({ root: (run: (ctx: Call) => unknown) => run(ctx) } as never, BACKGROUND_CONTEXT),
			),
	};
}

describe("contrôles du worker", () => {
	it("joue une seule fois la fin la plus récente après un contrôle en cours, même en cas d'erreur", async () => {
		const f = fixture();
		const gate = Promise.withResolvers<string>();
		f.world.reply = async (n) => (n === 1 ? gate.promise : answer("Dernier sujet"));
		const first = f.run(1);
		await f.firstCall;
		const more = [f.run(2), f.run(3), f.run(2)];
		await f.run(1);
		assert.equal(f.calls.length, 1);
		assert.equal(f.manager.current.value.status, "checking");
		gate.reject(new Error("Fournisseur simulé indisponible"));
		await Promise.all([first, ...more]);
		await f.run(3);
		assert.equal(f.calls.length, 2);
		assert.match(f.calls[1]!, /Échange 3/);
		assert.deepEqual(f.renames, ["Dernier sujet"]);
		assert.equal(f.world.busy.value, 0);
		assert.equal(f.manager.current.value.status, "idle");
	});

	it("exécute une demande explicite derrière un contrôle automatique, avec ses propres extraits et son résultat", async () => {
		const f = fixture();
		const gate = Promise.withResolvers<string>();
		f.world.reply = async (n) => (n === 1 ? gate.promise : answer("Choix explicite"));
		const first = f.run(1);
		await f.firstCall;
		const refresh = f.refresh();
		await f.readRecent;
		gate.resolve(answer(native));
		await first;
		const result = await refresh;
		assert.equal(result.ok, true);
		assert.match(result.message, /Choix explicite/);
		assert.deepEqual(f.renames, ["Choix explicite"]);
		assert.equal(f.calls.length, 2);
		assert.match(f.calls[1]!, /Demande explicite/);
		assert.doesNotMatch(f.calls[1]!, /<sender|<chat|<mention/);
	});

	it("n'utilise pas une commande en attente pour écraser un changement de titre manuel", async () => {
		const f = fixture();
		const gate = Promise.withResolvers<string>();
		f.world.reply = () => gate.promise;
		const first = f.run(1);
		await f.firstCall;
		const refresh = f.refresh();
		await f.readRecent;
		f.world.name = "Titre personnel";
		gate.resolve(answer("Ancien choix"));
		await first;
		assert.equal((await refresh).ok, false);
		assert.equal(f.calls.length, 1);
		assert.deepEqual(f.renames, []);
	});

	it("relit le mode avant le contrôle en attente et n'envoie rien si Auto a été désactivé", async () => {
		const f = fixture();
		const gate = Promise.withResolvers<string>();
		f.world.reply = () => gate.promise;
		const first = f.run(1);
		await f.firstCall;
		const second = f.run(2);
		f.world.config = { ...f.world.config, mode: "off" };
		gate.resolve("{}");
		await Promise.all([first, second]);
		assert.equal(f.calls.length, 1);
		assert.equal(f.world.busy.value, 0);
	});

	it("protège le nom même si le changement arrive entre la décision et l'acquisition du droit Rename", async () => {
		const f = fixture();
		f.world.beforeRename = () => {
			f.world.name = "Mon titre";
		};
		await f.run(1);
		assert.equal(f.world.name, "Mon titre");
		assert.deepEqual(f.renames, []);
	});

	it("n'annule pas un ancien renommage par-dessus un titre modifié à la main", async () => {
		const f = fixture();
		await f.run(1);
		assert.equal(f.world.name, "Proposition 1");
		f.world.name = "Mon titre";
		assert.equal((await f.manager.undo({}, f.ctx)).ok, false);
		assert.equal(f.world.name, "Mon titre");
	});

	it("ne valide pas une ancienne proposition pour un autre titre", async () => {
		const f = fixture();
		f.world.reply = async () => {
			f.world.name = "Titre choisi";
			return answer("Autre idée");
		};
		await f.refresh();
		assert.equal(f.manager.current.value.pending?.previous, "Titre choisi");
		f.world.name = "Révision manuelle";
		assert.equal((await f.manager.accept({}, f.ctx)).ok, false);
		assert.equal(f.world.name, "Révision manuelle");
	});

	it("relit le catalogue du hook après le chargement du modèle sélectionné", async () => {
		const f = fixture({ modelProvider: loaded.provider, modelId: loaded.id });
		f.world.name = "Demande explicite";
		f.world.loaded = false;
		f.world.ready = async () => {
			f.world.loaded = true;
		};
		await f.end();
		assert.equal(f.world.loaded, true);
		assert.equal(f.calls.length, 1);
		assert.deepEqual(f.renames, ["Proposition 1"]);
	});

	it("signale un modèle explicite absent sans jamais envoyer le fil à un autre", async () => {
		const f = fixture({ modelProvider: "préféré", modelId: "choisi" });
		await f.run(1);
		const result = await f.refresh();
		assert.equal(result.ok, false);
		assert.match(result.message, /selected model/i);
		assert.equal(result.localized?.key, "chosenUnavailable");
		assert.equal(f.calls.length, 0);
	});

	it("ne bascule pas sur le modèle de la session lorsque Kimi est proposé mais pas chargé ou le catalogue incomplet", async () => {
		const f = fixture({});
		f.world.complete = false;
		await f.run(1);
		f.world.complete = true;
		f.world.offersKimi = true;
		await f.run(2);
		assert.equal(f.calls.length, 0);
		f.world.offersKimi = false;
		await f.run(3);
		assert.equal(f.calls.length, 1);
	});
});
