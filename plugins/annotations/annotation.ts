import type { AnnotationProps } from "satochiche-visualizations/contract.web";

import { messages, type Translate } from "./messages.ts";

export type Point = { x: number; y: number };
export type Note = { id: number; point?: Point; text: string };
export type Subject = AnnotationProps["subject"] | { language: "image"; title: "Image" };
export type Snapshot = Subject & { pixels: HTMLCanvasElement };
export type Draft = { files: File[]; text: string };
export const limit = 8;
export const empty = (): Note[] => [{ id: 1, text: "" }];

// Positions refer to the bitmap, never to its viewport, crop, letterboxing or zoom level.
export function point(x: number, y: number): Point {
	const clamp = (n: number) => Math.min(1, Math.max(0, n));
	return { x: clamp(x), y: clamp(y) };
}

// A fresh click places the single general note first. Until a note is filled, another click
// adjusts its position instead of piling up empty comments.
export function place(notes: Note[], at: Point): Note[] {
	const index = notes.findIndex((n) => !n.point || !n.text.trim());
	if (index !== -1) return notes.map((n, i) => (index === i ? { ...n, point: at } : n));
	if (notes.length >= limit) return notes;
	return [...notes, { id: notes.at(-1)!.id + 1, point: at, text: "" }];
}

export function dimensions(width: number, height: number, t: Translate = messages) {
	if (!(width > 0 && height > 0 && Number.isFinite(width * height))) throw Error(t("notReady"));
	const scale = Math.min(1, 4096 / Math.max(width, height), Math.sqrt(8_000_000 / (width * height)));
	return { width: Math.max(1, Math.floor(width * scale)), height: Math.max(1, Math.floor(height * scale)) };
}

function context(width: number, height: number, t: Translate) {
	const canvas = document.createElement("canvas");
	canvas.width = width;
	canvas.height = height;
	const ctx = canvas.getContext("2d");
	if (!ctx) throw Error(t("cannotPrepareImage"));
	return ctx;
}

// Only the already drawn visual, never a screenshot of the transcript. Freeze Chart.js and
// animated images; the original element (or its blob URL) can go away while we annotate.
export function capture(
	el: HTMLImageElement | HTMLCanvasElement,
	subject: Subject,
	dark: boolean,
	t: Translate,
): Snapshot {
	// Rasterize D2's vector at double resolution: zooming a small diagram should not blur its labels.
	const scale = "scale" in subject ? (subject.scale ?? 1) : 1;
	const size =
		el instanceof HTMLImageElement
			? dimensions(el.naturalWidth * scale, el.naturalHeight * scale, t)
			: dimensions(el.width, el.height, t);
	const ctx = context(size.width, size.height, t);
	ctx.fillStyle = dark ? "#1c1c20" : "#ffffff";
	ctx.fillRect(0, 0, size.width, size.height);
	ctx.drawImage(el, 0, 0, size.width, size.height);
	ctx.getImageData(0, 0, 1, 1); // Fail here, not after writing a comment, if the browser protects the pixels.
	return { ...subject, pixels: ctx.canvas };
}

// Point at the target, rather than covering the text under review. Flip the number at the
// edges and keep its centre inside the image. Shared by the overlay and the exported PNG.
export function badge(at: Point, w: number, h: number, r: number) {
	const centre = (n: number, size: number, sign: number) => {
		const inset = Math.min(r + 2, size / 2);
		return Math.max(inset, Math.min(size - inset, n * size + sign * (r + 6)));
	};
	return { x: centre(at.x, w, at.x > 0.85 ? -1 : 1), y: centre(at.y, h, at.y < 0.15 ? 1 : -1) };
}

function stamp(ctx: CanvasRenderingContext2D, at: Point, number: number) {
	const { width: w, height: h } = ctx.canvas;
	const r = Math.max(11, Math.min(46, Math.max(w, h) / 54));
	const { x, y } = badge(at, w, h, r);
	ctx.lineCap = "round";
	ctx.beginPath();
	ctx.moveTo(x, y);
	ctx.lineTo(at.x * w, at.y * h);
	for (const [width, color] of [
		[6, "white"],
		[3, "#4531af"],
	] as const) {
		ctx.lineWidth = width;
		ctx.strokeStyle = color;
		ctx.stroke();
	}
	ctx.fillStyle = "#4531af";
	ctx.beginPath();
	ctx.arc(x, y, r, 0, Math.PI * 2);
	ctx.fill();
	ctx.strokeStyle = "white";
	ctx.lineWidth = 2;
	ctx.stroke();
	ctx.fillStyle = "white";
	ctx.textAlign = "center";
	ctx.textBaseline = "middle";
	ctx.font = `bold ${Math.round(r * 1.22)}px sans-serif`;
	ctx.fillText(String(number), x, y + 1);
}

export function comments(title: string, notes: Note[], t: Translate = messages) {
	if (!notes.length || notes.length > limit || notes.some((n) => !n.text.trim() || n.text.length > 2000))
		throw Error(t("emptyComment"));
	const body = notes.map((n, i) => {
		const p = n.point;
		if (!p) return n.text.trim();
		return t("pinNote", i + 1, Math.round(p.x * 100), Math.round(p.y * 100), n.text.trim());
	});
	return `${title} · ${t(notes[0]!.point ? "pinHeading" : "comment")}\n${body.join("\n")}`;
}

export async function prepare(image: Snapshot, notes: Note[], separate: boolean, t: Translate): Promise<Draft> {
	const text = comments(image.title, notes, t);
	const filename = t("filename", image.language);
	const { width, height } = image.pixels;
	const scale = Math.min(4, Math.max(1, 840 / Math.max(width, height)));
	const ctx = context(Math.round(width * scale), Math.round(height * scale), t);
	ctx.drawImage(image.pixels, 0, 0, ctx.canvas.width, ctx.canvas.height);
	notes.forEach(({ point }, i) => {
		if (point) stamp(ctx, point, i + 1);
	});
	const blob = await new Promise<Blob | null>((resolve) => ctx.canvas.toBlob(resolve, "image/png"));
	if (!blob) throw Error(t("cannotCopyImage"));
	const files = [new File([blob], filename, { type: blob.type })];
	if (separate && "source" in image) {
		files.push(new File([image.source], image.filename, { type: "text/plain" }));
	}
	return { files, text };
}
