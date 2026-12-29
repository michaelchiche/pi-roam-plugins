import { type Context, defineFacet, forbidden, invalid, type PersonId, until } from "@earendil-works/pi-roam/v1";
import { conversationId } from "@earendil-works/pi-roam/v1/harness";
import { admitBySessionAccess, type Conversation } from "@earendil-works/pi-roam/v1/worker";
import { SessionHarness } from "@earendil-works/pi-roam/v1/worker/harness";
import { type Id, type Mark, own } from "./entries.ts";
import { type Checkpoint, History } from "./history.ts";

// Durable materializes whole records (including tool results and images). Keep only one small
// page at a time, and bound each round trip even for a long stretch without a user message.
const PAGE_SIZE = 24;
const PAGES_PER_CALL = 12;

export const scan = async (
	conversation: Pick<Conversation, "entries">,
	reader: PersonId,
	{ after, through }: { after: number; through: Id },
	ctx: Context,
): Promise<Checkpoint> => {
	if (after >= through) {
		throw invalid("args", "Invalid minimap interval");
	}

	const marks: Mark[] = [];
	let cursor = after;
	for (let i = 0; i < PAGES_PER_CALL; i++) {
		ctx.abortSignal?.throwIfAborted();
		const page = await conversation.entries(
			{ order: "ascending", minEntryId: (cursor + 1) as Id, maxEntryId: through },
			PAGE_SIZE,
			undefined,
			ctx,
		);
		const last = page.items.at(-1)?.id;
		if (last === undefined || last <= cursor) {
			throw invalid("args", "Missing minimap boundary");
		}
		marks.push(...own(page.items, reader));
		cursor = last;
		if (last === through) {
			break;
		}
	}
	return { through: cursor as Id, marks };
};

export default defineFacet((host) => {
	host.serve(
		History,
		({ conversation }, principal, _admitted, self) => {
			const harness = self.registry(SessionHarness);
			return {
				scan: async (range, ctx) => {
					if (principal.kind !== "person") {
						throw forbidden("A minimap belongs to a signed-in reader");
					}
					const open = await until(harness, (value) => value !== undefined, ctx);
					const current = await open?.durable.conversation(conversationId(conversation), ctx);
					if (!current) {
						throw invalid("args", "Unknown conversation");
					}
					return scan(current, principal.person, range, ctx);
				},
			};
		},
		{ admit: admitBySessionAccess(History) },
	);
});
