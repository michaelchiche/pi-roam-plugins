import { constants } from "node:fs";
import { open } from "node:fs/promises";
import { groupIndices } from "./engine.ts";
import { connection } from "./mastra-connection.ts";
import type { Flow, Run } from "./model.ts";
export class MastraError extends Error {}
export type MastraEvent = { op: "start" | "inspect" | "cancel" } | { op: "answer" | "approve"; index: number };
export interface MastraView {
	status: "suspended" | "success" | "failed" | "cancelled" | "running" | "missing";
	agents: number[];
	approval?: number;
}
export function stages(flow: Flow) {
	const result: { size: number; approval: boolean }[] = [];
	for (const step of flow.steps) {
		const last = result.at(-1);
		if (step.parallel && last) last.size++;
		else result.push({ size: 1, approval: step.approval });
	}
	return result;
}

// Validate the local run's allowed boundaries before accepting any returned stage.
export function view(flow: Flow, raw: unknown): MastraView {
	const invalid = () => new MastraError("État Mastra incohérent. Aucune nouvelle session lancée.");
	if (!raw || typeof raw !== "object") throw invalid();
	const { status, agents, approval } = raw as MastraView;
	const valid = (i: number) => Number.isInteger(i) && i >= 0 && i < flow.steps.length;
	if (
		!["suspended", "success", "failed", "cancelled", "running", "missing"].includes(status) ||
		!Array.isArray(agents) ||
		agents.length > 3 ||
		!agents.every(valid)
	)
		throw invalid();
	if (status !== "suspended") {
		if (approval !== undefined || agents.length) throw invalid();
		return { status, agents };
	}
	if (approval !== undefined) {
		if (!valid(approval) || !flow.steps[approval].approval || flow.steps[approval].parallel || agents.length)
			throw invalid();
		return { status, agents, approval };
	}
	if (
		!agents.length ||
		new Set(agents).size !== agents.length ||
		!agents.every((i) => groupIndices(flow, agents[0]).includes(i))
	)
		throw invalid();
	return { status, agents };
}
async function readKey(credential: string) {
	const f = await open(credential, constants.O_RDONLY | constants.O_NOFOLLOW);
	try {
		const stat = await f.stat();
		if (!stat.isFile() || stat.size > 4096 || stat.mode & 0o077 || stat.uid !== process.getuid?.())
			throw Error("Permissions");
		const value = (await f.readFile("utf8")).trim();
		if (!/^[A-Za-z0-9_-]{48}$/.test(value)) throw Error("Format");
		return value;
	} finally {
		await f.close();
	}
}
export function transition(run: Run, event: MastraEvent) {
	return {
		id: run.id,
		stages: stages(run.flow),
		op: event.op,
		...("index" in event ? { index: event.index } : {}),
	};
}
export async function drive(run: Run, event: MastraEvent, signal?: AbortSignal): Promise<MastraView> {
	const config = connection();
	if (!config) throw new MastraError("Configurez l’URL HTTPS et le fichier de clé Mastra sur le serveur Pi.");
	const { endpoint, credential } = config;
	const token = await readKey(credential).catch(() => {
		throw new MastraError("Identifiant Mastra Automations indisponible sur le serveur Pi.");
	});
	const timeout = AbortSignal.timeout(15000);
	const res = await fetch(endpoint, {
		method: "POST",
		redirect: "error",
		signal: signal ? AbortSignal.any([timeout, signal]) : timeout,
		headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
		body: JSON.stringify(transition(run, event)),
	}).catch(() => {
		throw new MastraError("Mastra indisponible. Vérifiez la connexion au serveur.");
	});
	if (!res.ok) {
		await res.body?.cancel();
		throw new MastraError(`Mastra a refusé la transition (HTTP ${res.status}).`);
	}
	return view(run.flow, await res.json().catch(() => null));
}
