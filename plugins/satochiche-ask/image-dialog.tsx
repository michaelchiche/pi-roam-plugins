import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { type KeyboardEventHandler, type ReactNode, useLayoutEffect, useRef } from "react";
import styles from "./image-dialog.module.css";
import { messages } from "./messages.ts";

export type ImageChoice = {
	label: string;
	src: string;
	alt: string;
	description?: string;
	recommendation?: string;
};

export function swipeDirection(dx: number, dy: number) {
	return Math.abs(dx) >= 44 && Math.abs(dx) > Math.abs(dy) * 1.5 ? (dx < 0 ? 1 : -1) : 0;
}

type Props = {
	label: string;
	galleryCaptionId?: string;
	dismiss: () => void;
	onKeyDown: KeyboardEventHandler<HTMLDialogElement>;
	toolbar: ReactNode;
	children: ReactNode;
};

// The native top layer escapes the Inbox pane and keeps the answer form inert.
export function ImageDialog({ label, galleryCaptionId, dismiss, onKeyDown, toolbar, children }: Props) {
	const { t } = useMessages(messages);
	const dialog = useRef<HTMLDialogElement>(null);
	useLayoutEffect(() => {
		const node = dialog.current;
		if (!node) return;
		const opener = document.activeElement;
		node.showModal();
		return () => {
			node.close();
			// Normally close() restores focus. Don't take it away if it has already moved elsewhere.
			if (
				opener instanceof HTMLElement &&
				(node.contains(document.activeElement) || document.activeElement === document.body)
			) {
				opener.focus({ preventScroll: true });
			}
		};
	}, []);
	return (
		<dialog
			ref={dialog}
			className={galleryCaptionId ? `${styles.dialog} ${styles.gallery}` : styles.dialog}
			aria-label={label}
			aria-describedby={galleryCaptionId}
			onClose={(event) => {
				if (!event.currentTarget.open) dismiss();
			}}
			onKeyDown={(event) => {
				// Escape belongs to the dialog, not the underlying request sheet.
				if (event.key !== "Escape") return onKeyDown(event);
				event.stopPropagation();
				if (galleryCaptionId && !event.nativeEvent.isComposing) {
					event.preventDefault();
					event.currentTarget.close();
				}
			}}
		>
			<div className={styles.bar}>
				{toolbar}
				<button type="button" aria-label={t("close")} onClick={() => dialog.current?.close()}>
					{galleryCaptionId && (
						<svg
							aria-hidden="true"
							viewBox="0 0 16 16"
							width="16"
							height="16"
							stroke="currentColor"
							strokeWidth="1.5"
							strokeLinecap="round"
						>
							<path d="M3 3l10 10M13 3 3 13" />
						</svg>
					)}
					<span>{t("close")}</span>
				</button>
			</div>
			{children}
		</dialog>
	);
}
