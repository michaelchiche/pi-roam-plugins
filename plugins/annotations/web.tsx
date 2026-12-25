import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { ChatBubbleIcon, Components, componentOf, useMessages } from "@earendil-works/pi-roam/v1/web";
import { composerPart } from "@earendil-works/pi-roam/v1/web/transcript";
import { type AnnotationProps, VisualAnnotation } from "satochiche-visualizations/contract.web";
import { ReviewBridge, useReview } from "./bridge.tsx";
import { messages } from "./messages.ts";
import { annotationsPlugin } from "./plugin.ts";
import styles from "./review.module.css";

function Annotate({ host, media, subject, dark, beforeOpen }: AnnotationProps) {
	const { t } = useMessages(messages);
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
			{t("annotate")}
		</button>
	);
}
export default defineFacet((_host, self) => {
	self.contribute(Translations, messages.translations);
	composerPart(self, { slot: "below", part: annotationsPlugin.id("image-comments"), component: ReviewBridge });
	self.contribute(Components, [componentOf(VisualAnnotation, Annotate)]);
});
