import { defineFacet } from "@earendil-works/pi-roam/v1";
import { ChatBubbleIcon, Components, componentOf } from "@earendil-works/pi-roam/v1/web";
import { composerPart } from "@earendil-works/pi-roam/v1/web/transcript";
import { type AnnotationProps, VisualAnnotation } from "hermes-visualizations/contract.web";
import { ReviewBridge, useReview } from "./bridge.tsx";
import { annotationsPlugin } from "./plugin.ts";
import styles from "./review.module.css";

function Annotate({ host, media, subject, dark, beforeOpen }: AnnotationProps) {
	const open = useReview(host);
	if (!open) return null;
	return (
		<button
			data-annotate=""
			className={styles.annotate}
			type="button"
			onClick={() => {
				const el = media.current;
				if (!el) return;
				beforeOpen?.();
				open(el, subject, dark);
			}}
		>
			<ChatBubbleIcon />
			Annoter
		</button>
	);
}
export default defineFacet((_host, self) => {
	composerPart(self, { slot: "below", part: annotationsPlugin.id("image-comments"), component: ReviewBridge });
	self.contribute(Components, [componentOf(VisualAnnotation, Annotate)]);
});
