import { collect, defineFacet } from "@earendil-works/pi-roam/v1";
import { Renderers, type RenderProps } from "hermes-visualizations/contract.web";
import { useEffect, useRef, useState } from "react";
import styles from "./diagram.module.css";
import { diagram } from "./diagram.ts";

export default defineFacet((_host, self) => {
	collect(self, Renderers, [
		{
			language: "d2",
			label: "D2",
			title: "Diagramme D2",
			filename: "diagramme.d2",
			scale: 2,
			kind: "image",
			component: Picture,
		},
	]);
});

function Picture({ source, dark, report, media, annotation }: RenderProps) {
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
				report({ kind: "ready" });
			}
		}
		render().catch((e: unknown) => {
			if (!signal.aborted)
				report({ kind: "error", reason: e instanceof Error ? e.message.slice(0, 200) : "Source non valide." });
		});
		return () => controller.abort();
	}, [source, dark, report]);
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
				aria-label="Agrandir le diagramme D2"
				aria-haspopup="dialog"
			>
				<img
					ref={(el) => {
						media.current = el;
					}}
					alt="Diagramme D2"
					draggable={false}
					src={url}
				/>
			</button>
			<dialog className={styles.dialog} ref={ref} aria-label="Diagramme D2 agrandi" onClose={() => setActual(false)}>
				<div data-visual-tools="">
					<button type="button" onClick={() => setActual(!actual)}>
						{actual ? "Ajuster" : "Taille réelle"}
					</button>
					{annotation(() => ref.current?.close())}
					<button type="button" onClick={() => ref.current?.close()}>
						Fermer
					</button>
				</div>
				<div className={styles.zoom} data-actual={actual ? "" : undefined}>
					<img alt="Diagramme D2" draggable={false} src={url} />
				</div>
			</dialog>
		</>
	);
}
