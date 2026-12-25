import { awaitWithContext, BACKGROUND_CONTEXT, type SessionId, withAbortSignal } from "@earendil-works/pi-roam/v1";
import { CallSplitIcon, ChatBubbleIcon, CloseIcon, DeleteIcon } from "@earendil-works/pi-roam/v1/web";
import { type KeyboardEvent, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
	badge,
	type Draft,
	empty,
	limit,
	type Note,
	type Point,
	place,
	point,
	prepare,
	type Snapshot,
} from "./annotation.ts";
import { NewDraft, useDestination } from "./destination.tsx";
import s from "./review.module.css";

// The scrollport may resize when the keyboard opens. Fit only the bitmap; never include
// the surrounding whitespace when turning a click into image coordinates.
function Board({
	image,
	actual,
	notes,
	select,
	placeAt,
	move,
	busy,
}: {
	image: Snapshot;
	actual: boolean;
	notes: Note[];
	select: (id: number) => void;
	placeAt: (at: Point) => void;
	move: (id: number, at: Point) => void;
	busy: boolean;
}) {
	const drag = useRef<{ pointer: number; startX: number; startY: number; position: Point; moved: boolean }>(undefined);
	const viewport = useRef<HTMLDivElement>(null);
	const canvas = useRef<HTMLCanvasElement>(null);
	const [frame, resize] = useState({ width: 1, height: 1 });
	const { width, height } = image.pixels;
	useLayoutEffect(() => {
		canvas.current?.getContext("2d")?.drawImage(image.pixels, 0, 0);
		const viewportEl = viewport.current!;
		const observer = new ResizeObserver(([entry]) => {
			if (entry) resize({ width: entry.contentRect.width, height: entry.contentRect.height });
		});
		observer.observe(viewportEl);
		return () => observer.disconnect();
	}, [image]);
	const scale = actual ? 1 : Math.min(frame.width / width, frame.height / height, 2);
	const w = width * scale;
	const h = height * scale;
	function nudge(event: KeyboardEvent, id: number, p: Point) {
		const step = event.shiftKey ? 0.05 : 0.01;
		const arrows: Record<string, [number, number]> = {
			ArrowLeft: [-step, 0],
			ArrowRight: [step, 0],
			ArrowUp: [0, -step],
			ArrowDown: [0, step],
		};
		const delta = arrows[event.key];
		if (!delta) return;
		event.preventDefault();
		move(id, point(p.x + delta[0], p.y + delta[1]));
	}
	return (
		<div className={s.viewport} ref={viewport}>
			<div className={s.bitmap} style={{ width: w, height: h }}>
				<button
					className={s.image}
					type="button"
					disabled={busy}
					aria-label="Placer un repère sur l’image"
					onClick={(event) => {
						const box = event.currentTarget.getBoundingClientRect();
						placeAt(
							event.detail
								? point((event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height)
								: { x: 0.5, y: 0.5 },
						);
					}}
				>
					<canvas ref={canvas} width={width} height={height} />
				</button>
				{notes.map(({ point: p, id }, i) => {
					if (!p) return null;
					const { x, y } = badge(p, w, h, 13);
					const dx = p.x * w - x;
					const dy = p.y * h - y;
					return (
						<button
							key={id}
							className={s.pin}
							type="button"
							disabled={busy}
							style={{ left: x, top: y }}
							data-pin={id}
							aria-label={`Repère ${i + 1} · Modifier le commentaire`}
							title="Glisse le repère ou déplace-le avec les flèches"
							onPointerDown={(e) => {
								if (!e.isPrimary || e.button !== 0) return;
								e.currentTarget.setPointerCapture(e.pointerId);
								drag.current = {
									pointer: e.pointerId,
									startX: e.clientX,
									startY: e.clientY,
									position: p,
									moved: false,
								};
							}}
							onPointerMove={(e) => {
								const d = drag.current;
								if (!d || d.pointer !== e.pointerId || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
								const dx = e.clientX - d.startX,
									dy = e.clientY - d.startY;
								if (!d.moved && Math.hypot(dx, dy) < 4) return;
								d.moved = true;
								move(id, point(d.position.x + dx / w, d.position.y + dy / h));
							}}
							onPointerCancel={(e) => {
								const d = drag.current;
								if (d?.pointer === e.pointerId) {
									move(id, d.position);
									drag.current = undefined;
								}
							}}
							onKeyDown={(e) => nudge(e, id, p)}
							onClick={(event) => {
								if (!event.detail || !drag.current?.moved) select(id);
								drag.current = undefined;
							}}
						>
							<span
								className={s.line}
								style={{ width: Math.hypot(dx, dy), transform: `rotate(${Math.atan2(dy, dx)}rad)` }}
							/>
							<span className={s.number}>{i + 1}</span>
						</button>
					);
				})}
			</div>
		</div>
	);
}

type ReviewProps = {
	image: Snapshot;
	session: SessionId;
	close: () => void;
	here: (draft: Draft) => boolean;
};

type Preparation = { signal: AbortSignal } & (
	| { step: "image" | "create" }
	| { step: "attach"; session: SessionId; draft: Draft }
);
const progress = {
	image: "Copie de l’image annotée…",
	create: "Création du fil privé…",
	attach: "Préparation des pièces jointes…",
};
const timeout = {
	image: "La copie de l’image prend trop de temps. Tes notes sont conservées. Réessaie.",
	create: "La création du fil prend trop de temps. Tes notes sont conservées.",
	attach: "Le fil existe mais les pièces jointes sont indisponibles. Tes notes sont toujours ici.",
};

export function Review({ image, session, close, here }: ReviewProps) {
	const modal = useRef<HTMLDialogElement>(null);
	const [notes, setNotes] = useState<Note[]>(empty);
	const [actual, setActual] = useState(false);
	const [separate, setSeparate] = useState(true);
	const [discard, setDiscard] = useState(false);
	const [error, setError] = useState("");
	const active = useRef<AbortController>(undefined);
	const [job, setJob] = useState<Preparation>();
	const busy = !!job;
	const destination = useDestination(session);
	const ready = notes.every((n) => !!n.text.trim());
	const stop = useCallback((reason = "") => {
		active.current?.abort();
		active.current = undefined;
		setJob(undefined);
		setError(reason);
	}, []);
	useLayoutEffect(() => {
		const dialog = modal.current!;
		dialog.showModal();
		return () => {
			active.current?.abort();
			dialog.close();
		};
	}, []);
	useLayoutEffect(() => {
		if (!job) return;
		const timer = setTimeout(() => {
			if (!job.signal.aborted) stop(timeout[job.step]);
		}, 12000);
		return () => clearTimeout(timer);
	}, [job, stop]);
	useEffect(() => {
		if (discard) modal.current?.querySelector<HTMLButtonElement>("[data-continue]")?.focus();
		if (busy) modal.current?.querySelector<HTMLButtonElement>("[data-stop]")?.focus();
	}, [discard, busy]);
	function hint() {
		if (job) return progress[job.step];
		if (!separate) return "L’image et tes notes rejoignent ton brouillon, sans envoi.";
		if (!destination.available && !destination.loading)
			return "Tu ne peux pas créer de fil ici. Choisis « Ce fil » pour continuer.";
		if (destination.creating) return "La création du fil continue. Reprends la préparation ou choisis « Ce fil ».";
		if (destination.created) return "Le fil privé existe déjà. Reprends la préparation pour y ajouter tes notes.";
		return "source" in image
			? "L’image, sa source et tes notes, sans l’historique. Tu valides l’envoi."
			: "L’image et tes notes, sans l’historique. À toi de les envoyer.";
	}
	function cancel() {
		if (active.current) return stop();
		if (discard) setDiscard(false);
		else if (notes.some((n) => n.text || n.point)) setDiscard(true);
		else close();
	}
	function focus(id: number) {
		requestAnimationFrame(() => modal.current?.querySelector<HTMLTextAreaElement>(`[data-note="${id}"]`)?.focus());
	}
	function edit(id: number, patch: Partial<Note>) {
		setNotes((before) => before.map((n) => (n.id === id ? { ...n, ...patch } : n)));
		setDiscard(false);
		setError("");
	}
	function mark(at: Point) {
		const next = place(notes, at);
		const changed = next.find((n, i) => n !== notes[i]);
		setDiscard(false);
		if (!changed) return setError(`Maximum : ${limit} repères par image.`);
		setError("");
		setNotes(next);
		focus(changed.id);
	}
	async function stage() {
		if (!ready || active.current) return;
		// Acquire the lock before React commits the disabled button. Each retry has its own
		// signal: a late answer from an earlier attempt must never edit either composer.
		active.current = new AbortController();
		const { signal } = active.current;
		const context = withAbortSignal(signal, BACKGROUND_CONTEXT);
		setJob({ step: "image", signal });
		setError("");
		try {
			const draft = await awaitWithContext(prepare(image, notes, separate), context);
			if (signal.aborted || !modal.current?.open) return;
			if (separate) {
				setJob({ step: "create", signal });
				const target = await awaitWithContext(destination.create(`${image.title} · Commentaires`), context);
				if (signal.aborted || !modal.current?.open) return;
				setJob({ step: "attach", session: target, draft, signal });
			} else if (!here(draft)) stop("Les pièces jointes ne sont pas disponibles dans ce fil.");
		} catch (e) {
			if (!signal.aborted) stop(e instanceof Error ? e.message : "Impossible de préparer le brouillon.");
		}
	}
	return (
		<dialog
			className={s.dialog}
			data-review=""
			aria-label={`Annoter · ${image.title}`}
			ref={modal}
			onCancel={(e) => {
				e.preventDefault();
				cancel();
			}}
			onKeyDown={(e) => e.stopPropagation()}
		>
			<div className={s.top}>
				<strong>Annoter · {image.title}</strong>
				<button type="button" onClick={() => setActual(!actual)}>
					{actual ? "Ajuster" : "Taille réelle"}
				</button>
				<button type="button" aria-label="Fermer" onClick={cancel}>
					<CloseIcon />
				</button>
			</div>
			<div className={s.body}>
				<Board
					image={image}
					notes={notes}
					actual={actual}
					placeAt={mark}
					select={focus}
					move={(id, point) => edit(id, { point })}
					busy={busy}
				/>
				<div className={s.panel}>
					<div className={s.notes}>
						<p>
							{notes[0]?.point
								? notes.some((n) => !n.text.trim())
									? "Ajoute un commentaire ou déplace le repère sur l’image."
									: notes.length === limit
										? "Tu as placé les huit repères. Supprime un repère pour en ajouter un."
										: "Glisse le repère pour le déplacer. Clique ailleurs pour en ajouter un."
								: "Clique sur l’image pour placer un repère ou commente l’ensemble."}
						</p>
						{notes.map((n, i) => (
							<div key={n.id} className={s.note}>
								<div className={s.heading}>
									{n.point ? (
										<button
											className={s.find}
											type="button"
											aria-label={`Voir le repère ${i + 1}`}
											title="Voir le repère et le déplacer avec les flèches"
											onClick={() => {
												const pin = modal.current?.querySelector<HTMLButtonElement>(`[data-pin="${n.id}"]`);
												pin?.focus();
												pin?.scrollIntoView({ block: "center", inline: "center" });
											}}
										>
											<span className={s.number}>{i + 1}</span>Voir le repère
										</button>
									) : (
										<strong>Commentaire</strong>
									)}
									{n.point && (
										<button
											type="button"
											aria-label={`Supprimer le repère ${i + 1}`}
											disabled={busy}
											onClick={() => {
												const keep = notes.filter((item) => item.id !== n.id);
												setNotes(keep.length ? keep : empty());
												setError("");
												setDiscard(false);
												focus(keep.at(-1)?.id ?? 1);
											}}
										>
											<DeleteIcon />
										</button>
									)}
								</div>
								<textarea
									rows={3}
									data-note={n.id}
									aria-label={n.point ? `Commentaire ${i + 1}` : "Commentaire"}
									placeholder="Que veux-tu signaler ?"
									readOnly={busy}
									maxLength={2000}
									value={n.text}
									onChange={(e) => edit(n.id, { text: e.target.value })}
								/>
							</div>
						))}
					</div>
					<div className={s.footer}>
						{error && <p role="alert">{error}</p>}
						{discard ? (
							<>
								<strong>Abandonner les annotations ?</strong>
								<div className={s.choice}>
									<button type="button" onClick={close}>
										Abandonner
									</button>
									<button type="button" data-continue="" onClick={() => setDiscard(false)}>
										Continuer
									</button>
								</div>
							</>
						) : (
							<>
								{busy ? (
									<div className={s.choice}>
										<button type="button" data-stop="" onClick={cancel}>
											Annuler la préparation
										</button>
									</div>
								) : (
									<fieldset className={s.choice} aria-label="Destination du brouillon">
										<button
											type="button"
											aria-pressed={!separate}
											onClick={() => {
												setSeparate(false);
												setError("");
											}}
										>
											<ChatBubbleIcon />
											Ce fil
										</button>
										<button
											type="button"
											disabled={!destination.available}
											aria-pressed={separate}
											onClick={() => {
												setSeparate(true);
												setError("");
											}}
										>
											<CallSplitIcon />
											Nouveau fil privé
										</button>
									</fieldset>
								)}
								<p aria-live="polite">{hint()}</p>
								<button
									type="button"
									data-prepare=""
									className={s.primary}
									disabled={busy || !ready || (separate && !destination.available)}
									onClick={stage}
								>
									{busy
										? "Préparation…"
										: !separate
											? "Ajouter au brouillon"
											: destination.creating || destination.created
												? "Reprendre la préparation"
												: "Créer le fil et son brouillon"}
								</button>
							</>
						)}
					</div>
				</div>
			</div>
			{job?.step === "attach" ? (
				<NewDraft session={job.session} draft={job.draft} signal={job.signal} done={close} />
			) : null}
		</dialog>
	);
}
