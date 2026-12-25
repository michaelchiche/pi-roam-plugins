import {
	type Ctx,
	contribute,
	defineFacet,
	type PersonId,
	type PiRoamPrincipal,
	type SessionId,
	sleep,
	str,
	type WorkspaceId,
	withAbortSignal,
} from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import type { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import {
	callerKey,
	Http,
	makeWorkspace,
	OwnerAccess,
	ServerRuntime,
	Things,
	thingServer,
	WorkspaceKindOf,
} from "@earendil-works/pi-roam/v1/server";
import { ROOT_MAIN, SessionControl, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { Proposal } from "./contract.ts";
import type { Reply, SessionPort } from "./dispatch.ts";
import { validate } from "./engine.ts";
import { drive } from "./mastra-api.ts";
import { executeMastra } from "./mastra-executor.ts";
import type { Run } from "./model.ts";
import { planAssets } from "./plan-assets.ts";
import { automationsPlugin as plugin } from "./plugin.ts";
import { executeSequential } from "./sequential-executor.ts";
import type { State } from "./state.ts";
import { Store, serveStore } from "./store.ts";

type Context = Ctx<PiRoamPrincipal>;
function choice(id: string, thinking?: string): ModelChoice {
	const split = id.indexOf("/");
	return {
		provider: id.slice(0, split) as ModelChoice["provider"],
		model: id.slice(split + 1) as ModelChoice["model"],
		// Only levels validated by the flow schema reach the worker.
		thinking: (thinking || "medium") as ModelChoice["thinking"],
	};
}
// Check the owner again for background actions; a removed owner cannot keep scheduling work.
async function allowed(person: PersonId, ctx: Context) {
	return (await ctx.get(OwnerAccess, { callerKey: callerKey({ kind: "person", person, name: "" }) })).owner.value;
}
async function project(run: Run, ctx: Context) {
	const workspace = run.flow.project as WorkspaceId;
	return (await ctx.get(WorkspaceKindOf, { workspace })).kind.value === Project.name;
}
async function create(person: PersonId, run: Run, ctx: Context, index?: number) {
	const step = index === undefined ? undefined : run.flow.steps[index];
	const model = step?.model || run.flow.model;
	const name = index === undefined ? `⚡ ${run.flow.name}` : `⚡ ${index + 1} · ${run.flow.name}`;
	const made = await makeWorkspace(
		await ctx.get(Things, {}),
		SessionWorkspace,
		{
			workspace: run.flow.project as WorkspaceId,
			name: name.slice(0, 90),
			by: { kind: "person", person },
			input: {
				shared: false,
				nameFromFirstMessage: false,
				...(model ? { model: choice(model, step?.thinking) } : {}),
			},
		},
		ctx,
	);
	return made.workspace;
}
function signature(run: Run, index: number) {
	return `Automations · ${index + 1}.${run.attempt}${run.flow.mastra ? ` · ${run.id}` : ""}`;
}
async function send(run: Run, index: number, session: string, text: string, ctx: Context) {
	const control = await ctx.get(SessionControl, { session: session as SessionId });
	await control.send(
		{
			conversation: ROOT_MAIN,
			author: { kind: "plugin", plugin: plugin.name, name: signature(run, index) },
			requestId: `${run.id}:${index}:${run.attempt}`,
			text,
			whenBusy: "followUp",
		},
		ctx,
	);
}
async function reply(run: Run, index: number, session: string, ctx: Context): Promise<Reply> {
	const control = await ctx.get(SessionControl, { session: session as SessionId });
	const result = await control.answer({ conversation: ROOT_MAIN, entries: 100 }, ctx);
	if (result.state === "working") return { state: "working" };
	// Mastra has a fresh session per step; multiple answers there are ambiguous.
	if (run.flow.mastra && result.answers.length !== 1) return { state: "unknown" };
	const last = result.answers.at(-1);
	const author = last?.author;
	if (last && author?.kind === "plugin" && author.plugin === plugin.name && author.name === signature(run, index))
		return { state: "answered", text: last.text };
	return { state: "unknown" };
}
async function work(person: PersonId, run: Run, ctx: Context, runtime: ServerRuntime) {
	// Bound individual worker calls, not the Chord checkpoint. A shutdown still aborts the whole pass.
	const timed = <T>(fn: (child: Context) => Promise<T>) =>
		runtime.host.root(fn, withAbortSignal(AbortSignal.timeout(30000), ctx));
	const store = await ctx.get(Store, {});
	const sessions: SessionPort = {
		progress: (before, after) => store.progress({ person, before, after }, ctx),
		send: (i, session, text) => timed((child) => send(run, i, session, text, child)),
		answer: (i, session) => timed((child) => reply(run, i, session, child)),
	};
	if (run.flow.mastra) {
		return executeMastra(
			run,
			{
				...sessions,
				allowed: () => timed(async (child) => (await allowed(person, child)) && (await project(run, child))),
				drive: (event) => drive(run, event, ctx.abortSignal),
				create: (i) => timed((child) => create(person, run, child, i)),
				stop: (session) =>
					timed(async (child) => {
						const control = await child.get(SessionControl, { session: session as SessionId });
						await control.stop({ conversation: ROOT_MAIN }, child);
					}),
			},
			ctx.abortSignal,
		);
	}
	return executeSequential(
		run,
		{
			...sessions,
			check: async () => {
				if (!(await allowed(person, ctx))) throw new Error("Propriétaire indisponible.");
				if (!(await timed((child) => project(run, child)))) throw new Error("Projet Coding introuvable.");
			},
			create: () => timed((child) => create(person, run, child)),
		},
		ctx.abortSignal,
	);
}
const Drafts = plugin.thingValue(Proposal, "drafts", { version: 1, schema: str(), empty: "" });
export default defineFacet((host) => {
	serveStore(host);
	contribute(host, plugin.id("diagram-assets"), (self) => {
		self.contribute(Http, { routes: planAssets });
	});
	thingServer(host, Proposal, {
		values: [Drafts],
		implement: ({ thing, self }) => {
			const draft = Drafts.at(self, thing);
			return { draft: () => draft.value };
		},
		making: async ({ thing, input }, ctx) => {
			const flow = { ...input.flow, id: "", enabled: false };
			validate(flow);
			await Drafts.start(thing, JSON.stringify(flow), ctx);
		},
	});
	contribute(host, plugin.id("scheduler"), (self) => {
		const runtime = self.registry(ServerRuntime);
		self.onLive(async (context) => {
			let lastMinute = -1;
			for (;;) {
				const minute = Math.floor(Date.now() / 60000);
				await runtime.value.host.root(async (ctx) => {
					const store = await ctx.get(Store, {});
					let after: string | undefined;
					do {
						const page = await store.flags.all.page({}, 32, ctx, after ? { after } : {});
						for (const { person, active, scheduled } of page.items) {
							const tick = scheduled && minute !== lastMinute;
							if (!active && !tick) continue;
							if (tick && (await allowed(person, ctx))) await store.tick({ person }, ctx);
							const [row] = (await store.accounts.one.page({ person }, 1, ctx)).items;
							if (!row?.active) continue;
							const state: State = JSON.parse(row.snapshot);
							const jobs = state.runs.filter((r) => r.status === "queued" || r.status === "running");
							await Promise.all(jobs.map((run) => work(person, run, ctx, runtime.value)));
						}
						after = page.next;
					} while (after);
				}, context);
				lastMinute = minute;
				await sleep(1500, context);
			}
		});
	});
});
