import { Button } from "@earendil-works/elanor-react";
import { ErrorLine, useAction, useHeld, useMe } from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import { FigmaAuth } from "./contract.ts";
import styles from "./settings.module.css";

const PARAMS = {} as const;
const READS = ["signedIn", "status", "authorizationUrl", "error", "clientName"] as const;

export function FigmaSettingsSection() {
	const me = useMe();
	if (!me) return <p>Chargement…</p>;
	if (me.kind !== "person" || !me.owner)
		return <p>Seul un propriétaire de Pi peut gérer la connexion Figma partagée.</p>;
	return <OwnerSettings />;
}

function OwnerSettings() {
	const hold = useHeld(FigmaAuth, PARAMS, READS);
	const held = hold.kind === "ready" ? hold.held : undefined;
	const action = useAction(held);
	if (hold.kind === "failed") return <ErrorLine text={hold.error} />;
	if (!held) return <p>Chargement…</p>;
	const { data, plain } = held;
	const pending = data.status === "pending";
	return (
		<div className={styles.section} data-testid="figma-mcp-settings">
			<p className={styles.intro}>
				Le compte Figma est partagé par les projets de ce Pi. Les jetons restent dans le coffre de Pi.
			</p>
			<output className={styles.status}>
				{pending ? "Autorisation Figma en attente" : data.signedIn ? "Connecté à Figma" : "Non connecté"}
			</output>
			<div className={styles.row}>
				<Button
					type="button"
					hierarchy={pending ? "secondary" : "primary"}
					disabled={action.pending}
					onClick={() => void action.run((ctx) => plain.start({}, ctx))}
				>
					{pending ? "Relancer la connexion" : data.signedIn ? "Changer de compte" : "Se connecter à Figma"}
				</Button>
				{(data.signedIn || pending) && (
					<Button
						type="button"
						hierarchy="secondary"
						disabled={action.pending}
						onClick={() => void action.run((ctx) => plain.logout({}, ctx))}
					>
						{data.signedIn ? "Déconnecter" : "Annuler"}
					</Button>
				)}
			</div>
			{pending && data.authorizationUrl && (
				<>
					<a className={styles.link} href={data.authorizationUrl} target="_blank" rel="noreferrer">
						Autoriser {data.clientName} sur Figma
					</a>
					<ReturnAddress
						key={data.authorizationUrl}
						busy={action.pending}
						onConfirm={(redirectUrl) => void action.run((ctx) => plain.complete({ redirectUrl }, ctx))}
					/>
				</>
			)}
			<ErrorLine text={data.error || action.error} />
		</div>
	);
}

// The field belongs to one authorization attempt. Erase it on submit, timeout or replacement.
function ReturnAddress({ busy, onConfirm }: { busy: boolean; onConfirm: (url: string) => void }) {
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
			<p className={styles.help}>
				Si la page locale ne s’ouvre pas après l’autorisation, colle son adresse complète ici. Ne la partage pas
				dans la discussion.
			</p>
			<label>
				Adresse de retour Figma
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
				Valider l’adresse
			</Button>
		</form>
	);
}
