import { IconButton } from "@earendil-works/elanor-react";
import { Question, type RequestView } from "@earendil-works/pi-roam/v1";
import {
	type Command,
	CommandScope,
	DockToRightIcon,
	InboxIcon,
	KeyboardIcon,
	Popover,
	SearchIcon,
	useCommand,
	useCommandKeys,
	useMessages,
	useNarrowViewport,
	usePopup,
} from "@earendil-works/pi-roam/v1/web";
import { MeModalRoute, meRoute } from "@earendil-works/pi-roam/v1/web/chrome";
import { commandsAt, isTextField, useModalRouteHref } from "@earendil-works/pi-roam/v1/web/kit";
import type { ReactNode, RefObject } from "react";
import s from "./inbox.module.css";
import { messages } from "./messages.ts";
import type { Selection } from "./model.ts";
import { inboxPlugin } from "./plugin.ts";

// All bindings go through Pi's dispatcher (including remapping, repeats, IME and focus scopes).
export const keys = {
	sidebar: {
		id: inboxPlugin.id("toggle-sidebar"),
		title: messages.message("toggleSidebar"),
		searchTerms: [messages.message("sidebarTerm")],
		icon: DockToRightIcon,
		keys: ["mod+alt+b"],
	},
	open: { id: inboxPlugin.id("open"), title: messages.message("open"), icon: InboxIcon, keys: ["mod+alt+i"] },
	next: { id: inboxPlugin.id("next"), title: messages.message("next"), keys: ["j"] },
	previous: { id: inboxPlugin.id("previous"), title: messages.message("prev"), keys: ["k"] },
	enter: { id: inboxPlugin.id("open-message"), title: messages.message("openMessage"), keys: ["enter"] },
	back: { id: inboxPlugin.id("back"), title: messages.message("back"), keys: ["escape"] },
	// Pi identifies punctuation by physical location. Shift+Period produces / on French AZERTY.
	search: {
		id: inboxPlugin.id("search"),
		title: messages.message("search"),
		icon: SearchIcon,
		keys: ["/", "shift+[Period]"],
	},
	one: { id: inboxPlugin.id("option-one"), title: messages.message("option", 1), keys: ["1", "shift+1"] },
	two: { id: inboxPlugin.id("option-two"), title: messages.message("option", 2), keys: ["2", "shift+2"] },
	three: { id: inboxPlugin.id("option-three"), title: messages.message("option", 3), keys: ["3", "shift+3"] },
} satisfies Record<string, Command>;

// Pi already leaves plain typing alone. Protect fields even for custom chords, and native
// modal dialogs such as satochiche.ask's picture comparison (not part of Pi's popup stack).
function useShortcut(command: Command, run: (() => void) | undefined) {
	useCommand(
		command,
		run &&
			(() => {
				const focused = document.activeElement;
				if (focused?.closest('dialog[open], [aria-modal="true"]')) return;
				// Coding auto-focuses its empty composer on arrival. Let the two rail chords
				// work there without a preliminary click, never with a draft or in a form.
				const rail = command === keys.sidebar || command === keys.open;
				if (isTextField(focused) && !(rail && focused?.matches("[data-message][data-empty]"))) return;
				return run();
			}),
	);
}

export function useRailKeys(open: (() => void) | undefined) {
	const narrow = useNarrowViewport();
	useShortcut(keys.open, open);
	// The frame offers exactly one of these two handlers. Let it own and persist the state.
	useShortcut(
		keys.sidebar,
		narrow
			? undefined
			: () => {
					const action = commandsAt(document.activeElement).find(
						({ command }) => command === "pi.coding.hide-sidebar" || command === "pi.coding.show-sidebar",
					);
					return action?.handler.run(undefined);
				},
	);
}

// Never override Return on the form, a link, a tab or a toolbar button.
export function MessageList({ children }: { children: ReactNode }) {
	return (
		<CommandScope>
			<ListActions />
			<ul>{children}</ul>
		</CommandScope>
	);
}
function ListActions() {
	useShortcut(keys.enter, () => {
		const row = document.activeElement;
		if (row instanceof HTMLButtonElement && row.hasAttribute("data-inbox-row")) row.click();
	});
	return null;
}

// In the list J/K move the focus only. In an open message they browse the current
// group, like the two arrows. Moving from decisions to reading requires a deliberate open.
export function useInboxKeys({
	list,
	current,
	ready,
	select,
	back,
	search,
}: {
	list: RefObject<HTMLDivElement | null>;
	current: Selection | undefined;
	ready: boolean;
	select: (selection: Selection) => void;
	back: (() => void) | undefined;
	search: () => void;
}) {
	const move = (step: 1 | -1) => {
		const buttons = Array.from(list.current?.querySelectorAll<HTMLButtonElement>("[data-inbox-row]") ?? []);
		const focused = document.activeElement;
		const at = focused instanceof HTMLButtonElement ? buttons.indexOf(focused) : -1;
		if (at < 0 && current) {
			const id = current.order[current.order.indexOf(current.id) + step];
			if (id) select({ ...current, id });
			return;
		}
		const index = at < 0 ? (step === 1 ? 0 : buttons.length - 1) : at + step;
		buttons[index]?.focus();
	};
	useShortcut(keys.next, ready ? () => move(1) : undefined);
	useShortcut(keys.previous, ready ? () => move(-1) : undefined);
	useShortcut(keys.back, back);
	useShortcut(keys.search, search);
}

// Do not guess general form actions (access grants, approvals, decline, etc.). For a
// single one-click choice, move focus only: Return on the original button is the commit.
export function useChoiceKeys(detail: RefObject<HTMLElement | null>, view: RequestView | undefined) {
	const input = view?.input;
	const fields = input && typeof input === "object" && !Array.isArray(input) ? input : undefined;
	const ask = view?.type === "satochiche.ask.choice";
	// Pi's native question de-duplicates the labels before displaying radio buttons.
	const count =
		ask && Array.isArray(fields?.options)
			? fields.options.length
			: view?.type === Question.name && Array.isArray(fields?.choices)
				? new Set(fields.choices).size
				: 0;
	function choose(index: number) {
		if (
			!view ||
			!detail.current ||
			detail.current.dataset.inboxDetail !== view.request ||
			document.activeElement?.closest("[data-inbox-row]")
		)
			return;
		const selector = !ask
			? "[data-coding-answer][role=radio]"
			: fields?.multi
				? "fieldset input[type=checkbox]"
				: "fieldset button[type=button]:has(> span > strong)";
		const controls = detail.current.querySelectorAll<HTMLElement>(selector);
		const control = controls[index];
		if (
			!control ||
			controls.length !== count ||
			control.closest(":disabled, [aria-disabled=true], [inert]") ||
			!control.getClientRects().length
		)
			return;
		control.focus();
		if (control.matches("input[type=checkbox], [role=radio]")) control.click();
	}
	useShortcut(keys.one, count > 0 ? () => choose(0) : undefined);
	useShortcut(keys.two, count > 1 ? () => choose(1) : undefined);
	useShortcut(keys.three, count > 2 ? () => choose(2) : undefined);
}

function Binding({ action, children }: { action: Command; children: ReactNode }) {
	const label = useCommandKeys(action);
	return (
		label && (
			<div>
				<dt>{children}</dt>
				<dd>
					<kbd>{label}</kbd>
				</dd>
			</div>
		)
	);
}

export function Shortcuts() {
	const { t } = useMessages(messages);
	const narrow = useNarrowViewport();
	const popup = usePopup();
	const href = useModalRouteHref();
	const numbers = [useCommandKeys(keys.one), useCommandKeys(keys.two), useCommandKeys(keys.three)];
	return (
		<Popover.Root popup={popup}>
			<Popover.Trigger
				render={
					<IconButton hierarchy="tertiary" aria-label={t("keys")} title={t("keys")}>
						<KeyboardIcon />
					</IconButton>
				}
			/>
			<Popover.Portal>
				<Popover.Positioner align="end" side="bottom" sideOffset={4}>
					<Popover.Popup lang={t("lang")} className={s.keys} data-inbox-keys="">
						<Popover.Title>{t("keys")}</Popover.Title>
						<dl>
							{!narrow && <Binding action={keys.sidebar}>{t("sidebar")}</Binding>}
							<Binding action={keys.open}>{t("inboxKey")}</Binding>
							<Binding action={keys.next}>{t("next")}</Binding>
							<Binding action={keys.previous}>{t("prev")}</Binding>
							<Binding action={keys.enter}>{t("openMessage")}</Binding>
							<Binding action={keys.back}>{t("back")}</Binding>
							<Binding action={keys.search}>{t("searchKey")}</Binding>
							{numbers.every(Boolean) ? (
								<div>
									<dt>{t("chooseOption")}</dt>
									<dd>
										<kbd>{numbers.join(" · ")}</kbd>
									</dd>
								</div>
							) : (
								[keys.one, keys.two, keys.three].map((action, i) => (
									<Binding key={action.id} action={action}>
										{t("option", i + 1)}
									</Binding>
								))
							)}
						</dl>
						{numbers.some(Boolean) && <Popover.Description>{t("keysHelp")}</Popover.Description>}
						<a
							href={href(MeModalRoute, meRoute.format({ kind: "section", name: "keys" }))}
							onClick={() => popup.onOpenChange(false)}
						>
							{t("customize")}
						</a>
					</Popover.Popup>
				</Popover.Positioner>
			</Popover.Portal>
		</Popover.Root>
	);
}
