import { Button } from "@earendil-works/elanor-react";
import { useEffect, useState } from "react";
import { diagram } from "./diagram.ts";
import { useText } from "./language.ts";
import s from "./plan.module.css";

import { useDark } from "./use-dark.ts";

// Read coordinates from D2's SVG, never insert the markup. Each rectangle has a real keyboard-accessible button.
function decode(svg: string, count: number) {
	const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
	const box = doc.querySelector("svg svg")?.getAttribute("viewBox")?.split(/\s+/).map(Number);
	if (!box || box.length !== 4 || !box.every(Number.isFinite) || box[2] <= 0 || box[3] <= 0)
		throw Error("Invalid D2 dimensions");
	const [x, y, width, height] = box;
	const steps = Array.from({ length: count }, (_, index) => {
		const node = doc.querySelector(`g[class="${btoa(`s${index}`)}"] .shape rect`);
		if (!node) throw Error("Missing D2 block");
		const number = (prop: string) => Number(node.getAttribute(prop));
		return {
			index,
			left: `${((number("x") - x) * 100) / width}%`,
			top: `${((number("y") - y) * 100) / height}%`,
			width: `${(number("width") * 100) / width}%`,
			height: `${(number("height") * 100) / height}%`,
		};
	});
	return { url: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`, width, height, steps };
}
type Props = { source: string; titles: string[]; select: (index: number) => void };
function Drawing({ source, titles, select }: Props) {
	const t = useText();
	const dark = useDark();
	const [attempt, setAttempt] = useState(0);
	const [image, setImage] = useState<ReturnType<typeof decode> | null | "error">(null);
	const count = titles.length;
	useEffect(() => {
		const controller = new AbortController();
		const { signal } = controller;
		setImage(null);
		const timer = setTimeout(
			() => {
				diagram(source, dark, signal)
					.then((svg) => {
						if (!signal.aborted) setImage(decode(svg, count));
					})
					.catch(() => {
						if (!signal.aborted) setImage("error");
					});
			},
			attempt ? 0 : 240,
		);
		return () => {
			clearTimeout(timer);
			controller.abort();
		};
	}, [source, dark, count, attempt]);
	if (!image) return <output>{t("Preparing graph…", "Préparation du graphe…")}</output>;
	if (image === "error")
		return (
			<div role="alert">
				{t(
					"Graph unavailable. You can still edit steps in the list.",
					"Graphe indisponible. Les étapes restent modifiables dans la liste.",
				)}{" "}
				<Button hierarchy="secondary" density="compact" onClick={() => setAttempt((n) => n + 1)}>
					{t("Retry", "Réessayer")}
				</Button>
			</div>
		);
	return (
		<section className={s.scroll} aria-label={t("Interactive graph", "Graphe interactif")}>
			<div
				className={s.stage}
				style={{
					width: image.width,
					aspectRatio: `${image.width} / ${image.height}`,
					minWidth: Math.floor(image.width * 0.74),
				}}
			>
				<img alt="" src={image.url} width={image.width} height={image.height} onError={() => setImage("error")} />
				{image.steps.map(({ index, ...position }) => (
					<button
						type="button"
						key={index}
						aria-label={t(
							`Open step ${index + 1}: ${titles[index]}`,
							`Ouvrir l’étape ${index + 1} : ${titles[index]}`,
						)}
						title={titles[index]}
						style={position}
						onClick={() => select(index)}
					/>
				))}
			</div>
		</section>
	);
}
export function Plan(props: Props) {
	const t = useText();
	const [show, setShow] = useState(false);
	return (
		<div className={s.plan}>
			<Button density="compact" hierarchy="tertiary" aria-expanded={show} onClick={() => setShow(!show)}>
				{show ? t("Hide graph", "Masquer le graphe") : t("Show graph", "Voir le graphe")}
			</Button>
			{show && (
				<>
					<span>{t("Choose a step to edit it.", "Choisissez une étape pour la modifier.")}</span>
					<Drawing {...props} />
				</>
			)}
		</div>
	);
}
