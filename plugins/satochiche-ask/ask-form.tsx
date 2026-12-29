import type { Static } from "@earendil-works/pi-roam/v1";
import { plugin, type RequestFormProps, useMessages, usePageSlot } from "@earendil-works/pi-roam/v1/web";
import { useId, useLayoutEffect, useRef, useState } from "react";
import styles from "./ask-form.module.css";
import { Comparison } from "./comparison.tsx";
import type { ChoiceAnswer, ChoiceInput } from "./contract.ts";
import { Excerpt } from "./excerpt.tsx";
import { Gallery } from "./gallery.tsx";
import { messages } from "./messages.ts";
import { askPlugin } from "./plugin.ts";
import { compose, type Draft, initialDraft } from "./reply.ts";

export type AskProps = RequestFormProps<Static<typeof ChoiceInput>, Static<typeof ChoiceAnswer>>;
type Option = AskProps["input"]["options"][number];
type ImagePair = Extract<NonNullable<Option["comparison"]>, { kind: "image" }>;

// The SDK's draft follows one visit only. One non-stored slot per request follows
// the signed-in page across visits and remounts, without writing notes to disk.
const drafts = plugin(askPlugin.name).pageSlot<Draft | undefined>("drafts", { initial: undefined });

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
			onClick={(event) => {
				event.currentTarget.focus({ preventScroll: true });
				open();
			}}
		>
			<img src={image.src} alt={image.alt} decoding="async" onError={() => setBroken(true)} />
		</button>
	);
}

function Questions({ items }: { items: NonNullable<Option["questions"]> }) {
	const [index, show] = useState<number>();
	const id = useId();
	return (
		<div className={styles.explanation}>
			<div className={styles.questions}>
				{items.map(({ question, answer }, i) => (
					<button
						type="button"
						key={`${question}\n${answer}`}
						aria-expanded={index === i}
						aria-controls={id}
						onClick={() => show(index === i ? undefined : i)}
					>
						{question}
						<svg
							width="13"
							height="13"
							viewBox="0 0 16 16"
							fill="none"
							stroke="currentColor"
							strokeWidth="1.55"
							aria-hidden="true"
						>
							<path d="m3 6 5 5 5-5" />
						</svg>
					</button>
				))}
			</div>
			<p id={id} hidden={index === undefined} aria-live="polite">
				{index !== undefined && items[index]?.answer}
			</p>
		</div>
	);
}

function Choice({
	option,
	group,
	multi,
	checked,
	other,
	pick,
	preview,
	compare,
}: {
	option: Option;
	group: string;
	multi: boolean;
	checked: boolean;
	other?: boolean;
	pick: () => void;
	preview: () => void;
	compare: (pair: ImagePair) => void;
}) {
	const { t } = useMessages(messages);
	const { label, description, recommendation, image, comparison, questions } = option;
	const id = useId();
	const details = [description && `${id}-desc`, recommendation && `${id}-why`].filter(Boolean).join(" ");
	const grouped = !!(comparison || questions);
	return (
		<div className={styles.card} data-ask-card="" {...(grouped ? { role: "group", "aria-labelledby": id } : {})}>
			<div className={image ? styles.illustrated : undefined}>
				<label className={styles.pick}>
					<input
						type={multi ? "checkbox" : "radio"}
						name={group}
						value={label}
						data-ask-option={other ? undefined : ""}
						data-ask-other={other ? "" : undefined}
						checked={checked}
						aria-labelledby={id}
						aria-describedby={details || undefined}
						onChange={pick}
					/>
					<span>
						<strong id={id}>{label}</strong>
						{description && (
							<span id={`${id}-desc`} className={styles.description}>
								{description}
							</span>
						)}
						{recommendation && (
							<span id={`${id}-why`} className={styles.reason}>
								<svg
									aria-hidden="true"
									width="16"
									height="16"
									viewBox="0 0 20 20"
									fill="none"
									stroke="currentColor"
									strokeWidth="1.6"
									strokeLinecap="round"
								>
									<path d="M8 16h4m-3 2h2m-3-4c0-3-4-3-4-7a6 6 0 0 1 12 0c0 4-4 4-4 7Z" />
								</svg>
								<span>
									<strong>{t("recommended")}</strong>
									{t("separator")}
									<span>{recommendation}</span>
								</span>
							</span>
						)}
					</span>
				</label>
				{image && <Preview image={image} action={t("preview", label)} open={preview} />}
			</div>
			{comparison &&
				(comparison.kind === "image" ? (
					<div className={styles.pair}>
						{(["before", "after"] as const).map((side) => (
							<figure key={side}>
								<figcaption>{t(side)}</figcaption>
								<Preview
									image={comparison[side]}
									action={`${t("compareOption", label)}. ${t(side)}`}
									open={() => compare(comparison)}
								/>
							</figure>
						))}
					</div>
				) : (
					<Excerpt example={comparison} />
				))}
			{questions?.length ? <Questions items={questions} /> : null}
		</div>
	);
}

// Roam supplies the question, context and status above both forms.
export function AskForm({
	request,
	input,
	status,
	canAnswer,
	refreshing,
	pending,
	failed,
	mine,
	draft: previous,
	answer,
	decline,
}: AskProps) {
	const { t } = useMessages(messages);
	const id = useId();
	const [saved, save] = usePageSlot(drafts, request);
	const draft = saved ?? initialDraft(input, previous);
	const update = (patch: Partial<Draft>) => save({ ...draft, ...patch });
	const [viewer, setViewer] = useState<number | "compare" | ImagePair>();
	const field = useRef<HTMLTextAreaElement>(null);
	const addNote = useRef<HTMLButtonElement>(null);
	const suggest = useRef<HTMLButtonElement>(null);
	const focus = useRef<"field" | "note" | "suggest" | null>(null);
	const closed = !refreshing && (status !== "open" || !canAnswer);
	useLayoutEffect(() => {
		if (closed && saved) save(undefined);
	}, [closed, saved, save]);
	useLayoutEffect(() => {
		if (focus.current) {
			const target = focus.current === "field" ? field : focus.current === "note" ? addNote : suggest;
			target.current?.focus();
			focus.current = null;
		}
	});
	if (closed)
		return mine ? (
			<p className={styles.answer}>
				{t("reply")} <strong>{mine.text}</strong>
			</p>
		) : null;
	const busy = refreshing || pending || !canAnswer;
	const { options } = input;
	const images = options.flatMap(({ label, image, description, recommendation }) =>
		image ? [{ label, ...image, description, recommendation }] : [],
	);
	const illustrated = images.length > 0 || options.some(({ comparison }) => comparison?.kind === "image");
	const multi = !!input.multi && options.length > 0;
	const { selected, custom, notes, free, alternatives, editing, review } = draft;
	const first = selected[0];
	const current = options.findIndex((option) => option.label === first);
	const value = alternatives ? draft.reason : multi || custom ? free : (notes[current] ?? "");
	const showEditor = alternatives || multi || custom || editing || !!value;
	const reply = compose(t, draft, value, multi);
	const needsChoice = !alternatives && !custom && !selected.length;
	const pick = (label: string) => {
		const next = multi
			? options
					.map((option) => option.label)
					.filter((item) => (item === label ? !selected.includes(item) : selected.includes(item)))
			: [label];
		update({ selected: next, custom: false, editing: false });
	};
	const cancel = () => {
		focus.current = "suggest";
		update({ alternatives: false });
	};
	return (
		<>
			<form
				className={styles.form}
				aria-busy={busy}
				onSubmit={(event) => {
					event.preventDefault();
					if (!busy && reply) void answer(reply);
				}}
				onKeyDown={(event) => {
					if (busy || event.nativeEvent.isComposing) return;
					if (event.key === "Escape" && (alternatives || (editing && !value))) {
						event.stopPropagation();
						event.preventDefault();
						if (alternatives) cancel();
						else {
							focus.current = "note";
							update({ editing: false });
						}
					} else if (event.key === "Enter" && event.target instanceof HTMLInputElement) {
						// A radio is a selection, never an implicit form submit.
						event.preventDefault();
					}
				}}
			>
				{options.length > 0 && (
					<fieldset
						className={styles.options}
						disabled={busy || alternatives}
						hidden={refreshing}
						aria-labelledby={`${id}-hint`}
					>
						<div className={styles.hint}>
							<span id={`${id}-hint`}>
								{illustrated
									? multi
										? t("multiImages")
										: t("singleImages")
									: multi
										? t("multi")
										: t("single")}
							</span>
							{images.length >= 2 && (
								<button
									type="button"
									className={styles.link}
									aria-haspopup="dialog"
									onClick={(event) => {
										event.currentTarget.focus({ preventScroll: true });
										setViewer("compare");
									}}
								>
									{t("compare")}
								</button>
							)}
						</div>
						<div className={styles.list} data-ask-list="">
							{options.map((option) => (
								<Choice
									option={option}
									key={option.label}
									multi={multi}
									group={id}
									checked={selected.includes(option.label)}
									pick={() => pick(option.label)}
									preview={() => setViewer(images.findIndex((item) => item.label === option.label))}
									compare={setViewer}
								/>
							))}
							{!multi && (
								<Choice
									option={{ label: t("other") }}
									other
									group={id}
									checked={custom}
									multi={false}
									pick={() => update({ custom: true, selected: [], editing: false })}
									preview={() => {}}
									compare={setViewer}
								/>
							)}
						</div>
					</fieldset>
				)}
				{showEditor && (
					<div className={styles.editor}>
						<div className={styles.row}>
							<label htmlFor={`${id}-field`}>
								{alternatives
									? t("alternativesTitle")
									: custom
										? options.length
											? t("other")
											: t("yourReply")
										: t("optionalNote")}
							</label>
							{alternatives && (
								<button type="button" className={styles.quiet} disabled={busy} onClick={cancel}>
									{t("cancel")}
								</button>
							)}
						</div>
						{alternatives && <p>{t("alternativesHelp")}</p>}
						<textarea
							ref={field}
							id={`${id}-field`}
							className={styles.free}
							rows={1}
							maxLength={4000}
							value={value}
							disabled={pending}
							readOnly={refreshing}
							placeholder={alternatives ? t("reason") : custom ? t("replyPlaceholder") : t("addNotePlaceholder")}
							onKeyDown={(event) => {
								if (
									!event.nativeEvent.isComposing &&
									event.key === "Enter" &&
									(event.ctrlKey || event.metaKey)
								) {
									event.preventDefault();
									event.stopPropagation();
									event.currentTarget.form?.requestSubmit();
								}
							}}
							onChange={(event) => {
								const text = event.currentTarget.value;
								update(
									alternatives
										? { reason: text }
										: multi || custom
											? { free: text }
											: { notes: { ...notes, [current]: text }, editing: true },
								);
							}}
						/>
					</div>
				)}
				{multi && needsChoice && (
					<p id={`${id}-required`} className={styles.instruction}>
						{t("required")}
					</p>
				)}
				<div className={styles.summary}>
					{!alternatives &&
						(multi ? (
							<button
								type="button"
								className={styles.link}
								disabled={busy}
								aria-expanded={review}
								aria-controls={`${id}-review`}
								data-ask-review=""
								onClick={() => update({ review: !review })}
							>
								{review ? t("hideReview") : t("showReview")}
							</button>
						) : (
							options.length > 0 && (
								<>
									<span className={styles.selection} id={`${id}-required`} aria-live="polite">
										{custom ? t("custom") : first ? <strong>{first}</strong> : t("none")}
									</span>
									{first && !showEditor && (
										<button
											ref={addNote}
											type="button"
											data-ask-note=""
											className={styles.link}
											disabled={busy}
											aria-label={t("noteAction", first)}
											onClick={() => {
												focus.current = "field";
												update({ editing: true });
											}}
										>
											<svg
												width="16"
												height="16"
												viewBox="0 0 20 20"
												stroke="currentColor"
												fill="none"
												strokeWidth="1.6"
												aria-hidden="true"
											>
												<path d="m3 13 10-10 4 4L7 17l-5 1Z M11 5l4 4" />
											</svg>
											{t("shortNote")}
										</button>
									)}
								</>
							)
						))}
					<button
						className={styles.submit}
						type="submit"
						disabled={busy || !reply}
						aria-describedby={needsChoice ? `${id}-required` : undefined}
					>
						{pending
							? t("sending")
							: alternatives
								? t("request")
								: !options.length
									? t("send")
									: multi && selected.length
										? `${t("confirm")} · ${t("count", selected.length)}`
										: t("confirm")}
					</button>
				</div>
				{multi && !alternatives && (
					<dl className={styles.review} id={`${id}-review`} hidden={!review} aria-live="polite">
						<dt>{t("selection")}</dt>
						<dd>{selected.join(" · ") || t("none")}</dd>
						{value.trim() && (
							<>
								<dt>{selected.length ? t("precision") : t("draftNote")}</dt>
								<dd>{value.trim()}</dd>
							</>
						)}
					</dl>
				)}
				{failed && !refreshing && (
					<p className={styles.error} role="alert">
						{t("failed")}
					</p>
				)}
				{!alternatives && (
					<div className={styles.row}>
						{options.length > 0 && !refreshing && (
							<button
								ref={suggest}
								type="button"
								className={styles.link}
								disabled={busy}
								onClick={() => {
									focus.current = "field";
									update({ alternatives: true });
								}}
							>
								{t("suggest")}
							</button>
						)}
						<button
							type="button"
							className={styles.quiet}
							disabled={busy}
							onClick={() => {
								if (!busy) void decline();
							}}
						>
							{t("decline")}
						</button>
					</div>
				)}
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
