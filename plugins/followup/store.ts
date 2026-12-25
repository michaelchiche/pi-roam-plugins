import type { WorkspaceId } from "@earendil-works/pi-roam/v1";

export const limit = 240;
export type Seed = { session: WorkspaceId; text: string; updated: number };
export type Note = Seed & { project: WorkspaceId; wake: number };
export type Result = "saved" | "conflict" | "storage";
export type Change = (old: Note | undefined, next: Note | undefined) => Result;
export const pulse = "satochiche.followup.changed";
export const prefix = (person: string) => `satochiche.followup:v1:${encodeURIComponent(person)}:`;

export function tomorrow(now: number) {
	const date = new Date(now);
	date.setHours(24, 0, 0, 0);
	return date.getTime();
}
function id(value: unknown) {
	return typeof value === "string" && /^[a-zA-Z0-9_-]{1,128}$/.test(value);
}
function validTime(value: number) {
	return Number.isSafeInteger(value) && value >= 0 && value <= 8640000000000000;
}
export function valid(note: Note) {
	return (
		!!note &&
		id(note.session) &&
		id(note.project) &&
		typeof note.text === "string" &&
		!!note.text.trim() &&
		note.text.length <= limit &&
		validTime(note.updated) &&
		validTime(note.wake)
	);
}
function decode(raw: string | null) {
	if (raw === null) return;
	const note: Note = JSON.parse(raw);
	if (!valid(note)) throw new Error("Invalid action");
	return note;
}
// A key per session: changing one action never rewrites another tab's list.
export function read(storage: Storage, scope: string) {
	const notes: Note[] = [];
	let damaged = false;
	for (let i = 0; i < storage.length; i++) {
		const key = storage.key(i);
		if (!key?.startsWith(scope)) continue;
		try {
			const note = decode(storage.getItem(key));
			if (note && key === scope + note.session) notes.push(note);
			else damaged = true;
		} catch {
			damaged = true;
		}
	}
	return { notes: notes.sort((a, b) => b.updated - a.updated), damaged };
}
export function write(storage: Storage, scope: string, old: Note | undefined, next: Note | undefined): Result {
	const session = old?.session ?? next?.session;
	if (!session || (next && (!valid(next) || next.session !== session))) return "storage";
	const key = scope + session;
	try {
		const current = decode(storage.getItem(key));
		if (JSON.stringify(current) !== JSON.stringify(old)) return "conflict";
		if (next) storage.setItem(key, JSON.stringify(next));
		else storage.removeItem(key);
		return "saved";
	} catch {
		return "storage";
	}
}
// Import is repeatable after an interruption. Only acknowledge values actually present;
// a newer independent action is never overwritten, even on a retry.
export function adopt(storage: Storage, scope: string, project: WorkspaceId, rows: readonly Seed[]) {
	const accepted: Seed[] = [];
	for (const { session, text, updated } of rows) {
		const note = { session, project, text, updated, wake: 0 };
		if (!valid(note)) continue;
		const result = write(storage, scope, undefined, note);
		if (result === "saved") accepted.push({ session, text, updated });
		else if (result === "conflict") {
			const current = decode(storage.getItem(scope + session));
			if (current?.text === text && current.project === project) accepted.push({ session, text, updated });
		}
	}
	return accepted;
}
