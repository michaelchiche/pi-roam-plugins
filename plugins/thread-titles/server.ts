import {
	allow,
	constant,
	defineFacet,
	deny,
	forbidden,
	method,
	nul,
	obj,
	PI_WORKSPACE,
	SessionId,
	str,
	Workspace,
} from "@earendil-works/pi-roam/v1";
import { SessionModels } from "@earendil-works/pi-roam/v1/providers";
import { DEFAULT_TITLE_CONFIG, GlobalTitleSettings, TitleConfigSchema, TitlePersistence } from "./contract.ts";
import { messages } from "./messages.ts";
import { threadTitlesPlugin } from "./plugin.ts";

const TitleRows = threadTitlesPlugin.table("title-states", {
	version: 1,
	columns: { session: SessionId, snapshot: str() },
	key: ["session"],
});

const TitleStore = threadTitlesPlugin.local("title-store", {
	version: 1,
	params: {},
	members: {
		read: method(obj({ session: SessionId }), str()),
		write: method(obj({ session: SessionId, snapshot: str() }), nul()),
	},
});

/** Préférences communes, conservées sous le même identifiant pour les installations existantes. */
const GlobalConfigDoc = threadTitlesPlugin.document("global-title-config", {
	schema: TitleConfigSchema,
	version: 1,
	persist: true,
	checkpointWhen: () => true,
	initial: () => ({ ...DEFAULT_TITLE_CONFIG }),
});

const GlobalConfigStore = threadTitlesPlugin.local("global-config-store", {
	version: 1,
	params: {},
	members: {
		config: TitleConfigSchema,
		save: method(obj({ config: TitleConfigSchema }), nul()),
	},
});

export default defineFacet((host) => {
	host.serve(GlobalConfigStore, (_params, self) => {
		const stored = self.document(GlobalConfigDoc);
		return {
			config: self.derive([stored], ([value]) => value),
			save: async ({ config }, ctx) => {
				await stored.change((draft) => {
					Object.assign(draft, config);
				}, ctx);
				return null;
			},
		};
	});

	host.serve(
		GlobalTitleSettings,
		(_params, _principal, _grant, self) => {
			const store = self.get(GlobalConfigStore, {});
			return {
				config: store.config,
				read: async () => ({ ...store.config.value }),
				save: ({ config }, ctx) => {
					if (ctx.principal?.kind !== "person" && ctx.principal?.kind !== "server") {
						throw forbidden(messages("personRequired"), { message: messages.message("personRequired") });
					}
					return store.save({ config }, ctx);
				},
				listModels: async (_args, ctx) => {
					// SessionModels attend l’identifiant réel de Global, pas l’alias de Workspace.
					const root = await ctx.get(Workspace, { workspace: PI_WORKSPACE });
					const workspace = root.info.value.workspace;
					root.release();
					const ref = await ctx.get(SessionModels, { workspace, agents: "new" });
					try {
						const listFn = ref.list?.bind(ref);
						if (!listFn) throw forbidden(messages("listDenied"), { message: messages.message("listDenied") });
						const rows = await listFn({ query: "" }, ctx);
						return rows
							.flatMap((row) =>
								row.models.map((m) => ({
									provider: String(row.provider),
									model: String(m.model),
									label: `${m.name || m.model} — ${row.name}`,
								})),
							)
							.sort((a, b) => a.label.localeCompare(b.label));
					} finally {
						ref.release();
					}
				},
			};
		},
		{
			admit: (_params, principal) =>
				constant(
					principal.kind === "person" || principal.kind === "server" || principal.kind === "worker"
						? allow({})
						: deny(messages("settingsDenied"), messages.message("settingsDenied")),
				),
		},
	);
	host.serve(TitleStore, (_params, self) => {
		const rows = self.table(TitleRows);
		return {
			read: ({ session }, ctx) => self.tx(async (tx) => (await tx.get(rows, { session }))?.snapshot ?? "", ctx),
			write: ({ session, snapshot }, ctx) =>
				self.tx(async (tx) => {
					tx.put(rows, { session, snapshot });
					return null;
				}, ctx),
		};
	});

	host.serve(
		TitlePersistence,
		({ session }, _principal, _grant, self) => {
			const store = self.get(TitleStore, {});
			return {
				load: (_args, ctx) => store.read({ session }, ctx),
				save: ({ snapshot }, ctx) => store.write({ session, snapshot }, ctx),
			};
		},
		{
			admit: ({ session }, principal) =>
				constant(
					principal.kind === "server" || (principal.kind === "worker" && principal.session === session)
						? allow({})
						: deny(messages("stateDenied"), messages.message("stateDenied")),
				),
		},
	);
});
