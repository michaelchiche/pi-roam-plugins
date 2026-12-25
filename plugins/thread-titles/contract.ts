import {
	arr,
	bool,
	int,
	lit,
	MessageSchema,
	method,
	nul,
	obj,
	opt,
	Server,
	Session,
	SessionId,
	type Static,
	str,
	union,
} from "@earendil-works/pi-roam/v1";
import { threadTitlesPlugin } from "./plugin.ts";

export const ModeSchema = union([lit("auto"), lit("ask"), lit("off")]);
export type TitleMode = Static<typeof ModeSchema>;

/** Modèle utilisé par défaut pour nommer les threads : Kimi K3.2 Flash. */
export const DEFAULT_TITLE_MODEL = {
	model: "k3.2-flash",
	label: "Kimi K3.2 Flash",
} as const;

export const EffortSchema = union([
	lit("off"),
	lit("minimal"),
	lit("low"),
	lit("medium"),
	lit("high"),
	lit("xhigh"),
	lit("max"),
]);
export type TitleEffort = Static<typeof EffortSchema>;
export const DEFAULT_TITLE_EFFORT: TitleEffort = "low";
export const DEFAULT_MAX_TITLE_LENGTH = 30;

export const TitleConfigSchema = obj({
	mode: ModeSchema,
	/** `""` : Kimi K3.2 Flash par défaut ; `modelId: "auto"` : modèle le moins cher. */
	modelProvider: str(),
	modelId: str(),
	effort: EffortSchema,
	maxLength: int({ min: 10, max: 200 }),
});
export type TitleConfig = Static<typeof TitleConfigSchema>;

export const DEFAULT_TITLE_CONFIG: TitleConfig = {
	mode: "auto",
	modelProvider: "",
	modelId: "",
	effort: DEFAULT_TITLE_EFFORT,
	maxLength: DEFAULT_MAX_TITLE_LENGTH,
};

export const ModelOptionSchema = obj({
	provider: str(),
	model: str(),
	label: str(),
});
export type ModelOption = Static<typeof ModelOptionSchema>;

export const PendingTitleSchema = obj({
	title: str(),
	previous: str(),
	reason: str(),
});
export type PendingTitle = Static<typeof PendingTitleSchema>;

export const TitleNoticeSchema = obj({
	title: str(),
	previous: str(),
});

export const TitleStateSchema = obj({
	mode: ModeSchema,
	/** `""` : le modèle par défaut du plugin (`modelId === "auto"` : modèle le moins cher). */
	modelProvider: str(),
	modelId: str(),
	effort: EffortSchema,
	maxLength: int({ min: 10, max: 200 }),
	status: union([lit("idle"), lit("checking")]),
	initialized: bool(),
	lastAppliedName: union([str(), nul()]),
	manualTitle: bool(),
	pending: union([PendingTitleSchema, nul()]),
	notice: union([TitleNoticeSchema, nul()]),
	dismissed: union([str(), nul()]),
	lastError: union([str(), nul()]),
});
export type TitleState = Static<typeof TitleStateSchema>;

export const INITIAL_TITLE_STATE: TitleState = {
	mode: "auto",
	modelProvider: "",
	modelId: "",
	effort: DEFAULT_TITLE_EFFORT,
	maxLength: DEFAULT_MAX_TITLE_LENGTH,
	status: "idle",
	initialized: false,
	lastAppliedName: null,
	manualTitle: false,
	pending: null,
	notice: null,
	dismissed: null,
	lastError: null,
};

export const TurnSchema = obj({
	role: union([lit("user"), lit("assistant")]),
	text: str(),
});

/** Keep a plain English fallback for non-UI callers and provider errors. */
export const CheckResultSchema = obj({ ok: bool(), message: str(), localized: opt(MessageSchema) });
export type CheckResult = Static<typeof CheckResultSchema>;

/** Propositions et commandes du titre, servies sur le worker de la session. */
export const ThreadTitles = threadTitlesPlugin.remote("titles", {
	version: 5,
	params: { session: SessionId },
	hostAddress: ({ session }) => Session({ session }),
	admission: obj({}),
	state: { current: TitleStateSchema },
	methods: {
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

/** Persistance sur le serveur, réservée au worker de la session concernée. */
export const TitlePersistence = threadTitlesPlugin.remote("persistence", {
	version: 1,
	params: { session: SessionId },
	hostAddress: () => Server(),
	admission: obj({}),
	state: {},
	methods: {
		load: method(obj({}), str()),
		save: method(obj({ snapshot: str() }), nul()),
	},
});

/** Réglages globaux des titres, édités dans « Vos réglages » et lus par les workers. */
export const GlobalTitleSettings = threadTitlesPlugin.remote("global-settings", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: { config: TitleConfigSchema },
	methods: {
		save: method(obj({ config: TitleConfigSchema }), nul()),
		read: method(obj({}), TitleConfigSchema),
		listModels: method(obj({}), arr(ModelOptionSchema)),
	},
});
