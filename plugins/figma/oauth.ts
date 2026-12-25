// OAuth Authorization Code + PKCE pour le MCP Figma. Identité fixe, retour local et authentification
// client_secret_basic. L’autorisation de l’enregistrement de Pi Roam reste à la discrétion de Figma.
// Aucun appel réseau au chargement ; les tests injectent un fournisseur simulé.

import type { MessageData } from "@earendil-works/pi-roam/v1";
import { messages } from "./messages.ts";

export const FIGMA_MCP_URL = "https://mcp.figma.com/mcp";
export const AUTHORIZE_ENDPOINT = "https://www.figma.com/oauth/mcp";
export const TOKEN_ENDPOINT = "https://api.figma.com/v1/oauth/token";
export const REGISTER_ENDPOINT = "https://api.figma.com/v1/oauth/mcp/register";
export const SCOPE = "mcp:connect";
export const DEFAULT_CLIENT_NAME = "Pi Roam";
/** Only fixed messages may be shown in settings. Never echo a provider response or a thrown fetch error. */
export class FigmaOAuthError extends Error {
	readonly detail: MessageData;
	readonly oauthCode: string | undefined;
	constructor(detail: MessageData, oauthCode?: string) {
		super(messages.render(detail));
		this.detail = detail;
		this.oauthCode = oauthCode;
	}
}
/** Redirect URI portless enregistrée au DCR ; le port éphémère réel est passé dans `redirect_uri` à l'autorisation. */
export const REGISTER_REDIRECT_URI = "http://127.0.0.1/callback";

export type FigmaClientCredentials = {
	readonly clientId: string;
	readonly clientSecret: string;
};

export type FigmaTokenBundle = {
	readonly clientId: string;
	readonly clientSecret: string;
	readonly accessToken: string;
	readonly refreshToken: string;
	/** Horodatage ms d'expiration (estimé à défaut de `expires_in`). */
	readonly expiresAt: number;
	readonly scope: string;
};

const DEFAULT_EXPIRES_IN_S = 3600;

export async function newPkce(): Promise<{ verifier: string; challenge: string; state: string }> {
	const verifierBytes = crypto.getRandomValues(new Uint8Array(32));
	const verifier = Buffer.from(verifierBytes).toString("base64url");
	const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
	const challenge = Buffer.from(digest).toString("base64url");
	const state = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64url");
	return { verifier, challenge, state };
}

export function buildAuthorizeUrl(args: {
	readonly clientId: string;
	readonly redirectUri: string;
	readonly state: string;
	readonly challenge: string;
}): string {
	const url = new URL(AUTHORIZE_ENDPOINT);
	url.searchParams.set("response_type", "code");
	url.searchParams.set("client_id", args.clientId);
	url.searchParams.set("code_challenge", args.challenge);
	url.searchParams.set("code_challenge_method", "S256");
	url.searchParams.set("redirect_uri", args.redirectUri);
	url.searchParams.set("state", args.state);
	url.searchParams.set("scope", SCOPE);
	url.searchParams.set("resource", FIGMA_MCP_URL);
	return url.href;
}

export async function registerFigmaClient(
	clientName: string,
	fetchImpl: typeof fetch = fetch,
): Promise<FigmaClientCredentials & { readonly clientName: string }> {
	if (clientName !== DEFAULT_CLIENT_NAME) throw new FigmaOAuthError(messages.message("identity"));
	const res = await fetchImpl(REGISTER_ENDPOINT, {
		method: "POST",
		redirect: "error",
		headers: { Accept: "application/json", "Content-Type": "application/json" },
		body: JSON.stringify({
			client_name: clientName,
			redirect_uris: [REGISTER_REDIRECT_URI],
			grant_types: ["authorization_code", "refresh_token"],
			response_types: ["code"],
			token_endpoint_auth_method: "client_secret_basic",
			application_type: "native",
			scope: SCOPE,
		}),
		signal: AbortSignal.timeout(20_000),
	});
	if (!res.ok) {
		throw new FigmaOAuthError(
			res.status === 403 ? messages.message("forbidden") : messages.message("registrationFailed", res.status),
		);
	}
	const data = (await res.json()) as Record<string, unknown>;
	if (typeof data.client_id !== "string" || !data.client_id) {
		throw new FigmaOAuthError(messages.message("missingId"));
	}
	if (typeof data.client_secret !== "string" || !data.client_secret) {
		throw new FigmaOAuthError(messages.message("missingSecret"));
	}
	return { clientId: data.client_id, clientSecret: data.client_secret, clientName };
}

type RawTokens = {
	access_token?: unknown;
	refresh_token?: unknown;
	expires_in?: unknown;
	scope?: unknown;
	error?: unknown;
};

async function tokenRequest(
	params: URLSearchParams,
	client: FigmaClientCredentials,
	fetchImpl: typeof fetch,
): Promise<{ accessToken: string; refreshToken?: string; expiresIn?: number; scope?: string }> {
	params.set("resource", FIGMA_MCP_URL);
	const basic = Buffer.from(`${client.clientId}:${client.clientSecret}`).toString("base64");
	const res = await fetchImpl(TOKEN_ENDPOINT, {
		method: "POST",
		redirect: "error",
		headers: {
			Accept: "application/json",
			"Content-Type": "application/x-www-form-urlencoded",
			Authorization: `Basic ${basic}`,
		},
		body: params,
		signal: AbortSignal.timeout(20_000),
	});
	const text = await res.text();
	let body: RawTokens = {};
	try {
		body = (JSON.parse(text) as RawTokens | null) ?? {};
	} catch {
		// corps non JSON : message générique ci-dessous
	}
	if (typeof body.error === "string" || !res.ok) {
		const code =
			body.error === "invalid_grant" || body.error === "invalid_client" ? body.error : `HTTP ${res.status}`;
		throw new FigmaOAuthError(messages.message("tokenFailed", code), code);
	}
	if (typeof body.access_token !== "string" || !body.access_token) {
		throw new FigmaOAuthError(messages.message("missingAccess"));
	}
	const expiresIn = typeof body.expires_in === "number" && body.expires_in > 0 ? body.expires_in : undefined;
	return {
		accessToken: body.access_token,
		...(typeof body.refresh_token === "string" && body.refresh_token ? { refreshToken: body.refresh_token } : {}),
		...(expiresIn !== undefined ? { expiresIn } : {}),
		...(typeof body.scope === "string" ? { scope: body.scope } : {}),
	};
}

export async function exchangeAuthorizationCode(
	args: {
		readonly code: string;
		readonly codeVerifier: string;
		readonly redirectUri: string;
		readonly client: FigmaClientCredentials;
	},
	fetchImpl: typeof fetch = fetch,
): Promise<FigmaTokenBundle> {
	const raw = await tokenRequest(
		new URLSearchParams({
			grant_type: "authorization_code",
			code: args.code,
			code_verifier: args.codeVerifier,
			redirect_uri: args.redirectUri,
		}),
		args.client,
		fetchImpl,
	);
	if (!raw.refreshToken) throw new FigmaOAuthError(messages.message("missingRefresh"));
	return {
		clientId: args.client.clientId,
		clientSecret: args.client.clientSecret,
		accessToken: raw.accessToken,
		refreshToken: raw.refreshToken,
		expiresAt: Date.now() + (raw.expiresIn ?? DEFAULT_EXPIRES_IN_S) * 1000,
		scope: raw.scope ?? SCOPE,
	};
}

export async function refreshTokens(
	bundle: FigmaTokenBundle,
	fetchImpl: typeof fetch = fetch,
): Promise<FigmaTokenBundle> {
	const raw = await tokenRequest(
		new URLSearchParams({
			grant_type: "refresh_token",
			refresh_token: bundle.refreshToken,
		}),
		{ clientId: bundle.clientId, clientSecret: bundle.clientSecret },
		fetchImpl,
	);
	return {
		clientId: bundle.clientId,
		clientSecret: bundle.clientSecret,
		accessToken: raw.accessToken,
		// Figma peut faire tourner le refresh token : ne remplacer que s'il en fournit un nouveau.
		refreshToken: raw.refreshToken ?? bundle.refreshToken,
		expiresAt: Date.now() + (raw.expiresIn ?? DEFAULT_EXPIRES_IN_S) * 1000,
		scope: raw.scope ?? bundle.scope,
	};
}

/** Valide le retour local et sa tentative. Le serveur compare également le port de l’écouteur éphémère. */
export function parseReturnUrl(
	raw: string,
	expectedState: string,
	expectedRedirect?: string,
): { readonly code: string } | { readonly error: "invalidUrl" | "notLocal" | "wrongState" | "denied" | "invalidCode" } {
	const url = URL.parse(raw.trim());
	if (!url) return { error: "invalidUrl" };
	if (
		url.protocol !== "http:" ||
		(url.hostname !== "127.0.0.1" && url.hostname !== "localhost") ||
		url.pathname !== "/callback" ||
		url.username ||
		url.password ||
		url.hash ||
		(expectedRedirect && url.port !== new URL(expectedRedirect).port)
	) {
		return { error: "notLocal" };
	}
	if (url.searchParams.getAll("state").length !== 1 || url.searchParams.get("state") !== expectedState) {
		return { error: "wrongState" };
	}
	if (url.searchParams.has("error")) return { error: "denied" };
	const code = url.searchParams.get("code");
	if (!code || url.searchParams.getAll("code").length !== 1) return { error: "invalidCode" };
	return { code };
}
