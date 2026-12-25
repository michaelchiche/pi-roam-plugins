export interface Step {
	title?: string;
	offset?: { x: number; y: number };
	parallel?: boolean;
	model?: string;
	thinking?: string;
	prompt: string;
	approval: boolean;
	condition: string;
	retries: number;
}
export interface Flow {
	revision?: number;
	mastra?: boolean;
	workflow?: boolean;
	id: string;
	name: string;
	project: string;
	model: string;
	cron: string;
	zone: string;
	enabled: boolean;
	steps: Step[];
}
export type Params = Record<string, string>;
export interface Run {
	branches?: { session: string; output: string; phase: "pending" | "bound" | "sent" | "done" }[];
	control?: { approval?: number; cancelling?: boolean; failures?: number; runningPolls?: number };
	id: string;
	flow: Flow;
	params: Params;
	session: string;
	status: "queued" | "running" | "waiting" | "done" | "failed" | "cancelled";
	source: "manual" | "cron";
	start: number;
	end: number;
	index: number;
	attempt: number;
	output: string;
	error: string;
	log: string[];
}
export interface Data {
	flows: Flow[];
	runs: Run[];
}
export interface Project {
	id: string;
	name: string;
}
export type Command =
	| { kind: "save"; flow: Flow }
	| { kind: "saveRun"; flow: Flow; params: Params }
	| { kind: "approve"; id: string; index: number }
	| { kind: "delete" | "cancel"; id: string }
	| { kind: "run"; id: string; params: Params };
export type Block = Step & { key: number };
export type Draft = Omit<Flow, "steps"> & { steps: Block[] };
