// Executable design, not imported by the installed plugin. Purely local decisions on a
// transaction's latest snapshot. Persist the reservation BEFORE creating a session and
// its binding BEFORE sending. Only the server may bind a session or report its result.
import type { ModelChoice } from "@earendil-works/pi-roam/v1/harness";

export interface Step {
	id: string;
	parents: string[];
	prompt: string;
	model?: ModelChoice;
	approval?: boolean;
}

type Progress =
	| { phase: "pending" | "waiting" | "approved" | "reserved" }
	| { phase: "blocked"; error: string }
	| { phase: "active"; session: string }
	| { phase: "done"; session: string; output: string }
	| { phase: "failed"; session: string; error: string };

interface Node {
	step: Step;
	attempt: number;
	progress: Progress;
}
export interface Run {
	id: string;
	limit: number;
	params: Record<string, string>;
	nodes: Node[];
	cancelled: boolean;
}
export interface Job {
	step: string;
	requestId: string;
	text: string;
	model?: ModelChoice;
}

const validId = /^[a-zA-Z0-9_-]{1,64}$/;
const token = /\{\{\s*([^{}]*?)\s*\}\}/gu;
const reference = /^steps\.([a-zA-Z0-9_-]+)\.output$/;

// The visual order of incoming links, never the finish time, determines the order of {{previous}}.
function render(step: Step, params: Run["params"], parents: Map<string, string>): string {
	let remaining = 64000 - step.prompt.length;
	let previous: string | undefined;
	const text = step.prompt.replace(token, (match, key: string) => {
		const ref = reference.exec(key);
		let value: string;
		if (key === "previous") {
			previous ??=
				step.parents.length === 1
					? parents.get(step.parents[0])!
					: step.parents.map((id) => `${id} : ${parents.get(id)}`).join("\n");
			value = previous;
		} else if (ref && step.parents.includes(ref[1]) && parents.has(ref[1])) value = parents.get(ref[1])!;
		else if (!ref && /^[\p{L}_][\p{L}\p{M}\d_-]{0,63}$/u.test(key) && Object.hasOwn(params, key)) value = params[key];
		else throw Error(`${step.id} : entrée inconnue ou non reliée : ${key}.`);
		remaining += match.length - value.length;
		if (remaining < 0) throw Error(`${step.id} : consigne trop longue.`);
		return value;
	});
	return text;
}

// Normalized internal data only, not a wire schema. Validate all links and inputs before work starts.
export function start(id: string, steps: Step[], params: Run["params"] = {}, limit = 3): Run {
	if (!validId.test(id) || !steps.length || steps.length > 20 || !Number.isInteger(limit) || limit < 1 || limit > 3)
		throw Error("Limites du graphe invalides.");
	if (Object.keys(params).length > 32 || Object.values(params).some((v) => !v.trim() || v.length > 4000))
		throw Error("Paramètres invalides.");
	const graph = new Map(steps.map((s) => [s.id, s]));
	if (graph.size !== steps.length) throw Error("Étape en double.");
	const visiting = new Set<string>();
	const done = new Set<string>();
	function visit(step: Step) {
		if (done.has(step.id)) return;
		if (visiting.has(step.id)) throw Error(`Cycle à ${step.id}.`);
		visiting.add(step.id);
		if (
			!validId.test(step.id) ||
			new Set(step.parents).size !== step.parents.length ||
			!step.prompt.trim() ||
			step.prompt.length > 16000
		)
			throw Error("Étape invalide.");
		// Never silently execute an unsupported policy as an unrestricted step.
		if (Object.keys(step).some((k) => !["id", "parents", "prompt", "model", "approval"].includes(k)))
			throw Error(`${step.id} : configuration non prise en charge.`);
		for (const parent of step.parents) {
			const input = graph.get(parent);
			if (!input) throw Error(`Parent absent : ${parent}.`);
			visit(input);
		}
		render(step, params, new Map(step.parents.map((p) => [p, ""])));
		visiting.delete(step.id);
		done.add(step.id);
	}
	for (const s of steps) visit(s);
	return {
		id,
		limit,
		params: { ...params },
		cancelled: false,
		nodes: structuredClone(steps).map((step) => ({ step, attempt: 1, progress: { phase: "pending" } })),
	};
}
export const key = (run: Run, node: Node) => `${run.id}:${node.step.id}:${node.attempt}`;
function current(run: Run, requestId: string) {
	return run.cancelled ? undefined : run.nodes.find((n) => key(run, n) === requestId);
}

// A single admission pass per transaction, not one scheduler per branch. No I/O here.
export function reserve(run: Run): Job[] {
	if (run.cancelled) return [];
	const outputs = new Map<string, string>();
	let slots = run.limit;
	for (const { step, progress } of run.nodes) {
		if (progress.phase === "done") outputs.set(step.id, progress.output);
		if (progress.phase === "active" || progress.phase === "reserved") slots--;
	}
	const jobs: Job[] = [];
	for (const node of run.nodes) {
		const { progress, step } = node;
		if (progress.phase !== "pending" && progress.phase !== "approved") continue;
		if (!step.parents.every((id) => outputs.has(id))) continue;
		let text: string;
		try {
			text = render(step, run.params, outputs);
			if (!text.trim()) throw Error(`${step.id} : consigne vide.`);
		} catch (error) {
			node.progress = { phase: "blocked", error: error instanceof Error ? error.message : "Entrée invalide." };
			continue;
		}
		if (step.approval && progress.phase !== "approved") {
			node.progress = { phase: "waiting" };
			continue;
		}
		if (!slots) continue;
		jobs.push({ step: step.id, requestId: key(run, node), text, model: structuredClone(step.model) });
		node.progress = { phase: "reserved" };
		slots--;
	}
	return jobs;
}
export function approve(run: Run, requestId: string): boolean {
	const node = current(run, requestId);
	if (node?.progress.phase !== "waiting") return false;
	node.progress = { phase: "approved" };
	return true;
}
export function bind(run: Run, requestId: string, session: string): boolean {
	const node = current(run, requestId);
	if (
		!session ||
		node?.progress.phase !== "reserved" ||
		run.nodes.some((n) => "session" in n.progress && n.progress.session === session)
	)
		return false;
	node.progress = { phase: "active", session };
	return true;
}

// Merge ONE outcome, not a copy of the whole graph read before an asynchronous operation.
export function finish(
	run: Run,
	requestId: string,
	session: string,
	result: { output: string } | { error: string },
): boolean {
	const node = current(run, requestId);
	if (node?.progress.phase !== "active" || node.progress.session !== session) return false;
	if ("error" in result) node.progress = { phase: "failed", session, error: result.error.slice(0, 500) };
	else if (!result.output.trim() || result.output.length > 64000)
		node.progress = { phase: "failed", session, error: "Réponse vide ou trop longue." };
	else node.progress = { phase: "done", session, output: result.output };
	return true;
}

// Cancellation prevents new dispatches and invalidates outstanding callbacks. The adapter
// must request stops separately: local cancellation does not roll back external effects.
export function cancel(run: Run): string[] {
	if (run.cancelled || run.nodes.every((n) => n.progress.phase === "done")) return [];
	run.cancelled = true;
	return run.nodes.flatMap(({ progress }) => (progress.phase === "active" ? [progress.session] : []));
}

// Only a deliberate user action after a known failure. A new attempt needs a new approval.
export function retry(run: Run, requestId: string): boolean {
	const node = current(run, requestId);
	if (node?.progress.phase !== "failed" || node.attempt >= 4) return false;
	node.attempt++;
	node.progress = { phase: "pending" };
	return true;
}
