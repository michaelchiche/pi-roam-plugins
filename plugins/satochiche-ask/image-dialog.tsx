import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { type KeyboardEventHandler, type ReactNode, useLayoutEffect, useRef } from "react";
import styles from "./image-dialog.module.css";
import { messages } from "./messages.ts";

export type ImageChoice = { label: string; src: string; alt: string };

type Props = {
	label: string;
	dismiss: () => void;
	onKeyDown: KeyboardEventHandler<HTMLDialogElement>;
	toolbar: ReactNode;
	children: ReactNode;
};

// The native top layer escapes the Inbox pane and keeps the answer form inert.
export function ImageDialog({ label, dismiss, onKeyDown, toolbar, children }: Props) {
	const { t } = useMessages(messages);
	const dialog = useRef<HTMLDialogElement>(null);
	useLayoutEffect(() => {
		const node = dialog.current;
		node?.showModal();
		return () => node?.close();
	}, []);
	return (
		<dialog
			ref={dialog}
			className={styles.dialog}
			aria-label={label}
			onClose={(event) => {
				if (!event.currentTarget.open) dismiss();
			}}
			onKeyDown={(event) => {
				// Escape belongs to the dialog, not the underlying request sheet.
				if (event.key === "Escape") event.stopPropagation();
				else onKeyDown(event);
			}}
		>
			<div className={styles.bar}>
				{toolbar}
				<button type="button" onClick={() => dialog.current?.close()}>
					{t("close")}
				</button>
			</div>
			{children}
		</dialog>
	);
}
