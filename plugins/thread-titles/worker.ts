import {
	arr,
	bool,
	type Context,
	type Ctx,
	contribute,
	defineFacet,
	int,
	type MessageData,
	method,
	nul,
	obj,
	type PiRoamPrincipal,
	type SessionId,
	str,
	until,
	Workspace,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { conversationId, inputAuthor, saidParts } from "@earendil-works/pi-roam/v1/harness";
import { SessionModels } from "@earendil-works/pi-roam/v1/providers";
import {
	admitBySessionAccess,
	type Conversation,
	chord,
	defineExtension,
	type EntryRecord,
	GenerationTask,
	hook,
	WorkerBusy,
	WorkerRuntime,
} from "@earendil-works/pi-roam/v1/worker";
import { HarnessPlugins, SessionHarness, SessionSettings } from "@earendil-works/pi-roam/v1/worker/harness";
import {
	type CheckResult,
	CheckResultSchema,
	DEFAULT_TITLE_MODEL,
	EffortSchema,
	GlobalTitleSettings,
	ModelOptionSchema,
	ModeSchema,
	ThreadTitles,
	TitlePersistence,
	type TitleState,
	TitleStateSchema,
	TurnSchema,
} from "./contract.ts";
import { messages } from "./messages.ts";
import { threadTitlesPlugin } from "./plugin.ts";
import {
	buildThreadDigest,
	buildTitlePrompt,
	cleanTitle,
	decideTitle,
	defaultTitleState,
	isNativeTitle,
	parseTitleAnswer,
	persistedSnapshot,
	pickTitleModel,
	restoreSnapshot,
	type TitleModels,
	type TitleTurn,
} from "./policy.ts";

const MAX_TURN_CHARS = 1600;

function saidOf(entry: EntryRecord): string {
	const content = entry.model?.[0]?.content;
	if (content === undefined || typeof content === "string") return "";
	return saidParts<{ readonly type: string; readonly text?: string }>(content, entry)[0]?.text?.trim() ?? "";
}

function assistantTextOf(entry: EntryRecord): string {
	if (entry.kind !== "pi.assistant") return "";
	const message = entry.model?.[0];
	if (!message || message.role !== "assistant" || !Array.isArray(message.content)) return "";
	return message.content
		.map((part) => (part.type === "text" ? part.text : ""))
		.join("")
		.trim();
}

function clip(text: string): string {
	return text.length <= MAX_TURN_CHARS ? text : `${text.slice(0, MAX_TURN_CHARS - 120)}\n…\n${text.slice(-100)}`;
}

/** Messages parlés uniquement (entrées et réponses finales, sans outils), ordre chronologique. */
export function turnsFromEntries(items: readonly EntryRecord[]): TitleTurn[] {
	const sorted = [...items].sort((a, b) => Number(a.id) - Number(b.id));
	const turns: TitleTurn[] = [];
	for (const entry of sorted) {
		if (inputAuthor(entry) !== undefined) {
			const text = saidOf(entry);
			if (text !== "") turns.push({ role: "user", text: clip(text) });
			continue;
		}
		const answer = assistantTextOf(entry);
		if (answer !== "") turns.push({ role: "assistant", text: clip(answer) });
	}
	return turns;
}

type EntryCursor = Parameters<Conversation["entries"]>[2];
type EntryFetcher = (
	query: { order: "ascending" | "descending" },
	limit: number,
	cursor: EntryCursor | undefined,
	ctx: Context,
) => Promise<{ readonly items: readonly EntryRecord[]; readonly next?: EntryCursor | undefined }>;

export interface ThreadSamples {
	readonly early: TitleTurn[];
	readonly recent: TitleTurn[];
}

const countUsers = (items: readonly EntryRecord[]): number =>
	items.filter((entry) => inputAuthor(entry) !== undefined).length;

/**
 * Lit l'ouverture ET la fin récente du fil en pages de 100 entrées brutes, jusqu'à couvrir
 * assez de messages humains (les appels d'outils peuvent faire des centaines d'entrées).
 */
export async function readThreadSamples(fetchPage: EntryFetcher, ctx: Context): Promise<ThreadSamples> {
	const earlyItems: EntryRecord[] = [];
	let cursor: EntryCursor | undefined;
	for (let pageNo = 0; pageNo < 12; pageNo++) {
		const page = await fetchPage({ order: "ascending" }, 100, cursor, ctx);
		earlyItems.push(...page.items);
		cursor = page.next;
		if (cursor === undefined || countUsers(earlyItems) >= 6) break;
	}

	const recentItems: EntryRecord[] = [];
	cursor = undefined;
	for (let pageNo = 0; pageNo < 20; pageNo++) {
		const page = await fetchPage({ order: "descending" }, 100, cursor, ctx);
		recentItems.push(...page.items);
		cursor = page.next;
		if (cursor === undefined || countUsers(recentItems) >= 24) break;
	}

	return { early: turnsFromEntries(earlyItems), recent: turnsFromEntries(recentItems) };
}

/** Un seul nouvel essai si les deux variantes sont inutilisables, dans le délai initial. */
export async function requestTitle(
	prompt: string,
	maxLength: number,
	signal: AbortSignal,
	complete: (prompt: string, attempt: 1 | 2) => Promise<string>,
) {
	if (signal.aborted) return null;
	const proposal = parseTitleAnswer(await complete(prompt, 1), maxLength);
	if (signal.aborted) return null;
	if (proposal) return proposal;
	const retry = `${prompt}\nThe previous titles were unusable. Rewrite in the user’s language using one to three complete words, at most ${maxLength} characters. Keep the requested JSON format.`;
	const second = parseTitleAnswer(await complete(retry, 2), maxLength);
	return signal.aborted ? null : second;
}

function result(ok: boolean, localized: MessageData): CheckResult {
	return { ok, message: messages.render(localized), localized };
}

class TitleError extends Error {
	readonly localized: MessageData;
	constructor(localized: MessageData) {
		super(messages.render(localized));
		this.localized = localized;
	}
}

function failure(error: unknown): CheckResult {
	if (error instanceof TitleError) return result(false, error.localized);
	const raw = error instanceof Error ? error.message : String(error);
	const message = raw.replace(/\s+/g, " ").trim().slice(0, 180);
	return message ? { ok: false, message } : result(false, messages.message("unexpectedError"));
}

async function getWorkspaceRef(ctx: Ctx<PiRoamPrincipal>, session: SessionId) {
	try {
		return await ctx.get(Workspace, { workspace: session });
	} catch {
		return undefined;
	}
}

/** Le SDK n'a pas d'écriture conditionnelle : comparer sur la référence du setName, sans await entre les deux. */
async function renameSession(
	ctx: Ctx<PiRoamPrincipal>,
	session: SessionId,
	expected: string,
	name: string,
	stillWanted: () => boolean,
): Promise<"renamed" | "stale" | "refused"> {
	const place = await getWorkspaceRef(ctx, session);
	if (!place) return "refused";
	try {
		const rename = withTicks(place, "rename");
		if (!rename) return "refused";
		if (ctx.abortSignal?.aborted || !stillWanted() || place.info.value.name !== expected) return "stale";
		await rename.setName({ name }, ctx);
		return "renamed";
	} catch {
		return "refused";
	} finally {
		place.release();
	}
}

async function sessionName(ctx: Ctx<PiRoamPrincipal>, session: SessionId) {
	const place = await getWorkspaceRef(ctx, session);
	try {
		return place?.info.value.name;
	} finally {
		place?.release();
	}
}

/** Ne consulter que le catalogue de cette session et seulement quand le modèle par défaut n'est pas chargé. */
async function defaultProviders(ctx: Ctx<PiRoamPrincipal>, session: SessionId) {
	const ref = await ctx.get(SessionModels, { workspace: session, agents: "own" });
	try {
		const models = withTicks(ref, "worker");
		if (!models?.complete.value) return undefined;
		const rows = await models.list({ query: DEFAULT_TITLE_MODEL.model }, ctx);
		if (!models.complete.value) return undefined;
		return rows
			.filter((row) => row.models.some((m) => m.model === DEFAULT_TITLE_MODEL.model))
			.map((row) => row.provider);
	} finally {
		ref.release();
	}
}

type Check = { ctx: Ctx<PiRoamPrincipal>; samples: ThreadSamples; requestedName?: string };

const LocalManager = threadTitlesPlugin.local("manager", {
	version: 6,
	params: {},
	members: {
		current: TitleStateSchema,
		runEnded: method(obj({ early: arr(TurnSchema), recent: arr(TurnSchema), runKey: int({ min: 0 }) }), nul()),
		refresh: method(obj({}), CheckResultSchema),
		accept: method(obj({}), obj({ ok: bool(), name: str() })),
		dismiss: method(obj({}), nul()),
		clearNotice: method(obj({}), nul()),
		undo: method(obj({}), obj({ ok: bool() })),
		setMode: method(obj({ mode: ModeSchema }), nul()),
		toggleAuto: method(obj({}), nul()),
		setModel: method(obj({ provider: str(), model: str() }), nul()),
		setEffort: method(obj({ effort: EffortSchema }), nul()),
		setMaxLength: method(obj({ maxLength: int({ min: 10, max: 200 }) }), nul()),
		listModels: method(obj({}), arr(ModelOptionSchema)),
	},
});

export default defineFacet((host) => {
	let readModels: (() => TitleModels | undefined) | undefined;

	host.serve(LocalManager, (_params, mSelf) => {
		const runtime = mSelf.registry(WorkerRuntime);
		const session = runtime.value.session;
		const settings = mSelf.registry(SessionSettings);
		const harness = mSelf.registry(SessionHarness);
		const persistence = mSelf.get(TitlePersistence, { session });
		const globalSettings = mSelf.get(GlobalTitleSettings, {});
		const busy = mSelf.writable(0);
		mSelf.contribute(
			WorkerBusy,
			mSelf.derive([busy], ([count]) => count),
		);

		const box = mSelf.writable<TitleState>(defaultTitleState());
		const current = mSelf.derive([box], ([value]) => value);
		let loadPromise: Promise<void> | undefined;
		let checks = Promise.resolve();
		let queuedAuto: { input: Check; result: Promise<CheckResult> } | undefined;
		let refreshCheck: Promise<CheckResult> | undefined;
		let lastRunKey = 0;

		const save = async (ctx: Ctx<PiRoamPrincipal>, value: TitleState): Promise<void> => {
			try {
				await persistence.save({ snapshot: persistedSnapshot(value) }, ctx);
			} catch {
				// La persistance ne doit jamais empêcher un renommage ou une validation.
			}
		};

		const ensureLoaded = (ctx: Ctx<PiRoamPrincipal>): Promise<void> => {
			loadPromise ??= (async () => {
				try {
					const raw = await persistence.load({}, ctx);
					box.set(restoreSnapshot(raw));
				} catch {
					// Premier lancement ou stockage indisponible : valeurs par défaut.
				}
			})();
			return loadPromise;
		};

		const commit = async (ctx: Ctx<PiRoamPrincipal>, next: TitleState): Promise<void> => {
			box.set(next);
			await save(ctx, next);
		};

		const performCheck = async ({ ctx, samples, requestedName }: Check): Promise<CheckResult> => {
			ctx.abortSignal?.throwIfAborted();
			const force = requestedName !== undefined;
			// Si la préférence est inaccessible, ne pas supposer que le mode Auto est autorisé.
			const current = await globalSettings.read({}, ctx);
			const stillConfigured = () => {
				const now = globalSettings.config.value;
				return (
					(force || now.mode === current.mode) &&
					now.modelProvider === current.modelProvider &&
					now.modelId === current.modelId &&
					now.effort === current.effort &&
					now.maxLength === current.maxLength
				);
			};
			if (current.mode === "off" && !force) {
				return result(true, messages.message("disabled"));
			}
			const nameAtStart = await sessionName(ctx, session);
			if (nameAtStart === undefined) return result(false, messages.message("inaccessible"));
			if (force && requestedName !== nameAtStart) {
				return result(false, messages.message("changedWhileWaiting"));
			}
			// Hors du périmètre historique, aucun état n'existe pour les anciens titres manuels.
			if (!force && !box.value.initialized && !isNativeTitle(nameAtStart, samples.early)) {
				return result(true, messages.message("keptCustom"));
			}
			const open = harness.value;
			if (!open || open.closing) return result(false, messages.message("notReady"));
			if (current.modelProvider && !readModels?.()?.getModel(current.modelProvider, current.modelId)) {
				// Laisser finir un chargement en cours, sans changer le modèle de la conversation.
				await open.ready(ctx);
			}
			const models = readModels?.();
			if (!models) {
				return result(false, messages.message("modelsNotReady"));
			}
			const timeout = AbortSignal.timeout(25_000);
			const signal = ctx.abortSignal ? AbortSignal.any([ctx.abortSignal, timeout]) : timeout;
			const choice = settings.value?.known === true ? settings.value.model : null;
			const model = await pickTitleModel(models, choice, current, {
				signal,
				defaultProviders: () => defaultProviders(ctx, session),
			});
			if (!model) {
				return result(false, messages.message(current.modelProvider ? "chosenUnavailable" : "noModel"));
			}

			const prompt = buildTitlePrompt(
				nameAtStart,
				buildThreadDigest(samples.early, samples.recent),
				current.mode,
				current.maxLength,
			);
			const proposal = await requestTitle(prompt, current.maxLength, signal, async (content, attempt) => {
				if (attempt === 2 && (await sessionName(ctx, session)) !== nameAtStart) {
					throw new TitleError(messages.message("titleChanged"));
				}
				signal.throwIfAborted();
				if (!stillConfigured()) throw new TitleError(messages.message("settingsChanged"));
				const answer = await models.completeSimple(
					model,
					{ messages: [{ role: "user", content, timestamp: Date.now() }] },
					{
						maxTokens: 2048,
						signal,
						...(current.effort === "off" ? {} : { reasoning: current.effort }),
					},
				);
				if (answer.stopReason === "error" || answer.stopReason === "aborted") {
					if ("errorMessage" in answer && typeof answer.errorMessage === "string" && answer.errorMessage)
						throw new Error(answer.errorMessage);
					throw new TitleError(messages.message("noResponse"));
				}
				return answer.content.map((part) => (part.type === "text" ? part.text : "")).join("");
			});
			if (!proposal) {
				return result(false, messages.message("noTitle", current.maxLength));
			}

			const currentName = await sessionName(ctx, session);
			if (currentName === undefined) return result(false, messages.message("inaccessible"));
			if (!stillConfigured()) return result(false, messages.message("settingsChanged"));
			const decision = decideTitle({
				state: { ...box.value, ...current },
				currentName,
				proposal,
				force,
				renamedDuringCheck: currentName !== nameAtStart,
			});
			let next: TitleState = { ...box.value, ...decision.patch, lastError: null };
			let message: MessageData = messages.message("matches");

			if (decision.renameTo !== null && decision.renameTo !== currentName) {
				const renamed = await renameSession(ctx, session, currentName, decision.renameTo, stillConfigured);
				if (renamed === "stale") return result(false, messages.message("stale"));
				if (renamed === "renamed") {
					next = {
						...next,
						initialized: true,
						lastAppliedName: decision.renameTo,
						manualTitle: false,
						pending: null,
						dismissed: null,
						notice: { title: decision.renameTo, previous: currentName },
					};
					message = messages.message("updated", decision.renameTo);
				} else {
					next = {
						...next,
						pending: {
							title: decision.renameTo,
							previous: currentName,
							reason: proposal.reason,
						},
					};
					message = messages.message("renameDenied");
				}
			} else if (next.pending !== null) {
				message = messages.message("suggested", next.pending.title);
			} else if (proposal.kind === "shift" && box.value.manualTitle) {
				message = messages.message("keptManual");
			}

			await commit(ctx, next);
			return result(true, message);
		};

		// Un seul appel en cours. Les fins suivantes partagent la plus récente en attente ;
		// la commande explicite garde son propre contexte, ses extraits et son droit de forcer.
		const startCheck = (input: Check): Promise<CheckResult> => {
			const { samples, requestedName } = input;
			const force = requestedName !== undefined;
			if (!samples.early.some((t) => t.role === "user") && !samples.recent.some((t) => t.role === "user")) {
				return Promise.resolve(result(false, messages.message("tooEarly")));
			}
			if (force && refreshCheck) return refreshCheck;
			if (!force && queuedAuto) {
				queuedAuto.input = input;
				return queuedAuto.result;
			}
			busy.set(busy.value + 1);
			box.set({ ...box.value, status: "checking" });
			const run = checks.then(async () => {
				const next = force ? input : (queuedAuto?.input ?? input);
				if (!force) queuedAuto = undefined;
				try {
					return await performCheck(next);
				} catch (error) {
					const failed = force ? failure(error) : result(false, messages.message("checkFailed"));
					if (force) box.set({ ...box.value, lastError: failed.message });
					return failed;
				} finally {
					if (force) refreshCheck = undefined;
					busy.set(busy.value - 1);
					if (!busy.value) box.set({ ...box.value, status: "idle" });
				}
			});
			checks = run.then(
				() => undefined,
				() => undefined,
			);
			if (force) refreshCheck = run;
			else queuedAuto = { input, result: run };
			return run;
		};

		// Précharge la préférence persistée dès que l'objet est actif.
		mSelf.onLive(async (ctx) => {
			await ensureLoaded(ctx);
		});

		return {
			current,
			runEnded: async ({ early, recent, runKey }, ctx) => {
				await ensureLoaded(ctx);
				if (runKey <= lastRunKey) return null;
				lastRunKey = runKey;
				await startCheck({ ctx, samples: { early, recent } });
				return null;
			},
			refresh: async (_args, ctx) => {
				await ensureLoaded(ctx);
				try {
					const requestedName = await sessionName(ctx, session);
					if (requestedName === undefined) return result(false, messages.message("inaccessible"));
					const open = await until(harness, (value) => value !== undefined && !value.closing, ctx);
					if (!open || open.closing || settings.value?.known !== true) {
						return result(false, messages.message("notReady"));
					}
					const conversation = await open.durable.conversation(conversationId(settings.value.main), ctx);
					if (!conversation) return result(false, messages.message("missingConversation"));
					const samples = await readThreadSamples(
						(query, limit, cursor, pageCtx) => conversation.entries(query, limit, cursor, pageCtx),
						ctx,
					);
					return await startCheck({ ctx, samples, requestedName });
				} catch (error) {
					const failed = failure(error);
					box.set({ ...box.value, lastError: failed.message });
					return failed;
				}
			},
			accept: async (_args, ctx) => {
				await ensureLoaded(ctx);
				const pending = box.value.pending;
				if (!pending) return { ok: false, name: "" };
				const { maxLength } = await globalSettings.read({}, ctx);
				if (cleanTitle(pending.title, maxLength) !== pending.title) return { ok: false, name: "" };
				const renamed = await renameSession(
					ctx,
					session,
					pending.previous,
					pending.title,
					() => box.value.pending === pending,
				);
				if (renamed !== "renamed") return { ok: false, name: "" };
				await commit(ctx, {
					...box.value,
					initialized: true,
					lastAppliedName: pending.title,
					manualTitle: false,
					pending: null,
					dismissed: null,
					notice: { title: pending.title, previous: pending.previous },
				});
				return { ok: true, name: pending.title };
			},
			dismiss: async (_args, ctx) => {
				await ensureLoaded(ctx);
				const pending = box.value.pending;
				await commit(ctx, {
					...box.value,
					pending: null,
					dismissed: pending ? pending.title : box.value.dismissed,
				});
				return null;
			},
			clearNotice: async (_args, ctx) => {
				await ensureLoaded(ctx);
				if (box.value.notice === null) return null;
				await commit(ctx, { ...box.value, notice: null });
				return null;
			},
			undo: async (_args, ctx) => {
				await ensureLoaded(ctx);
				const notice = box.value.notice;
				if (!notice) return { ok: false };
				const renamed = await renameSession(
					ctx,
					session,
					notice.title,
					notice.previous,
					() => box.value.notice === notice,
				);
				if (renamed !== "renamed") return { ok: false };
				await commit(ctx, {
					...box.value,
					lastAppliedName: notice.previous,
					manualTitle: true,
					notice: null,
					pending: null,
				});
				return { ok: true };
			},
			setMode: async ({ mode }, ctx) => {
				await ensureLoaded(ctx);
				await commit(ctx, {
					...box.value,
					mode,
					manualTitle: mode === "auto" ? false : box.value.manualTitle,
					pending: mode === "auto" ? null : box.value.pending,
				});
				return null;
			},
			toggleAuto: async (_args, ctx) => {
				await ensureLoaded(ctx);
				const mode = box.value.mode === "auto" ? "off" : "auto";
				await commit(ctx, {
					...box.value,
					mode,
					manualTitle: mode === "auto" ? false : box.value.manualTitle,
					pending: mode === "auto" ? null : box.value.pending,
				});
				return null;
			},
			setModel: async ({ provider, model }, ctx) => {
				await ensureLoaded(ctx);
				const next =
					model === "auto"
						? { modelProvider: "", modelId: "auto" }
						: provider === "" || model === ""
							? { modelProvider: "", modelId: "" }
							: { modelProvider: provider, modelId: model };
				await commit(ctx, { ...box.value, ...next, lastError: null });
				return null;
			},
			setEffort: async ({ effort }, ctx) => {
				await ensureLoaded(ctx);
				await commit(ctx, { ...box.value, effort, lastError: null });
				return null;
			},
			setMaxLength: async ({ maxLength }, ctx) => {
				await ensureLoaded(ctx);
				await commit(ctx, { ...box.value, maxLength, lastError: null });
				return null;
			},
			listModels: async () => {
				const models = readModels?.();
				if (!models) return [];
				const names = new Map(models.getProviders().map((p) => [p.id, p.name]));
				return models
					.getModels()
					.map((m) => ({
						provider: m.provider,
						model: m.id,
						label: `${m.name || m.id} — ${names.get(m.provider) ?? m.provider}`,
					}))
					.sort((a, b) => a.label.localeCompare(b.label));
			},
		};
	});

	host.serve(
		ThreadTitles,
		(_params, _principal, _grant, sSelf) => {
			const manager = sSelf.get(LocalManager, {});
			return {
				current: manager.current,
				refresh: (_args, ctx) => manager.refresh({}, ctx),
				accept: (_args, ctx) => manager.accept({}, ctx),
				dismiss: (_args, ctx) => manager.dismiss({}, ctx),
				clearNotice: (_args, ctx) => manager.clearNotice({}, ctx),
				undo: (_args, ctx) => manager.undo({}, ctx),
				setMode: (args, ctx) => manager.setMode(args, ctx),
				toggleAuto: (_args, ctx) => manager.toggleAuto({}, ctx),
				setModel: (args, ctx) => manager.setModel(args, ctx),
				setEffort: (args, ctx) => manager.setEffort(args, ctx),
				setMaxLength: (args, ctx) => manager.setMaxLength(args, ctx),
				listModels: (_args, ctx) => manager.listModels({}, ctx),
			};
		},
		{ admit: admitBySessionAccess(ThreadTitles) },
	);

	contribute(host, threadTitlesPlugin.id("run-end"), (part) => {
		const settings = part.registry(SessionSettings);
		const manager = part.get(LocalManager, {});
		part.contribute(HarnessPlugins, [
			defineExtension({
				name: threadTitlesPlugin.id("titles"),
				hooks: [
					hook(GenerationTask, {
						beforeRequest: (_request, api) => {
							// Pendant le premier tour, ne pas retenir l'API d'une tâche après sa fin.
							if (!readModels?.()) {
								const snapshot = api.models;
								readModels = () => snapshot;
							}
							return undefined;
						},
						onRunEnd: async (end, api, context) => {
							// RunEndApi expose le catalogue courant à chaque lecture, jusqu'à la fermeture du harness.
							readModels = () => (context.abortSignal?.aborted ? undefined : api.models);
							if (end.kind !== "answered" || end.cut !== undefined) return;
							try {
								const now = settings.value;
								if (!now || now.known !== true) return;
								if (api.conversationId !== conversationId(now.main)) return;
								const samples = await readThreadSamples(
									(query, limit, cursor, pageCtx) => api.entries(query, limit, cursor, pageCtx),
									context,
								);
								if (
									!samples.early.some((t) => t.role === "user") &&
									!samples.recent.some((t) => t.role === "user")
								)
									return;
								const runKey = Number(end.last);
								await chord(
									(ctx) => manager.runEnded({ early: samples.early, recent: samples.recent, runKey }, ctx),
									context,
								);
							} catch {
								// Session fermée pendant la lecture : rien à signaler comme erreur de l'extension.
							}
						},
					}),
				],
			}),
		]);
	});
});
