import assert from "node:assert/strict";
import { test } from "node:test";
import {
	buildAuthorizeUrl,
	DEFAULT_CLIENT_NAME,
	exchangeAuthorizationCode,
	FIGMA_MCP_URL,
	newPkce,
	parseReturnUrl,
	refreshTokens,
	registerFigmaClient,
} from "../oauth.ts";

test("newPkce produit des valeurs base64url distinctes et S256 cohérent", async () => {
	const a = await newPkce();
	const b = await newPkce();
	assert.notEqual(a.verifier, b.verifier);
	assert.notEqual(a.state, b.state);
	const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(a.verifier));
	assert.equal(a.challenge, Buffer.from(digest).toString("base64url"));
});

test("buildAuthorizeUrl cible Figma avec PKCE, scope et resource MCP", () => {
	const url = new URL(
		buildAuthorizeUrl({
			clientId: "client-123",
			redirectUri: "http://127.0.0.1:43210/callback",
			state: "st-1",
			challenge: "ch-1",
		}),
	);
	assert.equal(url.origin + url.pathname, "https://www.figma.com/oauth/mcp");
	assert.equal(url.searchParams.get("client_id"), "client-123");
	assert.equal(url.searchParams.get("redirect_uri"), "http://127.0.0.1:43210/callback");
	assert.equal(url.searchParams.get("code_challenge_method"), "S256");
	assert.equal(url.searchParams.get("scope"), "mcp:connect");
	assert.equal(url.searchParams.get("resource"), FIGMA_MCP_URL);
});

test("parseReturnUrl valide state et extrait code ou erreur", () => {
	const ok = parseReturnUrl("http://127.0.0.1:51234/callback?code=abc&state=s1&iss=https%3A%2F%2Fapi.figma.com", "s1");
	assert.deepEqual(ok, { code: "abc" });

	// localhost au lieu de 127.0.0.1 est accepté si state correspond
	const local = parseReturnUrl("http://localhost:51234/callback?code=abc&state=s1", "s1");
	assert.deepEqual(local, { code: "abc" });

	const badState = parseReturnUrl("http://127.0.0.1:51234/callback?code=abc&state=other", "s1");
	assert.ok("error" in badState);

	const nonLoopback = parseReturnUrl("https://evil.example/callback?code=abc&state=s1", "s1");
	assert.ok("error" in nonLoopback);

	const oauthErr = parseReturnUrl("http://127.0.0.1:51234/callback?error=access_denied&state=s1", "s1");
	assert.ok("error" in oauthErr);
});

test("registerFigmaClient renvoie un message explicite sur un client_name refusé (403)", async () => {
	const fakeFetch = (async () => new Response("Forbidden", { status: 403 })) as typeof fetch;
	await assert.rejects(() => registerFigmaClient(DEFAULT_CLIENT_NAME, fakeFetch), /Pi Roam.*HTTP 403.*autoriser/);
});

test("registerFigmaClient envoie le nom de Pi Roam et un redirect loopback", async () => {
	let sentBody: Record<string, unknown> = {};
	const fakeFetch = (async (_url: unknown, init?: RequestInit) => {
		sentBody = JSON.parse(String(init?.body));
		return new Response(JSON.stringify({ client_id: "cid", client_secret: "csec" }), { status: 201 });
	}) as typeof fetch;
	const res = await registerFigmaClient(DEFAULT_CLIENT_NAME, fakeFetch);
	assert.equal(res.clientId, "cid");
	assert.equal(sentBody.client_name, DEFAULT_CLIENT_NAME);
	assert.deepEqual(sentBody.redirect_uris, ["http://127.0.0.1/callback"]);
	assert.equal(sentBody.token_endpoint_auth_method, "client_secret_basic");
});

test("exchangeAuthorizationCode puis refreshTokens utilisent Basic auth et conservent le refresh token en rotation", async () => {
	const seen: { auth: string | null; body: URLSearchParams }[] = [];
	const fakeFetch = (async (_url: unknown, init?: RequestInit) => {
		const headers = new Headers(init?.headers);
		seen.push({ auth: headers.get("authorization"), body: new URLSearchParams(String(init?.body)) });
		if (seen.length === 1) {
			return new Response(JSON.stringify({ access_token: "at1", refresh_token: "rt1", expires_in: 1800 }));
		}
		// Deuxième appel : rotation du refresh token omise par la réponse
		return new Response(JSON.stringify({ access_token: "at2", expires_in: 1800 }));
	}) as typeof fetch;

	const bundle = await exchangeAuthorizationCode(
		{
			code: "the-code",
			codeVerifier: "verifier",
			redirectUri: "http://127.0.0.1:40000/callback",
			client: { clientId: "cid", clientSecret: "csec" },
		},
		fakeFetch,
	);
	assert.equal(bundle.refreshToken, "rt1");
	assert.equal(seen[0].auth, `Basic ${Buffer.from("cid:csec").toString("base64")}`);
	assert.equal(seen[0].body.get("redirect_uri"), "http://127.0.0.1:40000/callback");
	assert.equal(seen[0].body.get("resource"), FIGMA_MCP_URL);

	const refreshed = await refreshTokens(bundle, fakeFetch);
	assert.equal(refreshed.accessToken, "at2");
	assert.equal(refreshed.refreshToken, "rt1");
	assert.equal(seen[1].body.get("grant_type"), "refresh_token");
});

test("refuse une autre identité avant tout enregistrement et ne réaffiche pas les réponses du fournisseur", async () => {
	assert.equal(DEFAULT_CLIENT_NAME, "Pi Roam");
	let calls = 0;
	const refused: typeof fetch = async (_url, init) => {
		calls++;
		assert.equal(init?.redirect, "error");
		return new Response("detail-confidentiel", { status: 400 });
	};
	await assert.rejects(registerFigmaClient("Ancien client", refused), /Pi Roam/);
	assert.equal(calls, 0);
	await assert.rejects(registerFigmaClient(DEFAULT_CLIENT_NAME, refused), (error: Error) => {
		assert.match(error.message, /400/);
		assert.doesNotMatch(error.message, /detail-confidentiel/);
		return true;
	});
	assert.equal(calls, 1);
	await assert.rejects(
		exchangeAuthorizationCode(
			{
				code: "x",
				codeVerifier: "v",
				redirectUri: "http://127.0.0.1:7777/callback",
				client: { clientId: "id", clientSecret: "s" },
			},
			async (_url, init) => {
				assert.equal(init?.redirect, "error");
				return Response.json({ error: "invalid_grant", error_description: "detail-confidentiel" }, { status: 400 });
			},
		),
		(error: Error) => {
			assert.match(error.message, /invalid_grant/);
			assert.doesNotMatch(error.message, /detail-confidentiel/);
			return true;
		},
	);
});

test("refuse les retours ambigus, les identifiants dans l'URL et tout autre chemin", () => {
	for (const raw of [
		"http://127.0.0.1:51234/other?code=abc&state=s1",
		"http://a:b@127.0.0.1:51234/callback?code=abc&state=s1",
		"http://localhost:51234/callback?code=abc&state=s1&state=other",
		"http://localhost:51234/callback?code=abc&state=s1&code=def",
		"http://localhost:51234/callback?code=abc&state=s1#fragment",
	])
		assert.ok("error" in parseReturnUrl(raw, "s1"));
	assert.doesNotMatch(
		JSON.stringify(parseReturnUrl("http://localhost:51234/callback?error=detail-confidentiel&state=s1", "s1")),
		/detail-confidentiel/,
	);
});
