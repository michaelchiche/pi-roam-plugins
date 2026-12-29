import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { memo, type ReactNode, useId, useState } from "react";
import { type DiffLine, diff } from "./diff.ts";
import styles from "./excerpt.module.css";
import { messages } from "./messages.ts";

type Example = { kind: "code" | "text"; before: string; after: string };

function fragments({ text, marks }: DiffLine) {
	if (!marks.length) return text;
	const parts: ReactNode[] = [];
	let cursor = 0;
	for (const { start, end } of marks) {
		parts.push(text.slice(cursor, start), <mark key={start}>{text.slice(start, end)}</mark>);
		cursor = end;
	}
	parts.push(text.slice(cursor));
	return parts;
}

// Editing an answer shouldn't redo the diff. The gutter isn't part of the selectable text.
const Differences = memo(function Differences({ kind, before, after }: Example) {
	const { t } = useMessages(messages);
	const Content = kind === "code" ? "code" : "p";
	return (
		<Content className={styles.diff}>
			{diff(before, after).map((line) => {
				const Row = line.change === "added" ? "ins" : line.change === "removed" ? "del" : "span";
				return (
					<Row key={`${line.change}-${line.number}`} className={styles.line}>
						{line.change !== "context" && <span className={styles.sr}>{t(line.change)} </span>}
						<span>{fragments(line)}</span>
					</Row>
				);
			})}
		</Content>
	);
});

// Allow keyboard scrolling in narrow panes without making short examples tab stops.
function keyboardScroll(body: HTMLElement | null) {
	if (!body || typeof ResizeObserver === "undefined") return;
	const observer = new ResizeObserver(() => {
		if (body.scrollHeight > body.clientHeight) body.tabIndex = 0;
		else body.removeAttribute("tabindex");
	});
	observer.observe(body);
	return () => observer.disconnect();
}

export function Excerpt({ example }: { example: Example }) {
	const { t } = useMessages(messages);
	const [full, setFull] = useState(false);
	const id = useId();
	const mode = full ? "beforeAfter" : "differences";
	return (
		<div className={styles.excerpt}>
			<div className={styles.modes}>
				<button type="button" aria-pressed={!full} aria-controls={id} onClick={() => setFull(false)}>
					{t("differences")}
				</button>
				<button type="button" aria-pressed={full} aria-controls={id} onClick={() => setFull(true)}>
					{t("beforeAfter")}
				</button>
			</div>
			<section key={mode} ref={keyboardScroll} className={styles.body} id={id} aria-label={t(mode)}>
				{full ? (
					(["before", "after"] as const).map((side) => (
						<figure key={side}>
							<figcaption>{t(side)}</figcaption>
							{example.kind === "code" ? (
								<pre>
									<code>{example[side]}</code>
								</pre>
							) : (
								<p>{example[side]}</p>
							)}
						</figure>
					))
				) : (
					<Differences {...example} />
				)}
			</section>
		</div>
	);
}
