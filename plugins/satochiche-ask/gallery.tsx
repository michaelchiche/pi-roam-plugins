import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { useId, useLayoutEffect, useRef, useState } from "react";
import { useComparison } from "./comparison.tsx";
import styles from "./gallery.module.css";
import { type ImageChoice, ImageDialog, swipeDirection } from "./image-dialog.tsx";
import { messages } from "./messages.ts";

const levels = [100, 150, 200, 300, 400];
const actions = {
	previous: { path: "M15 5l-7 7 7 7", shortcut: "ArrowLeft" },
	next: { path: "M9 5l7 7-7 7", shortcut: "ArrowRight" },
	zoomOut: { path: "M5 12h14", shortcut: "-" },
	zoomIn: { path: "M5 12h14M12 5v14", shortcut: "+ =" },
};

function Action({
	action,
	disabled,
	onClick,
}: {
	action: keyof typeof actions;
	disabled?: boolean;
	onClick: () => void;
}) {
	const { t } = useMessages(messages);
	const label = t(action);
	return (
		<button
			type="button"
			aria-label={label}
			title={label}
			aria-keyshortcuts={actions[action].shortcut}
			disabled={disabled}
			onClick={onClick}
		>
			<svg
				aria-hidden="true"
				viewBox="0 0 24 24"
				width="20"
				height="20"
				fill="none"
				stroke="currentColor"
				strokeWidth="1.7"
				strokeLinecap="round"
				strokeLinejoin="round"
			>
				<path d={actions[action].path} />
			</svg>
		</button>
	);
}

function Thumbnail({ src, number }: { src: string; number: number }) {
	const [broken, setBroken] = useState(false);
	return broken ? <span>{number}</span> : <img src={src} alt="" draggable={false} onError={() => setBroken(true)} />;
}

type Props = {
	images: (ImageChoice & { before?: Pick<ImageChoice, "src" | "alt"> })[];
	index: number;
	navigate: (index: number) => void;
	dismiss: () => void;
};

export function Gallery({ images, index, navigate, dismiss }: Props) {
	const { t } = useMessages(messages);
	const captionId = useId();
	const strip = useRef<HTMLDivElement>(null);
	const stage = useRef<HTMLDivElement>(null);
	const percentage = useRef<HTMLOutputElement>(null);
	const drag = useRef<{ id: number; x: number; y: number } | null>(null);
	const center = useRef({ x: 0.5, y: 0.5 });
	const [level, setLevel] = useState(0);
	const [ratio, setRatio] = useState<number | "broken">();
	const image = images[index];
	const multiple = images.length > 1;
	const zoomed = level > 0;

	const show = (next: number) => {
		if (next === index) return;
		drag.current = null;
		setLevel(0);
		setRatio(undefined);
		comparison.reset();
		navigate(next);
	};
	const step = (delta: number) => show((index + delta + images.length) % images.length);
	const comparison = useComparison(
		image.before
			? [
					{ label: t("before"), ...image.before },
					{ label: t("after"), src: image.src, alt: image.alt },
				]
			: [],
		step,
	);
	useLayoutEffect(() => {
		const row = strip.current;
		if (!row) return;
		const current = row.querySelectorAll("button")[index];
		const reveal = () => current.scrollIntoView?.({ block: "nearest", inline: "nearest" });
		if (row.contains(document.activeElement) || document.activeElement === document.body)
			current.focus({ preventScroll: true });
		reveal();
		if (typeof ResizeObserver === "undefined") return;
		const observer = new ResizeObserver(reveal);
		observer.observe(row);
		return () => observer.disconnect();
	}, [index]);

	// Keep the same point under the centre of the viewport when changing magnification.
	const zoom = (next: number) => {
		const node = stage.current;
		if (!node || ratio === "broken" || next < 0 || next >= levels.length || next === level) return;
		drag.current = null;
		center.current = {
			x: (node.scrollLeft + node.clientWidth / 2) / Math.max(1, node.scrollWidth),
			y: (node.scrollTop + node.clientHeight / 2) / Math.max(1, node.scrollHeight),
		};
		setLevel(next);
	};
	useLayoutEffect(() => {
		const node = stage.current;
		if (!node) return;
		node.scrollLeft = level && ratio ? center.current.x * node.scrollWidth - node.clientWidth / 2 : 0;
		node.scrollTop = level && ratio ? center.current.y * node.scrollHeight - node.clientHeight / 2 : 0;
		// Reaching a zoom limit disables its button, which can move keyboard focus to the page.
		if (document.activeElement === document.body || document.activeElement?.matches(":disabled")) {
			percentage.current?.focus({ preventScroll: true });
		}
	}, [level, ratio]);

	return (
		<ImageDialog
			label={t("gallery")}
			galleryCaptionId={captionId}
			dismiss={dismiss}
			onKeyDown={(event) => {
				if (event.nativeEvent.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
				if (event.target instanceof HTMLInputElement) return;
				const dx = event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0;
				const dy = event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0;
				if (multiple && dx && !event.shiftKey) step(dx);
				else if (comparison.panels) return comparison.onKeyDown(event);
				else if (event.key === "+" || event.key === "=") zoom(level + 1);
				else if (event.key === "-") zoom(level - 1);
				else if (event.key === "0") zoom(0);
				else if (zoomed && stage.current && (dx || dy)) {
					stage.current.scrollLeft += 55 * dx;
					stage.current.scrollTop += 55 * dy;
				} else return;
				event.preventDefault();
				event.stopPropagation();
			}}
			toolbar={
				<div id={captionId} className={styles.caption} aria-live="polite" aria-atomic="true">
					<h2>{image.label}</h2>
					{image.recommendation ? (
						<p>
							<svg
								aria-hidden="true"
								viewBox="0 0 20 20"
								width="16"
								height="16"
								fill="none"
								stroke="currentColor"
								strokeWidth="1.6"
								strokeLinecap="round"
							>
								<path d="M8 16h4m-3 2h2m-3-4c0-3-4-3-4-7a6 6 0 0 1 12 0c0 4-4 4-4 7Z" />
							</svg>
							<span>
								<strong>{t("optionRecommended")}</strong>
								{t("separator")}
								<span>{image.recommendation}</span>
							</span>
						</p>
					) : image.description ? (
						<p>{image.description}</p>
					) : null}
				</div>
			}
		>
			{image.before && comparison.modes}
			{comparison.panels ? (
				<div className={styles.comparison} key={image.label}>
					{comparison.panels}
				</div>
			) : (
				<div
					ref={stage}
					className={styles.stage}
					data-zoomed={zoomed}
					onPointerDown={(event) => {
						// A zoomed touch gesture scrolls the bitmap natively. Never turn a pan into a swipe.
						if (!event.isPrimary || event.button !== 0 || (zoomed ? event.pointerType === "touch" : !multiple))
							return;
						const node = event.currentTarget;
						node.setPointerCapture(event.pointerId);
						drag.current = {
							id: event.pointerId,
							x: event.clientX + node.scrollLeft,
							y: event.clientY + node.scrollTop,
						};
					}}
					onPointerMove={(event) => {
						const held = drag.current;
						if (!zoomed || held?.id !== event.pointerId) return;
						event.currentTarget.scrollLeft = held.x - event.clientX;
						event.currentTarget.scrollTop = held.y - event.clientY;
					}}
					onLostPointerCapture={() => {
						drag.current = null;
					}}
					onPointerUp={(event) => {
						const held = drag.current;
						if (held?.id !== event.pointerId) return;
						drag.current = null;
						if (zoomed) return;
						const delta = swipeDirection(event.clientX - held.x, event.clientY - held.y);
						if (delta) step(delta);
					}}
				>
					{ratio !== "broken" ? (
						<img
							key={image.label}
							src={image.src}
							alt={image.alt}
							draggable={false}
							style={
								ratio
									? { inlineSize: `calc(min(100cqw, ${100 * ratio}cqh) * ${levels[level] / 100})` }
									: { inlineSize: "100%", blockSize: "100%", objectFit: "contain" }
							}
							onLoad={({ currentTarget }) => setRatio(currentTarget.naturalWidth / currentTarget.naturalHeight)}
							onError={() => {
								setRatio("broken");
								setLevel(0);
							}}
						/>
					) : (
						<output>{t("unavailable", image.alt)}</output>
					)}
				</div>
			)}
			<div className={styles.controls} data-pairs={images.some((item) => item.before)}>
				{multiple && (
					<nav aria-label={t("gallery")}>
						<Action action="previous" onClick={() => step(-1)} />
						<div className={styles.strip} ref={strip}>
							{images.map(({ label, src, recommendation }, i) => (
								<button
									key={label}
									type="button"
									title={label}
									aria-label={recommendation ? `${label}, ${t("optionRecommended")}` : label}
									aria-current={i === index || undefined}
									tabIndex={i === index ? 0 : -1}
									onClick={() => show(i)}
								>
									<Thumbnail src={src} number={i + 1} />
								</button>
							))}
						</div>
						<Action action="next" onClick={() => step(1)} />
						<span className={styles.counter} aria-live="polite">
							{index + 1} / {images.length}
						</span>
					</nav>
				)}
				{comparison.panels ? (
					comparison.magnification
				) : (
					<div className={styles.zoom}>
						<Action action="zoomOut" disabled={!zoomed} onClick={() => zoom(level - 1)} />
						<output tabIndex={-1} ref={percentage}>
							{t("percent", levels[level])}
						</output>
						<Action
							action="zoomIn"
							disabled={ratio === "broken" || level === levels.length - 1}
							onClick={() => zoom(level + 1)}
						/>
						<button type="button" aria-keyshortcuts="0" disabled={!zoomed} onClick={() => zoom(0)}>
							{t("fit")}
						</button>
					</div>
				)}
			</div>
		</ImageDialog>
	);
}
