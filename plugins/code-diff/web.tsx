import { type CodeToken, CopyButton } from "@earendil-works/elanor-react";
import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import {
	type CodeColors,
	Components,
	codeLanguage,
	componentOf,
	useCodeColors,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { useFileLink } from "@earendil-works/pi-roam/v1/web/files";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { type Slot, targets } from "./blocks.ts";
import styles from "./code.module.css";
import type { FileRef } from "./files.ts";
import { messages } from "./messages.ts";
import { build, compare, type Line } from "./model.ts";
import { AnswerCodeBlocks, type CodeBlockProps } from "./slot.ts";

export default defineFacet((_host, self) => {
	self.contribute(Translations, messages.translations);
	self.contribute(Components, [componentOf(AnswerCodeBlocks, CodeBlocks)]);
});
function CodeBlocks(props: CodeBlockProps) {
	if (!/(?:`{3}|~{3})[ \t]*\w/.test(props.markdown)) return null;
	return <Portals {...props} />;
}
function Portals({ markdown, reservedLanguages }: CodeBlockProps) {
	const marker = useRef<HTMLSpanElement>(null);
	const [slots, setSlots] = useState<Slot[]>([]);
	useLayoutEffect(() => {
		const article = marker.current?.closest<HTMLElement>('article[data-transcript-answer="final"]');
		if (!article) return;
		try {
			setSlots(targets(markdown, article, reservedLanguages));
		} catch {
			setSlots([]);
		}
	}, [markdown, reservedLanguages]);
	return (
		<>
			<span ref={marker} hidden />
			{slots.map((slot) => createPortal(<Near slot={slot} />, slot.host, String(slot.index)))}
		</>
	);
}
function Near({ slot }: { slot: Slot }) {
	const [ready, setReady] = useState(false);
	useLayoutEffect(() => {
		const observer = new IntersectionObserver(
			(entries) => {
				if (entries.some((entry) => entry.isIntersecting)) {
					observer.disconnect();
					setReady(true);
				}
			},
			{ rootMargin: "500px" },
		);
		observer.observe(slot.host);
		if (slot.pair) observer.observe(slot.pair.hide[2]);
		return () => observer.disconnect();
	}, [slot]);
	return ready ? <Preview slot={slot} /> : null;
}
function prepare({ language, code, pair, files }: Slot) {
	const patch = /^(diff|patch)$/.test(language);
	const plain = !patch && !pair;
	try {
		const model = build(pair ? compare(code, pair.after) : code.split("\n"), plain);
		const file = files[0]?.path;
		const lang = !patch
			? language
			: files.length > 1
				? undefined
				: file
					? codeLanguage(file)
					: /\b(?:const|export|import|function|interface|let|async|log\.error)\b/.test(code)
						? "tsx"
						: undefined;
		return { ...model, plain, lang };
	} catch {
		return undefined;
	} // Leave the native sources in place if Wasm is unavailable.
}
function Preview({ slot }: { slot: Slot }) {
	const model = useMemo(() => prepare(slot), [slot]);
	return model ? <Frame slot={slot} model={model} /> : null;
}
function content(line: Line, tokens: readonly CodeToken[] | undefined) {
	if (tokens && tokens.map((token) => token.content).join("") !== line.text) return line.text;
	if (!tokens && !line.marks) return line.text;
	let offset = 0;
	const spans = [];
	for (const token of tokens ?? [{ content: line.text }]) {
		const end = offset + token.content.length;
		while (offset < end) {
			const start = offset;
			const range = line.marks?.find(([, b]) => b > start);
			const hit = range && range[0] <= start;
			offset = range ? Math.min(end, hit ? range[1] : range[0]) : end;
			spans.push(
				<span key={start} style={{ color: token.color }} className={hit ? styles.change : undefined}>
					{line.text.slice(start, offset)}
				</span>,
			);
		}
	}
	return spans;
}
function cell(
	t: ReturnType<typeof messages.in>,
	line: Line | undefined,
	colors: CodeColors,
	side: "left" | "right" | "both" | "plain",
) {
	if (!line) return <div className={styles.empty} />;
	const sign = line.kind === "add" ? "+" : line.kind === "del" ? "−" : "";
	return (
		<div className={styles.line} data-kind={line.kind} data-side={side}>
			<span className={styles.gutter} aria-hidden="true">
				{side === "left" || side === "both" ? <span>{line.left}</span> : null}
				{side !== "left" ? <span>{line.right}</span> : null}
				{side !== "plain" ? <b>{sign}</b> : null}
			</span>
			{sign && <span className={styles.sr}>{line.kind === "add" ? t("added") : t("removed")}</span>}
			<span className={styles.text}>{content(line, colors.lines[line.index - colors.from])}</span>
		</div>
	);
}
function Path({ file }: { file: FileRef }) {
	const open = useFileLink(file.path);
	const cut = Math.max(file.path.lastIndexOf("/"), file.path.lastIndexOf("\\")) + 1;
	const name = (
		<>
			<span>{file.path.slice(0, cut)}</span>
			<strong>{file.path.slice(cut)}</strong>
		</>
	);
	return open ? (
		<button
			className={styles.path}
			type="button"
			title={file.path}
			onClick={(event) => open(file.line, event.currentTarget)}
		>
			{name}
		</button>
	) : (
		<span className={styles.path} title={file.path}>
			{name}
		</span>
	);
}

type Mode = "unified" | "split" | "source";
function Frame({ model, slot }: { model: NonNullable<ReturnType<typeof prepare>>; slot: Slot }) {
	const { t } = useMessages(messages);
	const { pair, host, code } = slot;
	const { before, after, plain, lang, adds, dels } = model;
	const [wide, setWide] = useState(false);
	const [choice, choose] = useState<Mode>();
	const mode = plain ? "unified" : (choice ?? (wide ? "split" : "unified"));
	const left = useCodeColors(plain ? "" : before, plain ? undefined : lang, { from: 0, to: 600 });
	const right = useCodeColors(after, lang, { from: 0, to: 600 });
	useLayoutEffect(() => {
		if (plain) return;
		const observer = new ResizeObserver(([entry]) => setWide(entry.contentRect.width >= 670));
		observer.observe(host);
		return () => observer.disconnect();
	}, [host, plain]);
	useLayoutEffect(() => {
		if (!pair) return;
		for (const element of pair.hide) element.setAttribute("data-satochiche-paired", "");
		return () => {
			for (const element of pair.hide) element.removeAttribute("data-satochiche-paired");
		};
	}, [pair]);
	const split = mode === "split";
	const key = (line: Line) => `${line.left}:${line.right}`;
	return (
		<div
			className={styles.frame}
			dir="ltr"
			data-satochiche-code={plain ? "code" : pair ? "pair" : "diff"}
			data-view={mode}
		>
			<div className={styles.bar}>
				{slot.files.length > 0 && (
					<div className={styles.paths} data-diff-files="">
						{slot.files.map((file, i) => (
							<Path key={`${i}:${file.path}`} file={file} />
						))}
					</div>
				)}
				<span className={styles.title}>{lang?.toUpperCase() ?? "Diff"}</span>
				{!plain && (
					<>
						<span className={styles.count}>
							<b>+{adds}</b>
							<b>−{dels}</b>
						</span>
						<div className={styles.tabs}>
							<button type="button" aria-pressed={mode === "unified"} onClick={() => choose("unified")}>
								{t("unified")}
							</button>
							<button type="button" aria-pressed={split} onClick={() => choose("split")}>
								{t("split")}
							</button>
							<button type="button" aria-pressed={mode === "source"} onClick={() => choose("source")}>
								{t("source")}
							</button>
						</div>
					</>
				)}
				<CopyButton
					value={pair?.after ?? code}
					aria-label={t(pair ? "copyAfter" : plain ? "copyCode" : "copyDiff")}
				/>
			</div>
			{mode === "source" ? (
				<div className={styles.source}>
					{pair && (
						<div className={styles.names}>
							{t("before")} <CopyButton value={code} aria-label={t("copyBefore")} />
						</div>
					)}
					<div className={styles.raw}>{code}</div>
					{pair && (
						<>
							<div className={styles.names}>{t("after")}</div>
							<div className={styles.raw}>{pair.after}</div>
						</>
					)}
				</div>
			) : (
				<div className={styles.body}>
					{split && (
						<div className={styles.row}>
							<div className={styles.names}>{t("before")}</div>
							<div className={styles.names}>{t("after")}</div>
						</div>
					)}
					{split
						? model.split.map((row, i) =>
								row.meta ? (
									<div key={`m${i}:${row.meta.text}`} className={styles.meta}>
										{row.meta.text}
									</div>
								) : (
									<div key={`s${i}:${key(row.left ?? row.right!)}`} className={styles.row}>
										{cell(t, row.left, left, "left")}
										{cell(t, row.right, right, "right")}
									</div>
								),
							)
						: model.unified.map((line, i) => (
								<div key={`u${i}:${key(line)}`}>
									{line.kind === "meta" ? (
										<div className={styles.meta}>{line.text}</div>
									) : (
										cell(t, line, line.kind === "del" ? left : right, plain ? "plain" : "both")
									)}
								</div>
							))}
				</div>
			)}
		</div>
	);
}
