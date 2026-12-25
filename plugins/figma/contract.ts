import { bool, lit, MessageSchema, method, nul, obj, oneOf, opt, Server, str, union } from "@earendil-works/pi-roam/v1";
import { figmaPlugin } from "./plugin.ts";

export const LoginStatus = union([lit("signedOut"), lit("pending"), lit("signedIn")]);

export const LoginResultSchema = obj({ ok: bool(), error: str() });
const StartArgs = obj({ clientName: opt(str()), language: opt(oneOf("en", "fr")) });
export const StartResultSchema = obj({ authorizationUrl: str() });
export const StatusResultSchema = obj({ signedIn: bool(), status: str(), error: str() });

/** Contrat local (processus serveur uniquement, jamais exposé aux pages ni aux workers). */
export const FigmaBackend = figmaPlugin.local("backend", {
	version: 2,
	params: {},
	members: {
		signedIn: bool(),
		status: LoginStatus,
		authorizationUrl: str(),
		error: union([MessageSchema, nul()]),
		clientName: str(),
		startLogin: method(StartArgs, StartResultSchema),
		completeLogin: method(obj({ redirectUrl: str() }), LoginResultSchema),
		logout: method(obj({}), nul()),
		bearerToken: method(obj({}), union([str(), nul()])),
		statusNow: method(obj({}), StatusResultSchema),
		forgetServer: method(obj({}), nul()),
	},
});

/** Contrat distant pour les réglages des propriétaires. Ne transporte jamais de jeton. */
export const FigmaAuth = figmaPlugin.remote("auth", {
	version: 2,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: {
		signedIn: bool(),
		status: LoginStatus,
		authorizationUrl: str(),
		error: union([MessageSchema, nul()]),
		clientName: str(),
	},
	methods: {
		start: method(StartArgs, StartResultSchema),
		complete: method(obj({ redirectUrl: str() }), LoginResultSchema),
		logout: method(obj({}), nul()),
		statusNow: method(obj({}), StatusResultSchema),
	},
});

/** État minimal côté agent : aucun lien d’autorisation, aucune opération sur le compte partagé. */
export const FigmaStatus = figmaPlugin.remote("status", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: {},
	methods: { statusNow: method(obj({}), StatusResultSchema) },
});
