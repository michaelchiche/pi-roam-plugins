// Exercise the real Durable boundaries, with the first answer and its afterRun held independently.
import assert from "node:assert/strict";
import { it, type TestContext } from "node:test";
import { BACKGROUND_CONTEXT as ctx, untilAborted, withCancel } from "@earendil-works/pi-roam/v1";
import { inputDraft } from "@earendil-works/pi-roam/v1/harness";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import {
	createModels,
	createRegistry,
	defineExtension,
	fauxAssistantMessage,
	fauxProvider,
	GenerationTask,
	Harness,
	hook,
	LiveDoc,
	MemoryStorage,
} from "@earendil-works/pi-roam/v1/worker";
import { StopsDoc } from "@earendil-works/pi-roam/v1/worker/sessions";
import { ForcedDoc, force } from "../worker.ts";

const author = { kind: "person", person: ids.person("owner"), name: "Moi" } as const;

async function queued(t: TestContext, response = fauxAssistantMessage("Réponse")) {
	const ready = Promise.withResolvers<void>();
	const answer = Promise.withResolvers<void>();
	const finish = Promise.withResolvers<void>();
	const faux = fauxProvider();
	faux.setResponses([response, fauxAssistantMessage("Corrigé")]);
	const models = createModels();
	models.setProvider(faux.provider);
	const registry = createRegistry();
	registry.install(
		defineExtension({
			name: "fixture",
			hooks: [
				hook(GenerationTask, {
					afterResponse: async (_message, _api, context) => {
						if (faux.state.callCount !== 1) return;
						ready.resolve();
						await Promise.race([answer.promise, untilAborted(context)]);
					},
					afterRun: async (_run, _api, context) => {
						if (faux.state.callCount === 1) await Promise.race([finish.promise, untilAborted(context)]);
						return undefined;
					},
				}),
			],
		}),
	);
	const settings = { retry: { enabled: false }, steeringMode: "all", followUpMode: "all" } as const;
	const durable = await Harness.open(new MemoryStorage(), { models, registry, settings }, ctx);
	t.after(() => durable.close(ctx));
	const { provider, id: modelId } = faux.getModel();
	const current = await durable.root(ctx, { agent: { model: { provider, modelId } } });
	const first = await current.submit(inputDraft(author, "Question", []), ctx);
	await ready.promise;
	const steer = await current.submit({ ...inputDraft(author, "Correction", []), whenBusy: "steer" }, ctx);
	const live = () => durable.snapshot(LiveDoc, current.id, ctx);
	const task = (await live())!.run!.taskId;
	const open = { durable, closing: false };
	const abort = durable.abortTask.bind(durable);
	const admissions = t.mock.method(current, "admit");
	return {
		durable,
		current,
		first,
		steer,
		live,
		task,
		admissions,
		calls: () => faux.state.callCount,
		press: (context = ctx, queue = [steer.id], confirmed: string[] = []) =>
			force(open, current, author.person, { item: steer.id, task, queue, confirmed }, context),
		publish: async () => {
			answer.resolve();
			return first.wait(ctx);
		},
		finish: finish.resolve,
		// Stop records its intent before Conversation.abort withdraws typed items.
		stopIntent: () =>
			current.commit(async (tx) => {
				const stops = await tx.doc(StopsDoc, current.id);
				stops.count++;
				stops.run = { kind: "submission", id: first.id };
			}, ctx),
		beforeAbort: (action: () => void | Promise<void>) => {
			const delayed: Harness["abortTask"] = async (id, context) => {
				await action();
				return abort(id, context);
			};
			t.mock.method(durable, "abortTask", delayed);
		},
	};
}

it("resumes the original queue once when the checked task enters afterRun before abortTask", async (t) => {
	const f = await queued(t);
	const page = withCancel(ctx);
	const other = { ...author, person: ids.person("other") };
	const follow = await f.current.submit({ ...inputDraft(other, "Suivi", []), whenBusy: "followUp" }, ctx);
	f.beforeAbort(async () => {
		assert.equal((await f.publish()).status, "done");
		assert.ok((await f.live())?.run?.afterRun);
		page.cancel(); // The initiating page leaves after the worker accepted the interruption.
	});
	assert.equal(await f.press(page.context, [f.steer.id, follow.id]), "ok");
	await f.current.waitForIdle(ctx);
	assert.equal((await f.durable.waitForTask(f.task, ctx)).state.outcome.status, "aborted");
	assert.equal((await f.live())?.runFailure, undefined);
	assert.equal((await f.steer.status(ctx)).status, "done");
	assert.equal((await follow.status(ctx)).status, "done");
	assert.equal(f.admissions.mock.callCount(), 1);
	assert.equal(f.calls(), 2);
	assert.deepEqual((await f.durable.snapshot(ForcedDoc, f.current.id, ctx))?.entries ?? [], []);
});

it("rejects stale v3 confirmations without interrupting the task", async (t) => {
	const f = await queued(t);
	assert.equal(await f.press(ctx, [f.steer.id], ["outdated-tool"]), "changed");
	await f.current.submit({ ...inputDraft(author, "Suivi", []), whenBusy: "followUp" }, ctx);
	assert.equal(await f.press(), "changed");
	assert.equal((await f.live())?.run?.taskId, f.task);
	assert.equal(f.admissions.mock.callCount(), 0);
});

it("leaves a Stop its correction to withdraw when it was counted during force", async (t) => {
	const f = await queued(t);
	f.beforeAbort(f.stopIntent);
	await f.press();
	const { withdrawn } = await f.current.abort(ctx);
	assert.deepEqual(
		withdrawn.map((item) => item.id),
		[f.steer.id],
	);
	assert.equal(f.admissions.mock.callCount(), 0);
});

it("does not take over a Stop already counted for this run", async (t) => {
	const f = await queued(t);
	await f.stopIntent();
	await f.press();
	assert.equal((await f.live())?.run?.taskId, f.task);
	assert.equal((await f.steer.status(ctx)).status, "queued");
});

it("does not retry a model failure that wins the race", async (t) => {
	const f = await queued(t, fauxAssistantMessage("", { stopReason: "error", errorMessage: "Indisponible" }));
	f.beforeAbort(async () => {
		await f.publish();
	});
	await f.press();
	assert.equal((await f.live())?.runFailure?.reason, "model_error");
	assert.equal((await f.steer.status(ctx)).status, "queued");
	assert.equal(f.admissions.mock.callCount(), 0);
});

it("lets an answer already in afterRun deliver its own queue", async (t) => {
	const f = await queued(t);
	await f.publish();
	await f.press();
	assert.ok((await f.live())?.run?.afterRun);
	f.finish();
	await f.current.waitForIdle(ctx);
	assert.equal((await f.steer.status(ctx)).status, "done");
	assert.equal(f.admissions.mock.callCount(), 0);
});

it("does not resume when the correction is withdrawn after validation", async (t) => {
	const f = await queued(t);
	f.beforeAbort(async () => {
		assert.equal(await f.steer.abort(ctx), "aborted");
	});
	await f.press();
	assert.equal((await f.steer.status(ctx)).status, "unanswered");
	assert.equal(f.admissions.mock.callCount(), 0);
});

it("does not interrupt the task when the caller cancelled before validation", async (t) => {
	const f = await queued(t);
	const page = withCancel(ctx);
	const cancelled = new Error("Cancelled");
	page.cancel(cancelled);
	await assert.rejects(f.press(page.context), cancelled);
	assert.equal((await f.live())?.run?.taskId, f.task);
	assert.equal((await f.steer.status(ctx)).status, "queued");
});

it("propagates an abort error without continuing", async (t) => {
	const f = await queued(t);
	const error = new Error("Abort failed");
	f.beforeAbort(() => {
		throw error;
	});
	await assert.rejects(f.press(), error);
	assert.equal((await f.steer.status(ctx)).status, "queued");
	assert.equal(f.admissions.mock.callCount(), 0);
});

it("only admits one continuation for duplicate clicks", async (t) => {
	const f = await queued(t);
	await Promise.all([f.press(), f.press()]);
	await f.current.waitForIdle(ctx);
	assert.equal((await f.first.status(ctx)).status, "unanswered");
	assert.equal((await f.steer.status(ctx)).status, "done");
	assert.equal(f.admissions.mock.callCount(), 1);
	assert.equal(f.calls(), 2);
});

it("still accepts a deliberate idle retry of the same aborted task", async (t) => {
	const f = await queued(t);
	await f.durable.abortTask(f.task, ctx);
	await f.durable.waitForTask(f.task, ctx);
	assert.equal((await f.live())?.runFailure?.reason, "aborted");
	await f.press();
	await f.current.waitForIdle(ctx);
	assert.equal((await f.steer.status(ctx)).status, "done");
	assert.equal(f.admissions.mock.callCount(), 1);
});
