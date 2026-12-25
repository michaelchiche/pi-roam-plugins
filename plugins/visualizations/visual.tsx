import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { useRef, useState, useSyncExternalStore } from "react";
import { type Media, type Renderer, type Status, VisualAnnotation } from "./contract.web.ts";
import { messages } from "./messages.ts";
import styles from "./visual.module.css";

function isDark() {
	const override = document.documentElement.dataset.colorScheme;
	return override ? override === "dark" : window.matchMedia("(prefers-color-scheme: dark)").matches;
}
function watchColor(change: () => void) {
	const media = window.matchMedia("(prefers-color-scheme: dark)");
	media.addEventListener("change", change);
	const observer = new MutationObserver(change);
	observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-color-scheme"] });
	return () => {
		media.removeEventListener("change", change);
		observer.disconnect();
	};
}

type Props = { host: HTMLElement; source: string; renderer: Renderer };
export function Visual(props: Props) {
	const dark = useSyncExternalStore(watchColor, isDark);
	const [attempt, retry] = useState(0);
	return (
		<Preview key={`${dark}-${attempt}-${props.source}`} {...props} dark={dark} retry={() => retry((n) => n + 1)} />
	);
}
function Preview({ source, renderer, dark, retry, host }: Props & { dark: boolean; retry: () => void }) {
	const { t } = useMessages(messages);
	const [result, report] = useState<Status>({ kind: "pending" });
	const [code, setCode] = useState(false);
	const media = useRef<Media | null>(null);
	const { language, component: Render, label, kind, ...metadata } = renderer;
	const rendered = result.kind === "ready";
	const annotation = (beforeOpen?: () => void) => (
		<VisualAnnotation
			host={host}
			media={media}
			dark={dark}
			subject={{ ...metadata, ...(rendered ? result.subject : undefined), language, source }}
			beforeOpen={beforeOpen}
		/>
	);
	return (
		<div
			className={styles.visual}
			data-satochiche-visual={language}
			data-status={rendered ? kind : result.kind}
			data-preview={rendered && !code ? "" : undefined}
		>
			<div data-visual-tools="">
				<span className={styles.label}>{rendered ? (result.title ?? label) : label}</span>
				{result.kind === "pending" ? <output>{t("pending")}</output> : null}
				{result.kind === "error" ? (
					<button type="button" onClick={retry}>
						{t("retry")}
					</button>
				) : null}
				{rendered && annotation()}
				{rendered ? (
					<button type="button" aria-expanded={code} onClick={() => setCode(!code)}>
						{t(code ? "hideCode" : "showCode")}
					</button>
				) : null}
			</div>
			{result.kind === "error" ? (
				<output className={styles.error}>{t("error", label, result.reason.slice(0, 200))}</output>
			) : null}
			<Render source={source} dark={dark} report={report} media={media} annotation={annotation} />
		</div>
	);
}
