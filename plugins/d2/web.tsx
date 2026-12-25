import { collect, defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useRef, useState } from "react";
import { Renderers, type RenderProps } from "satochiche-visualizations/contract.web";
import styles from "./diagram.module.css";
import { DiagramError, diagram } from "./diagram.ts";
import { messages } from "./messages.ts";

export default defineFacet((_host, self) => {
	self.contribute(Translations, messages.translations);
	collect(self, Renderers, [
		{
			language: "d2",
			label: "D2",
			title: messages("title"),
			filename: messages("filename"),
			scale: 2,
			kind: "image",
			component: Picture,
		},
	]);
});

function Picture({ source, dark, report, media, annotation }: RenderProps) {
	const { t } = useMessages(messages);
	const [url, setUrl] = useState<string>();
	useEffect(() => {
		const controller = new AbortController();
		const { signal } = controller;
		async function render() {
			const url = await diagram(source, dark, signal);
			if (signal.aborted) return;
			const image = new Image();
			image.src = url;
			await image.decode();
			if (!signal.aborted) {
				setUrl(url);
				report({ kind: "ready", subject: { title: t("title"), filename: t("filename") } });
			}
		}
		render().catch((e: unknown) => {
			if (!signal.aborted)
				report({
					kind: "error",
					reason:
						e instanceof DiagramError ? t(e.key) : e instanceof Error ? e.message.slice(0, 200) : t("invalid"),
				});
		});
		return () => controller.abort();
	}, [source, dark, report, t]);
	const ref = useRef<HTMLDialogElement>(null);
	const [actual, setActual] = useState(false);
	if (!url) return null;
	function enlarge() {
		ref.current?.showModal();
	}
	return (
		<>
			<button
				className={styles.picture}
				type="button"
				onClick={enlarge}
				aria-label={t("enlarge")}
				aria-haspopup="dialog"
			>
				<img
					ref={(el) => {
						media.current = el;
					}}
					alt={t("title")}
					draggable={false}
					src={url}
				/>
			</button>
			<dialog className={styles.dialog} ref={ref} aria-label={t("zoom")} onClose={() => setActual(false)}>
				<div data-visual-tools="">
					<button type="button" onClick={() => setActual(!actual)}>
						{t(actual ? "fit" : "actual")}
					</button>
					{annotation(() => ref.current?.close())}
					<button type="button" onClick={() => ref.current?.close()}>
						{t("close")}
					</button>
				</div>
				<div className={styles.zoom} data-actual={actual ? "" : undefined}>
					<img alt={t("title")} draggable={false} src={url} />
				</div>
			</dialog>
		</>
	);
}
