import { Button } from "@earendil-works/elanor-react";
import { ErrorLine, useAction, useHeld, useMe, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import { FigmaAuth } from "./contract.ts";
import { messages } from "./messages.ts";
import styles from "./settings.module.css";

const PARAMS = {} as const;
const READS = ["signedIn", "status", "authorizationUrl", "error", "clientName"] as const;

export function FigmaSettingsSection() {
	const { t } = useMessages(messages);
	const me = useMe();
	if (!me) return <p>{t("loading")}</p>;
	if (me.kind !== "person" || !me.owner) return <p>{t("ownerOnly")}</p>;
	return <OwnerSettings />;
}

function OwnerSettings() {
	const { t, locale } = useMessages(messages);
	const language = locale?.split("-")[0] === "fr" ? "fr" : "en";
	const hold = useHeld(FigmaAuth, PARAMS, READS);
	const held = hold.kind === "ready" ? hold.held : undefined;
	const action = useAction(held);
	if (hold.kind === "failed") return <ErrorLine text={hold.error} />;
	if (!held) return <p>{t("loading")}</p>;
	const { data, plain } = held;
	const pending = data.status === "pending";
	return (
		<div className={styles.section} data-testid="figma-mcp-settings">
			<p className={styles.intro}>{t("intro")}</p>
			<output className={styles.status}>
				{pending ? t("pending") : data.signedIn ? t("signedIn") : t("signedOut")}
			</output>
			<div className={styles.row}>
				<Button
					type="button"
					hierarchy={pending ? "secondary" : "primary"}
					disabled={action.pending}
					onClick={() => void action.run((ctx) => plain.start({ language }, ctx))}
				>
					{pending ? t("restart") : data.signedIn ? t("switchAccount") : t("connect")}
				</Button>
				{(data.signedIn || pending) && (
					<Button
						type="button"
						hierarchy="secondary"
						disabled={action.pending}
						onClick={() => void action.run((ctx) => plain.logout({}, ctx))}
					>
						{data.signedIn ? t("disconnect") : t("cancel")}
					</Button>
				)}
			</div>
			{pending && data.authorizationUrl && (
				<>
					<a className={styles.link} href={data.authorizationUrl} target="_blank" rel="noreferrer">
						{t("authorize", data.clientName)}
					</a>
					<ReturnAddress
						key={data.authorizationUrl}
						busy={action.pending}
						onConfirm={(redirectUrl) => void action.run((ctx) => plain.complete({ redirectUrl }, ctx))}
					/>
				</>
			)}
			<ErrorLine text={data.error ? t.render(data.error) : action.error} />
		</div>
	);
}

// The field belongs to one authorization attempt. Erase it on submit, timeout or replacement.
function ReturnAddress({ busy, onConfirm }: { busy: boolean; onConfirm: (url: string) => void }) {
	const { t } = useMessages(messages);
	const [url, setUrl] = useState("");
	return (
		<form
			className={styles.section}
			onSubmit={(event) => {
				event.preventDefault();
				if (busy || !url.trim()) return;
				onConfirm(url.trim());
				setUrl("");
			}}
		>
			<p className={styles.help}>{t("help")}</p>
			<label>
				{t("returnUrl")}
				<input
					className={styles.input}
					type="password"
					autoComplete="off"
					spellCheck={false}
					value={url}
					onChange={(event) => setUrl(event.target.value)}
				/>
			</label>
			<Button type="submit" disabled={busy || !url.trim()}>
				{t("confirm")}
			</Button>
		</form>
	);
}
