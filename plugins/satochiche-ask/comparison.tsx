import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { type KeyboardEventHandler, useRef, useState } from "react";
import styles from "./comparison.module.css";
import { type ImageChoice, ImageDialog, swipeDirection } from "./image-dialog.tsx";
import { messages } from "./messages.ts";

const center = { x: 50, y: 50 };
const percent = (value: number) => Math.min(100, Math.max(0, value));

function Picture({ image, zoom, origin }: { image: ImageChoice; zoom: number; origin: typeof center }) {
	const { t } = useMessages(messages);
	const [broken, setBroken] = useState(false);
	const [ratio, setRatio] = useState(1);
	// Use the fitted bitmap, not its letterbox, to constrain travel at high magnification.
	const offset = (value: number, viewport: string) => `calc(max(0px, ${zoom}% - ${viewport}) * ${0.5 - value / 100})`;
	return broken ? (
		<span className={styles.error}>{t("unavailable", image.alt)}</span>
	) : (
		<img
			alt={image.alt}
			src={image.src}
			draggable={false}
			onError={() => setBroken(true)}
			onLoad={({ currentTarget }) => setRatio(currentTarget.naturalWidth / currentTarget.naturalHeight)}
			style={{
				inlineSize: `min(100cqw, ${100 * ratio}cqh)`,
				transform: `translate(${offset(origin.x, "100cqw")}, ${offset(origin.y, "100cqh")}) scale(${zoom / 100})`,
			}}
		/>
	);
}

// Outside the answer form: Enter, Escape and pointer gestures never submit a choice.
export function Comparison({ images, dismiss }: { images: ImageChoice[]; dismiss: () => void }) {
	const { t } = useMessages(messages);
	const { modes, panels, magnification, onKeyDown } = useComparison(images);
	return (
		<ImageDialog label={t("compare")} dismiss={dismiss} onKeyDown={onKeyDown} toolbar={modes}>
			{panels}
			{magnification}
		</ImageDialog>
	);
}

// Gallery pairs share the same dialog, focus and navigation as standalone slides.
export function useComparison(images: ImageChoice[], step?: (delta: number) => void) {
	const { t } = useMessages(messages);
	const [pair, setPair] = useState([0, 1]);
	const [mode, setMode] = useState<"sideBySide" | "overlay" | "afterOnly">("sideBySide");
	const overlay = mode === "overlay";
	const [split, setSplit] = useState(50);
	const [zoom, setZoom] = useState(100);
	const [origin, setOrigin] = useState(center);
	const divider = useRef<HTMLSpanElement>(null);
	const drag = useRef<{
		id: number;
		splitting: boolean;
		x: number;
		y: number;
		width: number;
		height: number;
		start: typeof center;
	} | null>(null);
	const reset = () => {
		drag.current = null;
		setZoom(100);
		setOrigin(center);
		setSplit(50);
	};
	const move = (dx: number, dy: number) => setOrigin(({ x, y }) => ({ x: percent(x + dx), y: percent(y + dy) }));
	const onKeyDown: KeyboardEventHandler<HTMLDialogElement> = (event) => {
		if (zoom === 100 || event.target instanceof HTMLSelectElement || event.target instanceof HTMLInputElement) return;
		switch (event.key) {
			case "ArrowLeft":
				move(-5, 0);
				break;
			case "ArrowRight":
				move(5, 0);
				break;
			case "ArrowUp":
				move(0, -5);
				break;
			case "ArrowDown":
				move(0, 5);
				break;
			default:
				return;
		}
		event.preventDefault();
		event.stopPropagation();
	};
	const modes = (
		<div className={styles.modes}>
			{(["sideBySide", "overlay", "afterOnly"] as const).map((value) =>
				value === "afterOnly" && !step ? null : (
					<button key={value} type="button" aria-pressed={mode === value} onClick={() => setMode(value)}>
						{t(value)}
					</button>
				),
			)}
		</div>
	);
	const panels = images.length >= 2 && mode !== "afterOnly" && (
		<>
			<div className={styles.labels}>
				{pair.map((index, side) => (
					<div key={side === 0 ? "left" : "right"}>
						<b>{side === 0 ? "A" : "B"}</b>
						{images.length === 2 ? (
							<span>{images[index].label}</span>
						) : (
							<select
								aria-label={side === 0 ? "Image A" : "Image B"}
								value={index}
								onChange={(event) => {
									const next = Number(event.currentTarget.value);
									setPair(pair.map((current, i) => (i === side ? next : current === next ? index : current)));
								}}
							>
								{images.map(({ label }, i) => (
									<option key={label} value={i}>
										{label}
									</option>
								))}
							</select>
						)}
					</div>
				))}
			</div>
			<div
				className={styles.stage}
				data-overlay={overlay}
				data-zoomed={zoom > 100}
				onPointerDown={(event) => {
					if (!event.isPrimary || event.button !== 0) return;
					const splitting = event.target === divider.current;
					if (zoom === 100 && !splitting && !step) return;
					const pane = event.target as HTMLElement;
					const bitmap = pane.querySelector("img")?.getBoundingClientRect();
					if (!splitting && zoom > 100 && (!bitmap || pane === event.currentTarget)) return;
					event.currentTarget.setPointerCapture(event.pointerId);
					drag.current = {
						id: event.pointerId,
						splitting,
						x: event.clientX,
						y: event.clientY,
						start: origin,
						width: (bitmap?.width ?? 0) - pane.clientWidth,
						height: (bitmap?.height ?? 0) - pane.clientHeight,
					};
				}}
				onLostPointerCapture={() => {
					drag.current = null;
				}}
				onPointerUp={(event) => {
					const held = drag.current;
					if (held?.id !== event.pointerId) return;
					drag.current = null;
					if (zoom !== 100 || held.splitting) return;
					const delta = swipeDirection(event.clientX - held.x, event.clientY - held.y);
					if (delta) step?.(delta);
				}}
				onPointerMove={(event) => {
					const held = drag.current;
					if (!held || held.id !== event.pointerId) return;
					if (held.splitting) {
						const bounds = event.currentTarget.getBoundingClientRect();
						setSplit(Math.round(percent((100 * (event.clientX - bounds.left)) / bounds.width)));
						return;
					}
					if (zoom === 100) return;
					// Store fractions of the scrollable extent so the other pane follows at its own resolution.
					setOrigin({
						x:
							held.width > 0
								? percent(held.start.x - ((event.clientX - held.x) * 100) / held.width)
								: held.start.x,
						y:
							held.height > 0
								? percent(held.start.y - ((event.clientY - held.y) * 100) / held.height)
								: held.start.y,
					});
				}}
			>
				{pair.map((index, side) => (
					<div
						className={styles.pane}
						key={images[index].label}
						style={
							overlay
								? { clipPath: side === 0 ? `inset(0 ${100 - split}% 0 0)` : `inset(0 0 0 ${split}%)` }
								: undefined
						}
					>
						<Picture image={images[index]} zoom={zoom} origin={origin} />
					</div>
				))}
				{overlay && (
					<span ref={divider} aria-hidden="true" className={styles.divider} style={{ left: `${split}%` }} />
				)}
			</div>
			{overlay && (
				<label className={`${styles.slider} ${styles.split}`}>
					A
					<input
						type="range"
						aria-label={t("divider")}
						min={0}
						max={100}
						value={split}
						onChange={(event) => setSplit(event.currentTarget.valueAsNumber)}
					/>
					B
				</label>
			)}
		</>
	);
	const magnification = (
		<>
			<div className={styles.bar}>
				<label className={styles.slider}>
					Zoom
					<input
						type="range"
						min={100}
						max={600}
						step={25}
						value={zoom}
						aria-label={t("syncZoom")}
						aria-valuetext={t("percent", zoom)}
						onChange={(event) => {
							const value = event.currentTarget.valueAsNumber;
							setZoom(value);
							if (value === 100) setOrigin(center);
						}}
					/>
					<span>{t("percent", zoom)}</span>
				</label>
				<button type="button" onClick={reset}>
					{t("reset")}
				</button>
			</div>
			{!step && <p className={styles.hint}>{zoom > 100 ? t("dragHint") : t("zoomHint")}</p>}
		</>
	);
	return { modes, panels, magnification, reset, onKeyDown };
}
