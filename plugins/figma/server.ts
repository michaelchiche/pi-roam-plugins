import { createServer as createHttpServer, type Server as HttpServer } from "node:http";
import {
	allow,
	BACKGROUND_CONTEXT,
	type Context,
	constant,
	contribute,
	defineFacet,
	deny,
	invalid,
	obj,
	str,
} from "@earendil-works/pi-roam/v1";
import { type McpServerId, McpServerKind } from "@earendil-works/pi-roam/v1/mcp";
import { admitOwner, makeThing, Things } from "@earendil-works/pi-roam/v1/server";
import { McpSignInSources } from "@earendil-works/pi-roam/v1/server/mcp";
import { Secrets, withSecret } from "@earendil-works/pi-roam/v1/server/secrets";
import { FigmaAuth, FigmaBackend, FigmaStatus } from "./contract.ts";
import { messages } from "./messages.ts";
import {
	buildAuthorizeUrl,
	DEFAULT_CLIENT_NAME,
	exchangeAuthorizationCode,
	FIGMA_MCP_URL,
	type FigmaClientCredentials,
	FigmaOAuthError,
	type FigmaTokenBundle,
	newPkce,
	parseReturnUrl,
	refreshTokens,
	registerFigmaClient,
} from "./oauth.ts";
import { figmaPlugin } from "./plugin.ts";

const SOURCE = "hermes.figma";
const MCP_KEY = figmaPlugin.id("mcp-server");
const REFRESH_SKEW_MS = 60_000;
const LOGIN_TIMEOUT_MS = 10 * 60 * 1000;

/** Seuls des identifiants non secrets sont persistés ici ; le bundle OAuth est chiffré dans Secrets. */
const Stored = figmaPlugin.document("stored", {
	version: 1,
	schema: obj({ secretToken: str(), serverThing: str(), clientName: str() }),
	persist: true,
	checkpointWhen: () => true,
	initial: () => ({ secretToken: "", serverThing: "", clientName: DEFAULT_CLIENT_NAME }),
});

type PendingLogin = {
	readonly state: string;
	readonly verifier: string;
	readonly redirectUri: string;
	readonly client: FigmaClientCredentials;
	readonly server: HttpServer;
	readonly timer: NodeJS.Timeout;
	completion?: Promise<{ ok: boolean; error: string }>;
};

const encodeBundle = (bundle: FigmaTokenBundle): Uint8Array => new TextEncoder().encode(JSON.stringify(bundle));

const decodeBundle = (bytes: Uint8Array): FigmaTokenBundle =>
	JSON.parse(new TextDecoder().decode(bytes)) as FigmaTokenBundle;

function pageHtml(title: string, body: string): string {
	return `<!doctype html><html lang="fr"><meta charset="utf-8"><title>${title}</title><body style="font-family:system-ui,sans-serif;max-width:560px;margin:4rem auto;padding:0 1rem"><h1>${title}</h1><p>${body}</p></body></html>`;
}

async function listenLoopback(server: HttpServer): Promise<number> {
	await new Promise<void>((resolve, reject) => {
		server.once("error", reject);
		server.listen(0, "127.0.0.1", () => {
			server.off("error", reject);
			resolve();
		});
	});
	const addr = server.address();
	if (addr === null || typeof addr !== "object") throw new Error("Écouteur loopback indisponible.");
	return addr.port;
}

export default defineFacet((host) => {
	host.serve(FigmaBackend, (_params, self) => {
		const stored = self.document(Stored);
		const secrets = self.get(Secrets, {});
		const things = self.get(Things, {});

		const signedInW = self.writable(false);
		const statusW = self.writable<"signedOut" | "pending" | "signedIn">("signedOut");
		const authUrlW = self.writable("");
		const errorW = self.writable("");
		// Keep slow provider requests outside the queue. Only a current attempt may commit to the vault.
		let attempt = 0;
		let writes = Promise.resolve();
		function serialize<T>(run: () => Promise<T>): Promise<T> {
			const next = writes.then(run);
			writes = next.then(
				() => {},
				() => {},
			);
			return next;
		}

		let bundleCache: FigmaTokenBundle | null = null;
		let refreshInFlight: Promise<string | null> | null = null;
		let pending: PendingLogin | null = null;

		async function ensureServer(ctx: Context): Promise<McpServerId> {
			const workspace = await things.pi({}, ctx);
			const { thing } = await makeThing(
				things,
				McpServerKind,
				{
					workspace,
					name: "figma",
					input: {
						transport: { kind: "http" as const, url: FIGMA_MCP_URL },
						source: SOURCE,
					},
					by: { kind: "plugin", plugin: figmaPlugin.name },
					key: MCP_KEY,
				},
				ctx,
			);
			return thing;
		}

		function closePending() {
			const current = pending;
			pending = null;
			if (current) {
				clearTimeout(current.timer);
				current.server.close();
				current.server.closeAllConnections();
			}
			authUrlW.set("");
			statusW.set(signedInW.value ? "signedIn" : "signedOut");
		}

		function setAccount(bundle: FigmaTokenBundle | null) {
			bundleCache = bundle;
			signedInW.set(!!bundle);
			if (!pending) statusW.set(bundle ? "signedIn" : "signedOut");
		}

		// Called inside serialize. Never reactivate an old registration under another client's name.
		async function loadBundle(ctx: Context) {
			if (bundleCache) return bundleCache;
			const { secretToken, serverThing, clientName } = stored.value;
			if (!secretToken || !serverThing) return null;
			if (clientName !== DEFAULT_CLIENT_NAME) {
				if (!pending) errorW.set("Ancienne identité OAuth désactivée. Reconnecte Figma avec Pi Roam.");
				return null;
			}
			try {
				const loaded = await withSecret(
					secrets,
					{ thing: serverThing as McpServerId, token: secretToken },
					decodeBundle,
					ctx,
				);
				setAccount(loaded);
				return loaded;
			} catch {
				errorW.set("Connexion Figma illisible. Vérifie le coffre de Pi ou reconnecte Figma.");
				return null;
			}
		}

		async function removeSecret(serverThing: string, token: string, ctx: Context) {
			if (serverThing && token)
				await secrets.remove({ thing: serverThing as McpServerId, token }, ctx).catch(() => {});
		}

		async function clearAccount(ctx: Context, gone = false) {
			const { secretToken, serverThing } = stored.value;
			await stored.change((draft) => {
				draft.secretToken = "";
				if (gone) draft.serverThing = "";
			}, ctx);
			setAccount(null);
			if (!gone) await removeSecret(serverThing, secretToken, ctx);
		}

		const cancelled = { ok: false, error: "Tentative de connexion terminée ou remplacée." };
		async function doExchange(current: PendingLogin, code: string, ctx: Context) {
			try {
				const bundle = await exchangeAuthorizationCode({
					code,
					codeVerifier: current.verifier,
					redirectUri: current.redirectUri,
					client: current.client,
				});
				if (pending !== current) return cancelled;
				const thing = await ensureServer(ctx);
				return await serialize(async () => {
					if (pending !== current) return cancelled;
					// Store under a fresh token before switching accounts: never overwrite the working account on failure.
					const { secretToken, serverThing } = stored.value;
					const token = await secrets.put({ thing, value: encodeBundle(bundle) }, ctx);
					try {
						if (pending !== current) {
							await removeSecret(thing, token, ctx);
							return cancelled;
						}
						await stored.change((draft) => {
							draft.serverThing = thing;
							draft.secretToken = token;
							draft.clientName = DEFAULT_CLIENT_NAME;
						}, ctx);
					} catch (error) {
						await removeSecret(thing, token, ctx);
						throw error;
					}
					setAccount(bundle);
					if (pending === current) {
						closePending();
						errorW.set("");
					}
					await removeSecret(serverThing, secretToken, ctx);
					return { ok: true, error: "" };
				});
			} catch (error) {
				if (pending !== current) return cancelled;
				closePending();
				const message =
					error instanceof FigmaOAuthError
						? error.message
						: "Connexion Figma impossible. Vérifie le réseau et le coffre de Pi avant de réessayer.";
				errorW.set(message);
				return { ok: false, error: message };
			}
		}

		async function doRefresh(ctx: Context) {
			const bundle = await serialize(() => loadBundle(ctx));
			if (!bundle || bundle !== bundleCache) return null;
			if (bundle.expiresAt - Date.now() > REFRESH_SKEW_MS) return bundle.accessToken;
			try {
				const next = await refreshTokens(bundle);
				return await serialize(async () => {
					if (bundle !== bundleCache) return null;
					const { secretToken, serverThing } = stored.value;
					await secrets.replace(
						{ thing: serverThing as McpServerId, token: secretToken, value: encodeBundle(next) },
						ctx,
					);
					bundleCache = next;
					return next.accessToken;
				});
			} catch (error) {
				return serialize(async () => {
					if (bundle !== bundleCache) return null;
					const code = (error as { oauthCode?: string })?.oauthCode;
					if (code === "invalid_grant" || code === "invalid_client") {
						await clearAccount(ctx);
						errorW.set("La session Figma a expiré : reconnecte-toi.");
						return null;
					}
					return bundle.expiresAt > Date.now() ? bundle.accessToken : null;
				});
			}
		}

		async function startLoginImpl({ clientName }: { clientName?: string }, ctx: Context) {
			const id = ++attempt;
			closePending();
			errorW.set("");
			try {
				if (clientName && clientName !== DEFAULT_CLIENT_NAME)
					throw new FigmaOAuthError("Seule l’identité OAuth Pi Roam est acceptée.");
				const previous = await serialize(() => loadBundle(ctx));
				const client = previous
					? { clientId: previous.clientId, clientSecret: previous.clientSecret }
					: await registerFigmaClient(DEFAULT_CLIENT_NAME);
				const pkce = await newPkce();
				if (id !== attempt) throw new Error();
				const server = createHttpServer((req, res) => {
					const current = pending;
					const url = URL.parse(req.url ?? "/", "http://127.0.0.1");
					if (req.method !== "GET" || current?.server !== server || !url || url.pathname !== "/callback") {
						res.writeHead(404).end();
						return;
					}
					const parsed = parseReturnUrl(current.redirectUri + url.search, current.state, current.redirectUri);
					if ("error" in parsed) {
						res.writeHead(400, { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" }).end(
							parsed.error,
						);
						if (
							!current.completion &&
							url.searchParams.getAll("state").length === 1 &&
							url.searchParams.get("state") === current.state &&
							url.searchParams.has("error")
						) {
							errorW.set(parsed.error);
							closePending();
						}
						return;
					}
					res.writeHead(200, {
						"content-type": "text/html; charset=utf-8",
						connection: "close",
						"cache-control": "no-store",
					});
					res.end(
						pageHtml(
							"Connexion Figma reçue",
							"Vous pouvez fermer cet onglet et vérifier le statut dans les préférences de Pi Roam.",
						),
					);
					current.completion ??= doExchange(current, parsed.code, BACKGROUND_CONTEXT);
				});
				server.unref();
				try {
					const port = await listenLoopback(server);
					ctx.abortSignal?.throwIfAborted();
					if (id !== attempt) throw new Error();
					const redirectUri = `http://127.0.0.1:${port}/callback`;
					const authorizationUrl = buildAuthorizeUrl({
						clientId: client.clientId,
						redirectUri,
						state: pkce.state,
						challenge: pkce.challenge,
					});
					const timer = setTimeout(() => {
						if (pending?.server !== server || pending.completion) return;
						closePending();
						errorW.set("La demande d’autorisation a expiré. Relance la connexion.");
					}, LOGIN_TIMEOUT_MS);
					timer.unref();
					pending = { state: pkce.state, verifier: pkce.verifier, redirectUri, client, server, timer };
					authUrlW.set(authorizationUrl);
					errorW.set("");
					statusW.set("pending");
					return { authorizationUrl };
				} catch (error) {
					server.close();
					throw error;
				}
			} catch (error) {
				if (id === attempt)
					errorW.set(
						error instanceof FigmaOAuthError
							? error.message
							: "Impossible de préparer la connexion. Vérifie le réseau et réessaie.",
					);
				throw invalid("args", "figma: authorization unavailable", { message: messages.message("authFailed") });
			}
		}

		async function completeLoginImpl({ redirectUrl }: { redirectUrl: string }, ctx: Context) {
			const current = pending;
			if (!current) return cancelled;
			const parsed = parseReturnUrl(redirectUrl, current.state, current.redirectUri);
			if ("error" in parsed) {
				errorW.set(parsed.error);
				return { ok: false, error: parsed.error };
			}
			current.completion ??= doExchange(current, parsed.code, ctx);
			return current.completion;
		}

		self.onLive(async (ctx) => {
			ctx.abortSignal?.addEventListener(
				"abort",
				() => {
					attempt++;
					closePending();
				},
				{ once: true },
			);
			await serialize(() => loadBundle(ctx));
		});
		async function disconnect(ctx: Context, gone: boolean) {
			attempt++;
			closePending();
			await serialize(() => clearAccount(ctx, gone));
			errorW.set("");
			return null;
		}
		return {
			signedIn: self.derive([signedInW], ([v]) => v),
			status: self.derive([statusW], ([v]) => v),
			authorizationUrl: self.derive([authUrlW], ([v]) => v),
			error: self.derive([errorW], ([v]) => v),
			clientName: constant(DEFAULT_CLIENT_NAME),
			startLogin: startLoginImpl,
			completeLogin: completeLoginImpl,
			logout: (_args, ctx) => disconnect(ctx, false),
			bearerToken: async (_args, ctx) => {
				if (!stored.value.secretToken) return null;
				refreshInFlight ??= doRefresh(ctx).finally(() => {
					refreshInFlight = null;
				});
				return refreshInFlight;
			},
			statusNow: async () => ({ signedIn: signedInW.value, status: statusW.value, error: errorW.value }),
			forgetServer: (_args, ctx) => disconnect(ctx, true),
		};
	});
	contribute(host, figmaPlugin.id("mcp-source"), (object) => {
		const backend = object.get(FigmaBackend, {});
		const changes = object.writable(0);
		const bump = () => {
			changes.set(changes.value + 1);
		};
		object.on(backend.signedIn, bump);
		object.on(backend.status, bump);

		object.contribute(McpSignInSources, [
			{
				source: SOURCE,
				maker: figmaPlugin.name,
				label: messages.message("sourceLabel"),
				signedOut: messages.message("sourceSignedOut"),
				url: () => FIGMA_MCP_URL,
				token: async (context) => {
					const token = await backend.bearerToken({}, context);
					return token ?? undefined;
				},
				changes,
				gone: async (_server, ctx) => {
					await backend.forgetServer({}, ctx);
				},
			},
		]);
	});

	host.serve(
		FigmaAuth,
		(_params, _principal, _grant, self) => {
			const backend = self.get(FigmaBackend, {});
			return {
				signedIn: backend.signedIn,
				status: backend.status,
				authorizationUrl: backend.authorizationUrl,
				error: backend.error,
				clientName: backend.clientName,
				start: ({ clientName }, ctx) => backend.startLogin({ clientName }, ctx),
				complete: ({ redirectUrl }, ctx) => backend.completeLogin({ redirectUrl }, ctx),
				logout: (_args, ctx) => backend.logout({}, ctx),
				statusNow: (_args, ctx) => backend.statusNow({}, ctx),
			};
		},
		{ admit: admitOwner },
	);
	host.serve(
		FigmaStatus,
		(_params, _principal, _grant, self) => {
			const backend = self.get(FigmaBackend, {});
			return { statusNow: (_args, ctx) => backend.statusNow({}, ctx) };
		},
		{
			admit: (_params, principal) => constant(principal.kind === "worker" ? allow({}) : deny("Réservé aux agents.")),
		},
	);
});
