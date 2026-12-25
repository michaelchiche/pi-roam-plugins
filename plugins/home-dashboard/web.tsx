import { bool, defineFacet, PI_WORKSPACE, Translations } from "@earendil-works/pi-roam/v1";
import { HomeApp } from "@earendil-works/pi-roam/v1/home";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	createPortal,
	pageHold,
	plugin,
	useMe,
	useMessages,
	usePageSlot,
	usePageView,
	useWatch,
	useWorkspace,
} from "@earendil-works/pi-roam/v1/web";
import { useLayoutEffect, useRef, useState } from "react";
import { Dashboard } from "./dashboard.tsx";
import styles from "./home.module.css";
import { messages } from "./messages.ts";
import { home } from "./plugin.ts";

export default defineFacet((_host, self) => {
	self.contribute(Translations, messages.translations);
	pageHold(self, HomeExtension);
});

// A reader's choice on this device. Never overwrite the owner's shared Start app setting.
const enabled = plugin(home.name).pageSlot("enabled", { initial: true, stored: { version: 1, schema: bool() } });

function HomeExtension() {
	const page = usePageView();
	return page.kind === "app" && page.app.id === HomeApp ? <ReturningHome /> : null;
}

// In 1.10 HomeParts exposes a single companion tile, not the returning page. Only attach alongside
// the native returning view. A missing anchor, first run, guest view or unmount leaves Home intact.
function useReturningView() {
	const [view, setView] = useState<HTMLElement | null>(null);
	useLayoutEffect(() => {
		const root = document.querySelector("main") ?? document.body;
		const locate = () => setView(root.querySelector<HTMLElement>("[data-home-view] > [data-home-back]"));
		locate();
		const observer = new MutationObserver(locate);
		observer.observe(root, { childList: true, subtree: true });
		return () => observer.disconnect();
	}, []);
	return view;
}

function ReturningHome() {
	const native = useReturningView();
	const me = useMe();
	const root = useWorkspace(PI_WORKSPACE, ["info"]);
	const held = root.kind === "ready" ? root.held : undefined;
	const info = held?.data.info;
	const makes = useWatch(held?.can.present?.makes);
	const [show, setShow] = usePageSlot(enabled);
	const { t } = useMessages(messages);
	const refocus = useRef(false);
	const target = native?.parentElement;
	const present = info?.present && me?.kind === "person";
	useLayoutEffect(() => {
		if (!target || !native || !present) return;
		if (show) native.classList.add(styles.hidden);
		if (refocus.current) {
			refocus.current = false;
			target.querySelector<HTMLElement>(show ? "[data-home-start]" : "[data-home-restore]")?.focus();
		}
		return () => native.classList.remove(styles.hidden);
	}, [native, target, show, present]);
	if (!native || !target || !present) return null;
	const toggle = () => {
		refocus.current = true;
		setShow(!show);
	};
	if (!show) {
		return createPortal(
			<button className={styles.restore} data-home-restore="" onClick={toggle} type="button">
				{t("restore")}
			</button>,
			native,
		);
	}
	return createPortal(
		<Dashboard
			pi={info.workspace}
			name={me.name}
			canCreate={makes?.includes(SessionWorkspace.name) === true}
			onClassic={toggle}
		/>,
		target,
	);
}
