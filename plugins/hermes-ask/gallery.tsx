import { useRef, useState } from "react";
import styles from "./gallery.module.css";
import { type ImageChoice, ImageDialog } from "./image-dialog.tsx";

function Slide({ image }: { image: ImageChoice }) {
	const [broken, setBroken] = useState(false);
	return broken ? (
		<output>Aperçu indisponible : {image.alt}</output>
	) : (
		<img src={image.src} alt={image.alt} draggable={false} onError={() => setBroken(true)} />
	);
}

function Arrow({ previous, onClick }: { previous?: boolean; onClick: () => void }) {
	const label = previous ? "Image précédente" : "Image suivante";
	return (
		<button type="button" className={styles.arrow} aria-label={label} title={label} onClick={onClick}>
			<svg
				aria-hidden="true"
				viewBox="0 0 24 24"
				width="20"
				height="20"
				fill="none"
				stroke="currentColor"
				strokeWidth="2"
				strokeLinecap="round"
				strokeLinejoin="round"
			>
				<path d={previous ? "M15 5l-7 7 7 7" : "M9 5l7 7-7 7"} />
			</svg>
		</button>
	);
}

type Props = {
	images: ImageChoice[];
	index: number;
	navigate: (index: number) => void;
	dismiss: () => void;
};

export function Gallery({ images, index, navigate, dismiss }: Props) {
	const start = useRef<{ id: number; x: number; y: number } | null>(null);
	const image = images[index];
	const multiple = images.length > 1;
	const step = (delta: number) => navigate((index + delta + images.length) % images.length);
	return (
		<ImageDialog
			label="Galerie d’images"
			dismiss={dismiss}
			onKeyDown={(event) => {
				if (!multiple || event.altKey || event.ctrlKey || event.metaKey) return;
				if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
				event.preventDefault();
				event.stopPropagation();
				step(event.key === "ArrowLeft" ? -1 : 1);
			}}
			toolbar={
				<>
					<div className={styles.caption} aria-live="polite" aria-atomic="true">
						<strong title={image.label}>{image.label}</strong>
						{multiple && (
							<span>
								{index + 1} / {images.length}
							</span>
						)}
					</div>
					{multiple && (
						<>
							<Arrow previous onClick={() => step(-1)} />
							<Arrow onClick={() => step(1)} />
						</>
					)}
				</>
			}
		>
			<div
				className={styles.stage}
				onPointerDown={(event) => {
					if (!multiple || !event.isPrimary || event.button !== 0) return;
					event.currentTarget.setPointerCapture(event.pointerId);
					start.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
				}}
				onLostPointerCapture={() => {
					start.current = null;
				}}
				onPointerUp={(event) => {
					const held = start.current;
					if (!held || held.id !== event.pointerId) return;
					const dx = event.clientX - held.x;
					if (Math.abs(dx) >= 40 && Math.abs(dx) > Math.abs(event.clientY - held.y)) step(dx < 0 ? 1 : -1);
				}}
			>
				<Slide key={image.label} image={image} />
			</div>
		</ImageDialog>
	);
}
