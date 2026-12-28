import type { Static } from "@earendil-works/pi-roam/v1";
import type { RequestFormProps } from "@earendil-works/pi-roam/v1/web";
import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { useId, useLayoutEffect, useRef, useState } from "react";
import styles from "./ask-form.module.css";
import { Comparison } from "./comparison.tsx";
import type { ChoiceAnswer, ChoiceInput } from "./contract.ts";
import { Gallery } from "./gallery.tsx";
import { messages } from "./messages.ts";

export type AskProps = RequestFormProps<Static<typeof ChoiceInput>, Static<typeof ChoiceAnswer>>;

type Editor = { label?: string; note: string };

// A request for alternatives replaces, rather than augments, any checked or typed answer.
function compose(
	t: ReturnType<typeof messages.in>,
	editor: Editor | undefined,
	selected: string[],
	free: string,
): Static<typeof ChoiceAnswer> {
	if (!editor) return { text: [...selected, free.trim()].filter(Boolean).join("\n") };
	const note = editor.note.trim();
	if (editor.label) return { text: note ? t("qualified", editor.label, note) : "" };
	return { text: [t("suggestReply"), note].filter(Boolean).join("\n"), alternatives: true };
}

type Option = AskProps["input"]["options"][number];
type Example = NonNullable<Option["comparison"]>;
type ImagePair = Extract<Example, { kind: "image" }>;

// Keep inspection separate from the one-click vote, including for keyboard users.
function Preview({ image, action, open }: { image: NonNullable<Option["image"]>; action: string; open: () => void }) {
	const { t } = useMessages(messages);
	const [broken, setBroken] = useState(false);
	if (broken) return <p className={styles.unavailable}>{t("unavailable", image.alt)}</p>;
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

// The two sides illustrate one choice. Neither side is itself an answer.
function BeforeAfter({
	label,
	example,
	compare,
}: {
	label: string;
	example: Example;
	compare: (pair: ImagePair) => void;
}) {
	const { t } = useMessages(messages);
	return (
		<div className={styles.pair}>
			{(["before", "after"] as const).map((side) => (
				<figure key={side}>
					<figcaption>{t(side)}</figcaption>
					{example.kind === "image" ? (
						<Preview
							key={example[side].src}
							image={example[side]}
							action={`${t("compareOption", label)}. ${t(side)}`}
							open={() => compare(example)}
						/>
					) : example.kind === "code" ? (
						<pre>
							<code>{example[side]}</code>
						</pre>
					) : (
						<p>{example[side]}</p>
					)}
				</figure>
			))}
		</div>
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
	const { t } = useMessages(messages);
	const field = useId();
	const [editor, setEditor] = useState<Editor>();
	const [viewer, setViewer] = useState<number | "compare" | ImagePair>();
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
				{t("reply")} <strong>{mine.text}</strong>
			</p>
		) : null;

	const busy = refreshing || pending || !canAnswer;
	const options = input.options;
	const images = options.flatMap(({ label, image }) => (image ? [{ label, ...image }] : []));
	const illustrated = images.length > 0 || options.some(({ comparison }) => comparison?.kind === "image");
	const hasExamples = illustrated || options.some(({ comparison }) => comparison);
	const multi = input.multi && options.length > 0;
	const free = draft?.text ?? "";
	const selected = multi
		? options.filter((option) => chosen.includes(option.label)).map((option) => option.label)
		: [];
	const reply = compose(t, editor, selected, free);
	const placeholder = editor
		? editor.label
			? t("notePlaceholder")
			: t("reason")
		: selected.length
			? t("addNotePlaceholder")
			: options.length
				? t("otherPlaceholder")
				: t("replyPlaceholder");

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
							{illustrated ? (multi ? t("multiImages") : t("singleImages")) : multi ? t("multi") : t("single")}
						</legend>
						<div className={hasExamples ? styles.gallery : undefined}>
							{options.map(({ label, description, image, comparison, recommendation }) => {
								const words = (
									<span className={styles.words} key={label}>
										<strong className={styles.title}>
											{label}
											{recommendation && <span className={styles.badge}>{t("recommended")}</span>}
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
											title={t("addNote")}
											aria-label={t("noteAction", label)}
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
											<span>{t("shortNote")}</span>
										</button>
									</div>
								);
								if (comparison) {
									return (
										<fieldset className={styles.change} key={label} aria-label={label}>
											{control}
											<BeforeAfter label={label} example={comparison} compare={setViewer} />
										</fieldset>
									);
								}
								return image ? (
									<div className={styles.illustrated} key={label}>
										<Preview
											image={image}
											action={t("preview", label)}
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
								{t("compare")}
							</button>
						)}
					</fieldset>
				)}
				{editor && !refreshing && (
					<div className={styles.actions}>
						<label htmlFor={field}>
							{editor.label ? (
								<>
									{t("noteFor")} <strong>{editor.label}</strong>
								</>
							) : (
								t("alternativesTitle")
							)}
						</label>
						<button className={styles.decline} type="button" disabled={busy} onClick={cancel}>
							{t("cancel")}
						</button>
					</div>
				)}
				<div className={styles.row}>
					{(!editor || refreshing) && (
						<label className={styles.sr} htmlFor={field}>
							{selected.length ? t("addNote") : options.length ? t("other") : t("yourReply")}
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
						{pending ? t("sending") : editor && !editor.label ? t("request") : multi ? t("confirm") : t("send")}
					</button>
				</div>
				{failed && !refreshing && (
					<p className={styles.error} role="alert">
						{t("failed")}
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
							{t("suggest")}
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
						{t("decline")}
					</button>
				</div>
			</form>
			{!busy && typeof viewer === "number" && images[viewer] && (
				<Gallery images={images} index={viewer} navigate={setViewer} dismiss={() => setViewer(undefined)} />
			)}
			{!busy && viewer === "compare" && images.length >= 2 && (
				<Comparison images={images} dismiss={() => setViewer(undefined)} />
			)}
			{!busy && typeof viewer === "object" && (
				<Comparison
					images={[
						{ label: t("before"), ...viewer.before },
						{ label: t("after"), ...viewer.after },
					]}
					dismiss={() => setViewer(undefined)}
				/>
			)}
		</>
	);
}
