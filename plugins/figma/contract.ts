import { bool, lit, method, nul, obj, opt, Server, str, union } from "@earendil-works/pi-roam/v1";
import { figmaPlugin } from "./plugin.ts";

export const LoginStatus = union([lit("signedOut"), lit("pending"), lit("signedIn")]);

export const LoginResultSchema = obj({ ok: bool(), error: str() });
export const StartResultSchema = obj({ authorizationUrl: str() });
export const StatusResultSchema = obj({ signedIn: bool(), status: str(), error: str() });

/** Contrat local (processus serveur uniquement, jamais exposé aux pages ni aux workers). */
export const FigmaBackend = figmaPlugin.local("backend", {
	version: 1,
	params: {},
	members: {
		signedIn: bool(),
		status: LoginStatus,
		authorizationUrl: str(),
		error: str(),
		clientName: str(),
		startLogin: method(obj({ clientName: opt(str()) }), StartResultSchema),
		completeLogin: method(obj({ redirectUrl: str() }), LoginResultSchema),
		logout: method(obj({}), nul()),
		bearerToken: method(obj({}), union([str(), nul()])),
		statusNow: method(obj({}), StatusResultSchema),
		forgetServer: method(obj({}), nul()),
	},
});

/** Contrat distant pour les réglages des propriétaires. Ne transporte jamais de jeton. */
export const FigmaAuth = figmaPlugin.remote("auth", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: {
		signedIn: bool(),
		status: LoginStatus,
		authorizationUrl: str(),
		error: str(),
		clientName: str(),
	},
	methods: {
		start: method(obj({ clientName: opt(str()) }), StartResultSchema),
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
