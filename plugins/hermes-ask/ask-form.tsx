import type { Static } from "@earendil-works/pi-roam/v1";
import type { RequestFormProps } from "@earendil-works/pi-roam/v1/web";
import { useId, useLayoutEffect, useRef, useState } from "react";
import styles from "./ask-form.module.css";
import { Comparison } from "./comparison.tsx";
import type { ChoiceAnswer, ChoiceInput } from "./contract.ts";
import { Gallery } from "./gallery.tsx";

export type AskProps = RequestFormProps<Static<typeof ChoiceInput>, Static<typeof ChoiceAnswer>>;

type Editor = { label?: string; note: string };

// A request for alternatives replaces, rather than augments, any checked or typed answer.
function compose(editor: Editor | undefined, selected: string[], free: string): Static<typeof ChoiceAnswer> {
	if (!editor) return { text: [...selected, free.trim()].filter(Boolean).join("\n") };
	const note = editor.note.trim();
	if (editor.label) return { text: note ? `${editor.label}\nPrécision : ${note}` : "" };
	return { text: ["Propose-moi autre chose.", note].filter(Boolean).join("\n"), alternatives: true };
}

type Option = AskProps["input"]["options"][number];

// Keep inspection separate from the one-click vote, including for keyboard users.
function Preview({ image, label, open }: { image: NonNullable<Option["image"]>; label: string; open: () => void }) {
	const [broken, setBroken] = useState(false);
	if (broken) return <p className={styles.unavailable}>Aperçu indisponible : {image.alt}</p>;
	const action = `Agrandir l’aperçu : ${label}`;
	return (
		<button
			type="button"
			className={styles.preview}
			aria-haspopup="dialog"
			aria-label={`${action}. ${image.alt}`}
			title={action}
			onClick={open}
		>
			<img src={image.src} alt={image.alt} decoding="async" onError={() => setBroken(true)} />
			<svg
				aria-hidden="true"
				viewBox="0 0 16 16"
				width="16"
				height="16"
				fill="none"
				stroke="currentColor"
				strokeWidth="1.5"
				strokeLinecap="round"
			>
				<circle cx="6.5" cy="6.5" r="5" />
				<path d="M10.25 10.25 14.5 14.5M4.5 6.5h4M6.5 4.5v4" />
			</svg>
		</button>
	);
}

// Roam supplies the question, context (why) and status above both forms.
export function AskForm({
	input,
	status,
	canAnswer,
	refreshing,
	pending,
	failed,
	mine,
	draft,
	setDraft,
	answer,
	decline,
}: AskProps) {
	const field = useId();
	const [editor, setEditor] = useState<Editor>();
	const [viewer, setViewer] = useState<number | "compare">();
	const fieldRef = useRef<HTMLInputElement>(null);
	const opener = useRef<HTMLButtonElement>(null);
	const edit = (button: HTMLButtonElement, label?: string) => {
		opener.current = button;
		setEditor({ label, note: "" });
	};
	const editing = !!editor;
	useLayoutEffect(() => {
		if (editing) fieldRef.current?.focus();
		else {
			opener.current?.focus();
			opener.current = null;
		}
	}, [editing]);
	const cancel = () => setEditor(undefined);
	const [chosen, setChosen] = useState<string[]>([]);
	if (!refreshing && (status !== "open" || !canAnswer))
		return mine ? (
			<p className={styles.answer}>
				Votre réponse : <strong>{mine.text}</strong>
			</p>
		) : null;

	const busy = refreshing || pending || !canAnswer;
	const options = input.options;
	const images = options.flatMap(({ label, image }) => (image ? [{ label, ...image }] : []));
	const illustrated = images.length > 0;
	const multi = input.multi && options.length > 0;
	const free = draft?.text ?? "";
	const selected = multi
		? options.filter((option) => chosen.includes(option.label)).map((option) => option.label)
		: [];
	const reply = compose(editor, selected, free);
	const placeholder = editor
		? editor.label
			? "Votre précision…"
			: "Motif (facultatif)"
		: selected.length
			? "Ajouter une précision…"
			: options.length
				? "Autre option…"
				: "Votre réponse…";

	return (
		<>
			<form
				className={styles.form}
				aria-busy={pending}
				onSubmit={(event) => {
					event.preventDefault();
					if (!busy && reply.text) void answer(reply);
				}}
			>
				{options.length > 0 && (
					<fieldset className={styles.options} disabled={busy} hidden={refreshing}>
						<legend>
							{illustrated
								? multi
									? "Cliquez sur une image pour l’agrandir. Cochez vos choix."
									: "Image : agrandir. Choix : envoyer. Bulle : préciser."
								: multi
									? "Sélectionnez une ou plusieurs options"
									: "Un clic envoie le choix. La bulle ajoute une précision."}
						</legend>
						<div className={illustrated ? styles.gallery : undefined}>
							{options.map(({ label, description, image, recommendation }) => {
								const words = (
									<span className={styles.words} key={label}>
										<strong className={styles.title}>
											{label}
											{recommendation && <span className={styles.badge}>Mon conseil</span>}
										</strong>
										{description && <span>{description}</span>}
										{recommendation && <span>{recommendation}</span>}
									</span>
								);
								const control = multi ? (
									<label className={styles.option} key={label}>
										<input
											type="checkbox"
											disabled={editing}
											checked={chosen.includes(label)}
											onChange={(event) => {
												const checked = event.currentTarget.checked;
												setChosen((current) =>
													checked ? [...current, label] : current.filter((item) => item !== label),
												);
											}}
										/>
										{words}
									</label>
								) : (
									<div className={styles.single} key={label}>
										<button
											className={styles.option}
											type="button"
											disabled={busy || editing}
											onClick={() => {
												if (!busy && !editing) void answer({ text: label });
											}}
										>
											{words}
										</button>
										<button
											type="button"
											className={styles.comment}
											title="Ajouter une précision"
											aria-label={`Préciser mon choix : ${label}`}
											aria-expanded={editor?.label === label}
											disabled={busy || (editing && editor.label !== label)}
											onClick={(event) => (editor ? cancel() : edit(event.currentTarget, label))}
										>
											<svg
												aria-hidden="true"
												viewBox="0 0 20 20"
												width="19"
												height="19"
												stroke="currentColor"
												strokeWidth="1.6"
												strokeLinejoin="round"
												strokeLinecap="round"
												fill="none"
											>
												<path d="M5 3h10a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3H9l-5 3v-3a3 3 0 0 1-2-3V6a3 3 0 0 1 3-3Z M7 9h6M10 6v6" />
											</svg>
											<span>Préciser</span>
										</button>
									</div>
								);
								return image ? (
									<div className={styles.illustrated} key={label}>
										<Preview
											image={image}
											label={label}
											key={image.src}
											open={() => setViewer(images.findIndex((item) => item.label === label))}
										/>
										{control}
									</div>
								) : (
									control
								);
							})}
						</div>
						{images.length >= 2 && (
							<button
								className={styles.compare}
								type="button"
								aria-haspopup="dialog"
								onClick={() => setViewer("compare")}
							>
								Comparer les images
							</button>
						)}
					</fieldset>
				)}
				{editor && !refreshing && (
					<div className={styles.actions}>
						<label htmlFor={field}>
							{editor.label ? (
								<>
									Préciser : <strong>{editor.label}</strong>
								</>
							) : (
								"Demander une autre piste"
							)}
						</label>
						<button className={styles.decline} type="button" disabled={busy} onClick={cancel}>
							Annuler
						</button>
					</div>
				)}
				<div className={styles.row}>
					{(!editor || refreshing) && (
						<label className={styles.sr} htmlFor={field}>
							{selected.length ? "Ajouter une précision" : options.length ? "Autre option" : "Votre réponse"}
						</label>
					)}
					<input
						className={styles.free}
						id={field}
						type="text"
						maxLength={4000}
						ref={fieldRef}
						value={editor?.note ?? free}
						placeholder={placeholder}
						onKeyDown={(event) => {
							if (editor && !busy && event.key === "Escape") {
								event.preventDefault();
								event.stopPropagation();
								cancel();
							}
						}}
						disabled={pending}
						readOnly={refreshing}
						onChange={(event) =>
							editor
								? setEditor({ ...editor, note: event.currentTarget.value })
								: setDraft({ text: event.currentTarget.value })
						}
					/>
					<button className={styles.submit} type="submit" disabled={busy || !reply.text}>
						{pending ? "Envoi…" : editor && !editor.label ? "Demander" : multi ? "Valider" : "Envoyer"}
					</button>
				</div>
				{failed && !refreshing && (
					<p className={styles.error} role="alert">
						La réponse n’a pas été envoyée. Réessayez.
					</p>
				)}
				<div className={styles.actions} hidden={editing}>
					{options.length > 0 && !refreshing && (
						<button
							className={styles.retry}
							type="button"
							disabled={busy}
							onClick={(event) => edit(event.currentTarget)}
						>
							Propose-moi autre chose
						</button>
					)}
					<button
						type="button"
						className={styles.decline}
						disabled={busy}
						onClick={() => {
							if (!busy) void decline();
						}}
					>
						Décliner
					</button>
				</div>
			</form>
			{!busy && typeof viewer === "number" && images[viewer] && (
				<Gallery images={images} index={viewer} navigate={setViewer} dismiss={() => setViewer(undefined)} />
			)}
			{!busy && viewer === "compare" && images.length >= 2 && (
				<Comparison images={images} dismiss={() => setViewer(undefined)} />
			)}
		</>
	);
}
