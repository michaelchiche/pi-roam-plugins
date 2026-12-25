import {
	AddIcon,
	AutoAwesomeIcon,
	BoltIcon,
	CalendarMonthIcon,
	CallSplitIcon,
	ChevronRightIcon,
	EditIcon,
	LayersIcon,
	LockIcon,
	OpenInFullIcon,
	ViewAgendaIcon,
} from "@earendil-works/pi-roam/v1/web";
import { type FocusEvent, type PointerEvent, useEffect, useLayoutEffect, useRef, useState } from "react";
import s from "./canvas.module.css";
import { type Layout, layout, type Point } from "./canvas-layout.ts";
import { draft, step, stepTitle } from "./editor-fields.tsx";
import { groupIndices } from "./engine.ts";
import { useText } from "./language.ts";
import type { Draft, Flow, Step } from "./model.ts";
import { useDark } from "./use-dark.ts";

export function useSize() {
	const ref = useRef<HTMLDivElement>(null);
	const [size, resize] = useState({ w: 0, h: 0 });
	useLayoutEffect(() => {
		const el = ref.current;
		if (!el) return;
		const measure = () =>
			resize((prev) => {
				const w = el.clientWidth,
					h = el.clientHeight;
				return !w || !h || (w === prev.w && h === prev.h) ? prev : { w, h };
			});
		measure();
		if (!globalThis.ResizeObserver) return;
		const observer = new ResizeObserver(measure);
		observer.observe(el);
		return () => observer.disconnect();
	}, []);
	return { ref, ...size };
}
// Do not rerun D2 as the owner types. The layout worker only needs sizes and the dependencies.
function useLayout(flow: Draft, vertical: boolean, ready: boolean) {
	const dark = useDark();
	const spec = JSON.stringify(
		flow.steps.map(({ parallel, offset }) => ({ parallel, offset: vertical ? undefined : offset })),
	);
	const [attempt, retry] = useState(0);
	const [result, set] = useState<{ spec: string; vertical: boolean; layout?: Layout }>();
	useEffect(() => {
		if (!ready) return;
		const controller = new AbortController();
		const { signal } = controller;
		const skeleton: Flow = {
			...draft(""),
			workflow: true,
			mastra: true,
			steps: (JSON.parse(spec) as Partial<Step>[]).map((values) => ({ ...step(), ...values })),
		};
		const timer = setTimeout(
			() => {
				layout(skeleton, vertical, dark, signal)
					.then((image) => {
						if (!signal.aborted) set({ spec, vertical, layout: image });
					})
					.catch(() => {
						if (!signal.aborted) set({ spec, vertical });
					});
			},
			attempt ? 0 : 16,
		);
		return () => {
			clearTimeout(timer);
			controller.abort();
		};
	}, [vertical, dark, spec, ready, attempt]);
	const loading = result?.spec !== spec || result.vertical !== vertical;
	return {
		scene: result?.vertical === vertical ? result.layout : undefined,
		failed: () => set({ spec, vertical }),
		loading,
		retry: () => {
			set(undefined);
			retry((n) => n + 1);
		},
	};
}

interface Props {
	flow: Draft;
	planned: boolean;
	selected?: number;
	highlighted?: number[];
	disabled: boolean;
	select: (index: number) => void;
	insert: (after: number, edge: boolean) => void;
	connect: (from: number, to: number) => void;
	move: (index: number, offset: Point) => void;
	tidy: () => void;
	list: () => void;
}
interface Camera extends Point {
	zoom: number;
}
type Drag = {
	pointer: number;
	kind: "move" | "pan" | "link";
	index: number;
	start: Point;
	delta: Point;
	camera: Camera;
	target?: number;
};
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(v, hi));
function camera(scene: Layout | undefined, w: number, h: number, all: boolean, vertical: boolean): Camera {
	if (!scene) return { x: 0, y: 0, zoom: 1 };
	const fit = Math.min((w - 16) / scene.width, (h - 100) / scene.height, 1);
	const zoom = Math.max(all ? 0.1 : vertical ? 0.8 : 0.76, fit);
	const width = scene.width * zoom,
		height = scene.height * zoom;
	return {
		x: Math.max((w - width) / 2, 8) - scene.x * zoom,
		y: Math.max((h - height - 18) / 2, 43) - scene.y * zoom,
		zoom,
	};
}
function bounded(value: Camera, scene: Layout | undefined, w: number, h: number) {
	if (!scene) return value;
	const { zoom: z } = value;
	return {
		zoom: z,
		x: clamp(value.x, 60 - (scene.x + scene.width) * z, w - 60 - scene.x * z),
		y: clamp(value.y, 60 - (scene.y + scene.height) * z, h - 90 - scene.y * z),
	};
}
// A moved card can be behind its predecessor; the insertion chevron must keep pointing forwards.
function angle(scene: Layout, link: Layout["links"][number], vertical: boolean) {
	if (vertical) return 90;
	const from = scene.nodes[link.from + 1],
		to = scene.nodes[link.to + 1];
	const dx = to.x - from.x,
		dy = to.y - from.y;
	if (Math.abs(dx) <= from.width && Math.abs(dy) > from.height) return dy > 0 ? 90 : -90;
	return dx < 0 ? 180 : 0;
}
function NodeLabel({ flow, index, planned }: { flow: Draft; index: number; planned: boolean }) {
	const t = useText();
	if (index === -1)
		return (
			<>
				<span className={s.kind}>
					{planned ? <CalendarMonthIcon /> : <BoltIcon />}
					{planned ? t("Scheduled", "Planifié") : t("Manual", "Manuel")}
					<EditIcon />
				</span>
				<strong>{t("Start", "Lancement")}</strong>
				<small>{planned ? flow.cron : t("When you click Run", "Au clic sur Lancer")}</small>
			</>
		);
	const block = flow.steps[index],
		group = groupIndices(flow, index);
	const join = group[0] ? groupIndices(flow, group[0] - 1).length : 0;
	const model = block.model || flow.model;
	const approval = flow.steps[group[0]].approval;
	return (
		<>
			<span className={s.kind} data-join={join > 1 || undefined}>
				{join > 1 ? <LayersIcon /> : <AutoAwesomeIcon />}
				{join > 1 ? t(`Join · ${join}`, `Jonction · ${join}`) : t("Pi agent", "Agent Pi")}
				{approval && (
					<span
						className={s.lock}
						title={t("Approval required before the group", "Accord requis avant le groupe")}
					>
						<LockIcon />
					</span>
				)}
				<EditIcon />
			</span>
			<strong>{stepTitle(block, t)}</strong>
			<small>{model ? model.slice(model.indexOf("/") + 1) : t("Project model", "Modèle du projet")}</small>
		</>
	);
}
export function Canvas({
	flow,
	planned,
	selected,
	highlighted,
	disabled,
	select,
	insert,
	move,
	connect,
	tidy,
	list,
}: Props) {
	const t = useText();
	const { ref, w, h } = useSize();
	const vertical = w < 640;
	const { scene, loading, retry, failed } = useLayout(flow, vertical, w > 0 && h > 0);
	const [user, setUser] = useState<Camera>();
	const drag = useRef<Drag | undefined>(undefined);
	const [moving, draw] = useState<Drag>();
	const suppress = useRef(false);
	const stage = useRef<HTMLDivElement>(null);
	const sizeKey = `${w}:${h}:${flow.steps.length}:${flow.steps.map((b) => (b.parallel ? 1 : 0)).join("")}`;
	const [lastSize, remember] = useState(sizeKey);
	if (lastSize !== sizeKey) {
		remember(sizeKey);
		setUser(undefined);
	}
	const view = user ?? camera(scene, w, h, false, vertical);
	// Focus the selected node when an inspector opens or an addition lies outside the visible area.
	const focus = highlighted?.[0] ?? selected;
	const focusId = focus === undefined ? undefined : (flow.steps[focus]?.key ?? -1);
	const last = useRef("");
	useLayoutEffect(() => {
		if (!scene || loading || !w) return;
		const node = scene.nodes.find((n) => n.index === focus);
		const token = `${focusId}:${sizeKey}`;
		if (last.current === token) return;
		last.current = token;
		if (!node) return;
		const v = user ?? camera(scene, w, h, false, vertical);
		const x = v.x + node.x * v.zoom,
			y = v.y + node.y * v.zoom;
		if (x < 12 || x + v.zoom * node.width > w - 18 || y < 35 || y + v.zoom * node.height > h - 60) {
			setUser({
				...v,
				x: w / 2 - (node.x + node.width / 2) * v.zoom,
				y: h / 2 - (node.y + node.height / 2) * v.zoom,
			});
		}
	}, [scene, focus, w, h, vertical, user, loading, focusId, sizeKey]);
	const occupied = disabled || loading;
	function zoom(factor: number) {
		const z = clamp(view.zoom * factor, 0.12, 2);
		setUser(
			bounded(
				{ x: w / 2 + ((view.x - w / 2) * z) / view.zoom, y: h / 2 + ((view.y - h / 2) * z) / view.zoom, zoom: z },
				scene,
				w,
				h,
			),
		);
	}
	function begin(e: PointerEvent<HTMLElement>, kind: Drag["kind"], index = -1) {
		if (occupied || e.button !== 0 || !e.isPrimary || drag.current) return;
		e.stopPropagation();
		suppress.current = false;
		const target = e.currentTarget;
		target.setPointerCapture?.(e.pointerId);
		drag.current = {
			pointer: e.pointerId,
			kind,
			index,
			delta: { x: 0, y: 0 },
			camera: view,
			start: { x: e.clientX, y: e.clientY },
		};
	}
	function update(e: PointerEvent<HTMLDivElement>) {
		const d = drag.current;
		if (!d || d.pointer !== e.pointerId) return;
		const dx = e.clientX - d.start.x,
			dy = e.clientY - d.start.y;
		if (!suppress.current && Math.hypot(dx, dy) < 5) return;
		suppress.current = true;
		const c = d.camera;
		if (d.kind === "pan") setUser(bounded({ ...c, x: c.x + dx, y: c.y + dy }, scene, w, h));
		if (d.kind === "link") {
			const hit = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>("[data-node]");
			d.target = hit && stage.current?.contains(hit) ? Number(hit.dataset.node) : undefined;
		}
		d.delta = { x: Math.round(dx / c.zoom), y: Math.round(dy / c.zoom) };
		draw({ ...d });
	}
	function end(e: PointerEvent<HTMLDivElement>) {
		const d = drag.current;
		if (!d || d.pointer !== e.pointerId) return;
		drag.current = undefined;
		draw(undefined);
		if (e.type === "pointercancel" || !suppress.current || occupied) return;
		if (d.kind === "move") {
			setUser(d.camera);
			const original = flow.steps[d.index].offset ?? { x: 0, y: 0 };
			move(d.index, {
				x: clamp(original.x + d.delta.x, -2000, 2000),
				y: clamp(original.y + d.delta.y, -2000, 2000),
			});
		} else if (d.kind === "link" && d.target !== undefined) connect(d.index, d.target);
	}
	function click(detail: number, act: () => void) {
		if (detail === 0 || !suppress.current) act();
		suppress.current = false;
	}
	const center = () => {
		setUser(camera(scene, w, h, true, vertical));
	};
	function reveal(e: FocusEvent<HTMLElement>) {
		if (drag.current || !e.target.matches(":focus-visible") || e.target.closest(`.${s.message}`)) return;
		const hit = e.target.getBoundingClientRect(),
			box = e.currentTarget.getBoundingClientRect();
		if (
			hit.left < box.left + 6 ||
			hit.right > box.right - 6 ||
			hit.top < box.top + 40 ||
			hit.bottom > box.bottom - 64
		) {
			setUser({
				...view,
				x: view.x + w / 2 + box.left - hit.left - hit.width / 2,
				y: view.y + h / 2 + box.top - hit.top - hit.height / 2,
			});
		}
	}
	const show = !!scene && scene.nodes.length === flow.steps.length + 1;
	const allowMove = !vertical && !occupied;
	return (
		<div ref={ref} className={s.map} data-vertical={vertical || undefined}>
			<div className={s.help}>
				{moving?.kind === "link"
					? t("Drop on a step to connect", "Déposer sur une étape pour la relier")
					: moving?.kind === "move"
						? t("Moving the card won’t change the order", "Déplacement visuel · ordre inchangé")
						: vertical
							? t("+ to add · Chevron to insert", "+ pour ajouter · Chevron pour insérer")
							: t(
									"Click + to add, drag it to connect · Click a chevron to insert",
									"Cliquez sur + pour ajouter, glissez-le pour relier · Chevron pour insérer",
								)}
			</div>
			<section
				className={s.glass}
				aria-label={t("Interactive graph", "Graphe interactif")}
				aria-busy={loading}
				data-drag={moving?.kind}
				onPointerDown={(e) => {
					if (e.target === e.currentTarget && scene) begin(e, "pan");
				}}
				onFocusCapture={reveal}
				onPointerMove={update}
				onPointerUp={end}
				onPointerCancel={end}
				onWheel={(e) => {
					if (!scene || e.ctrlKey || e.metaKey || occupied) return;
					const sideways =
						!vertical &&
						scene.width * view.zoom > w &&
						e.deltaX === 0 &&
						!e.shiftKey &&
						scene.height * view.zoom < h - 100;
					setUser(
						bounded(
							{
								...view,
								x: view.x - e.deltaX - (sideways || e.shiftKey ? e.deltaY : 0),
								y: view.y - (sideways || e.shiftKey ? 0 : e.deltaY),
							},
							scene,
							w,
							h,
						),
					);
				}}
			>
				{show && (
					<div
						ref={stage}
						className={s.world}
						data-zoom={view.zoom}
						data-compact={view.zoom < 0.9 || undefined}
						style={{ transform: `translate(${view.x}px,${view.y}px) scale(${view.zoom})` }}
					>
						<img
							alt=""
							draggable={false}
							onError={failed}
							src={scene.url}
							width={scene.width}
							height={scene.height}
							style={{ left: scene.x, top: scene.y }}
						/>
						{scene.links.map((link) => (
							<button
								key={`${link.from}:${link.to}`}
								type="button"
								className={s.link}
								style={{
									left: link.x,
									top: link.y,
									transform: `translate(-50%, -50%) rotate(${angle(scene, link, vertical)}deg)`,
								}}
								aria-label={t(
									`Insert before the group at step ${link.to + 1}, from ${link.from === -1 ? "the start" : `step ${link.from + 1}`}`,
									`Insérer avant le groupe de l’étape ${link.to + 1}, depuis ${link.from === -1 ? "le lancement" : `l’étape ${link.from + 1}`}`,
								)}
								title={t("Insert between these groups", "Insérer entre ces groupes")}
								disabled={occupied}
								onClick={() => insert(link.from, true)}
							>
								<ChevronRightIcon />
							</button>
						))}
						{scene.nodes.map((n) => {
							const i = n.index;
							const first = i === -1;
							const label = first ? t("Start", "Lancement") : stepTitle(flow.steps[i], t);
							const shift = moving?.kind === "move" && moving.index === i ? moving.delta : undefined;
							return (
								<div
									key={first ? "start" : flow.steps[i].key}
									data-node={i}
									className={s.block}
									data-active={selected === i || undefined}
									data-current={highlighted?.includes(i) || undefined}
									data-moving={!!shift || undefined}
									data-target={moving?.target === i || undefined}
									style={{
										left: n.x + (shift?.x ?? 0),
										top: n.y + (shift?.y ?? 0),
										width: n.width,
										height: n.height,
									}}
								>
									<button
										type="button"
										className={s.open}
										aria-label={
											first
												? t("Configure start", "Configurer le lancement")
												: t(`Open step ${i + 1}: ${label}`, `Ouvrir l’étape ${i + 1} : ${label}`)
										}
										aria-pressed={selected === i}
										disabled={occupied}
										title={first ? t("Project and schedule", "Projet et planification") : label}
										onPointerDown={(e) => {
											suppress.current = false;
											if (allowMove && !first) begin(e, "move", i);
										}}
										onClick={(e) => click(e.detail, () => select(i))}
									>
										<NodeLabel flow={flow} index={i} planned={planned} />
									</button>
									<button
										type="button"
										className={s.port}
										aria-label={
											first
												? t("Add after start", "Ajouter après le lancement")
												: t(`Add after step ${i + 1}`, `Ajouter après l’étape ${i + 1}`)
										}
										title={t("Add or connect", "Ajouter ou relier")}
										disabled={occupied}
										onPointerDown={(e) => begin(e, "link", i)}
										onClick={(e) => click(e.detail, () => insert(i, false))}
									>
										<AddIcon />
									</button>
								</div>
							);
						})}
						{moving?.kind === "link" && (
							<span
								className={s.floating}
								style={{
									left:
										(moving.start.x - (ref.current?.getBoundingClientRect().left ?? 0) - view.x) / view.zoom +
										moving.delta.x,
									top:
										(moving.start.y - (ref.current?.getBoundingClientRect().top ?? 0) - view.y) / view.zoom +
										moving.delta.y,
								}}
							>
								<CallSplitIcon />
							</span>
						)}
					</div>
				)}
				{!show && (
					<div className={s.message}>
						{loading ? (
							<output>{t("Preparing canvas…", "Préparation du canevas…")}</output>
						) : (
							<>
								<span role="alert">
									{t(
										"Graph unavailable. You can still edit the draft in the list.",
										"Graphe indisponible. Le brouillon reste accessible en liste.",
									)}
								</span>
								<button type="button" onClick={retry}>
									{t("Retry", "Réessayer")}
								</button>
							</>
						)}
					</div>
				)}
			</section>
			<div className={s.controls}>
				<button
					type="button"
					disabled={disabled}
					onClick={list}
					title={t(
						"Return to the list without losing changes",
						"Revenir à la liste sans perdre les modifications",
					)}
				>
					<ViewAgendaIcon />
					{t("List", "Liste")}
				</button>
				<div className={s.zoom}>
					<button
						type="button"
						aria-label={t("Zoom out", "Zoom arrière")}
						disabled={!show || view.zoom <= 0.12}
						onClick={() => zoom(0.82)}
					>
						<svg viewBox="0 0 20 20" aria-hidden="true">
							<path stroke="currentColor" strokeWidth="1.7" d="M4 10h12" />
						</svg>
					</button>
					<button type="button" aria-label={t("Actual size", "Taille réelle")} onClick={() => zoom(1 / view.zoom)}>
						{Math.round(view.zoom * 100)} %
					</button>
					<button
						type="button"
						aria-label={t("Zoom in", "Zoom avant")}
						disabled={!show || view.zoom >= 2}
						onClick={() => zoom(1.22)}
					>
						<AddIcon />
					</button>
					<button
						type="button"
						aria-label={t("Fit to view", "Tout afficher")}
						title={t("Fit to view", "Tout afficher")}
						onClick={center}
					>
						<OpenInFullIcon />
					</button>
					<button
						type="button"
						aria-label={t("Arrange steps", "Ranger les étapes")}
						title={t("Restore automatic positions", "Rétablir les positions automatiques")}
						disabled={disabled}
						onClick={() => {
							tidy();
							setUser(undefined);
						}}
					>
						<LayersIcon />
						<span>{t("Arrange", "Ranger")}</span>
					</button>
				</div>
			</div>
		</div>
	);
}
