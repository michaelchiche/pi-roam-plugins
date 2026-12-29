import { arr, int, obj, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { commands } from "./plugin.ts";
export type Reminder = { session: WorkspaceId; at: number };
export const max = 100;
export const Reminders = commands.preference<Reminder[]>("reminders", {
	version: 1,
	schema: arr(obj({ session: WorkspaceId, at: int({ min: 1, max: 8640000000000000 }) }), { max }),
	default: [],
});
// Never turn a sentence, a quote or a file into a command.
export function command(value: readonly unknown[]) {
	const text = value[0];
	return value.length === 1 && typeof text === "string" && /^\/later(?:[ \t][^\r\n]*)?$/.test(text) ? text : undefined;
}
export function delay(text: string) {
	const arg = text.slice(6).trim().toLowerCase();
	if (arg === "cancel" || arg === "annuler") return 0;
	const match = /^([1-9]\d{0,4})\s*(m|min|h|j|d)$/.exec(arg);
	if (!match) return;
	const minutes = Number(match[1]) * (match[2] === "h" ? 60 : match[2].startsWith("m") ? 1 : 1440);
	return minutes <= 30 * 1440 ? minutes * 60000 : undefined;
}
export function update(list: Reminder[], session: WorkspaceId, at: number) {
	const next = list.filter((r) => r.session !== session);
	if (!at) return next;
	if (next.length >= max) return;
	next.push({ session, at });
	return next.sort((a, b) => a.at - b.at);
}
