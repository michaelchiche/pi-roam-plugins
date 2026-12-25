import type { TableItem } from "@earendil-works/pi-roam/v1";
import { useRegistry } from "@earendil-works/pi-roam/v1/web";
import type { AnswerFootProps } from "@earendil-works/pi-roam/v1/web/transcript";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { hasVisuals, type Target, targets } from "./blocks.ts";
import { AnswerCodeBlocks } from "./code-slot.ts";
import { type Renderer, Renderers } from "./contract.web.ts";
import { Visual } from "./visual.tsx";

// AnswerFoot is the public hook for completed answers. A small portal per matching snippet
// preserves all Markdown, streaming, quotes, copying and built-in diagram handling. No global
// DOM observer, no rewriting or reparenting React-owned nodes. On unmount the source is back.
export function VisualAnswerFoot(props: AnswerFootProps) {
	const { BuiltIn, answer } = props;
	const renderers = useRegistry(Renderers);
	// Reserve the registry, not just successful previews: errors and over-limit blocks keep their native source.
	const reservedLanguages = useMemo(() => (renderers?.size ? new Set(renderers.keys()) : undefined), [renderers]);
	return (
		<>
			{renderers?.size && hasVisuals(answer.markdown, renderers) ? (
				<Slots renderers={renderers} key={answer.key} markdown={answer.markdown} />
			) : null}
			<AnswerCodeBlocks
				key={`code:${answer.key}`}
				markdown={answer.markdown}
				reservedLanguages={reservedLanguages}
			/>
			<BuiltIn {...props} />
		</>
	);
}

function Slots({ markdown, renderers }: { markdown: string; renderers: ReadonlyMap<string, TableItem<Renderer>> }) {
	const marker = useRef<HTMLSpanElement>(null);
	const [slots, setSlots] = useState<Target[]>([]);
	useLayoutEffect(() => {
		const article = marker.current?.closest<HTMLElement>('article[data-transcript-answer="final"]');
		if (!article) return;
		try {
			setSlots(targets(markdown, article, renderers));
		} catch {
			setSlots([]);
		}
	}, [markdown, renderers]);
	return (
		<>
			<span ref={marker} hidden />
			{slots.map((slot) => {
				const renderer = renderers.get(slot.language)?.value;
				return renderer
					? createPortal(
							<Visual host={slot.host} renderer={renderer} source={slot.source} />,
							slot.host,
							`${slot.index}:${slot.language}`,
						)
					: null;
			})}
		</>
	);
}
