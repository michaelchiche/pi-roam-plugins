import { Switch } from "@earendil-works/elanor-react";
import { ThingKindsView, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { ModelProvider } from "@earendil-works/pi-roam/v1/providers";
import {
	AddThing,
	useHeld,
	useLinkHref,
	useLinks,
	useMessages,
	useRegistry,
	useThings,
	useWatch,
	useWorkspace,
} from "@earendil-works/pi-roam/v1/web";
import { HomeParts, type HomeTile } from "@earendil-works/pi-roam/v1/web/home";
import { firstOffered, ProviderMark, useSessionModels } from "@earendil-works/pi-roam/v1/web/providers";
import { useNearestDefaults } from "@earendil-works/pi-roam/v1/web/sessions";
import { useId, useState } from "react";
import styles from "./home.module.css";
import { messages } from "./messages.ts";

const settings = { kind: "app", app: CodingApp, piece: ["~settings"] } as const;

export function Sidebar({ pi, onClassic }: { pi: WorkspaceId; onClassic: () => void }) {
	const { t } = useMessages(messages);
	const links = useLinks();
	const listed = useThings(pi, { kind: ModelProvider, from: "here" });
	const providers = listed.kind === "ready" ? listed.rows.filter((row) => row.letIn && !row.hidden) : undefined;
	const offered = useSessionModels(pi, "new");
	const defaults = useNearestDefaults(pi);
	const models = offered.kind === "ready" ? offered.rows : undefined;
	const choice = defaults.kind === "ready" ? (defaults.defaults?.model ?? firstOffered(models)) : undefined;
	const selected = models
		?.find((row) => row.provider === choice?.provider)
		?.models.find((model) => model.model === choice?.model);
	const summary = choice && `${selected?.name ?? choice.model} · ${choice.thinking}`;
	const hint = useId();
	return (
		<aside className={styles.sidebar}>
			<section>
				<h2 className={styles.heading}>{t("providers")}</h2>
				{providers?.length ? (
					providers.map((provider) => {
						const count = models?.find((row) => row.provider === provider.thing)?.models.length;
						return (
							<a
								className={styles.row}
								key={provider.thing}
								data-home-source=""
								href={links.href({ kind: "thing", workspace: pi, thing: provider.thing }, settings)}
							>
								<span className={styles.mark}>
									<ProviderMark kind={provider.kind} name={provider.name} size="1rem" />
								</span>
								<span className={styles.name} title={provider.name}>
									{provider.name}
								</span>
								<span className={styles.time}>
									{count === undefined
										? offered.kind === "loading"
											? "…"
											: t("noModels")
										: t("models", count)}
								</span>
							</a>
						);
					})
				) : (
					<p className={styles.note}>
						{listed.kind === "loading" ? "…" : providers ? t("noProviders") : t("noModels")}
					</p>
				)}
			</section>
			<section>
				<h2 className={styles.heading}>{t("yourPi")}</h2>
				<AddProvider pi={pi} />
				{defaults.kind === "ready" && defaults.thing && (
					<a
						className={styles.row}
						data-home-choice=""
						href={links.href({ kind: "thing", workspace: pi, thing: defaults.thing }, settings)}
					>
						{t("defaults")}
						<span className={styles.value} title={summary ?? undefined}>
							{summary}
						</span>
					</a>
				)}
				<a
					className={styles.row}
					data-home-settings=""
					href={links.href({ kind: "workspace", workspace: pi }, settings)}
				>
					{t("settings")}
				</a>
				<Tour />
				<div className={styles.toggle}>
					<div>
						{t("useHome")}
						<Switch.Root
							aria-label={t("useHome")}
							aria-describedby={hint}
							checked
							onCheckedChange={onClassic}
							data-home-switch=""
						>
							<Switch.Thumb />
						</Switch.Root>
					</div>
					<p id={hint}>{t("hint")}</p>
				</div>
			</section>
		</aside>
	);
}

function AddProvider({ pi }: { pi: WorkspaceId }) {
	const { t } = useMessages(messages);
	const [open, setOpen] = useState(false);
	const root = useWorkspace(pi, []);
	const makes = useWatch(root.kind === "ready" ? root.held.can.present?.makes : undefined);
	const view = useHeld(ThingKindsView, {}, ["kinds"]);
	const kinds = view.kind === "ready" ? view.held.data.kinds : undefined;
	if (!makes?.some((kind) => kinds?.[kind]?.implements === ModelProvider.name)) return null;
	return (
		<>
			<button className={styles.row} data-home-add="" type="button" onClick={() => setOpen(true)}>
				{t("addProvider")}
			</button>
			{open && (
				<AddThing
					kind={ModelProvider}
					workspace={pi}
					onAdded={() => setOpen(false)}
					onClose={() => setOpen(false)}
				/>
			)}
		</>
	);
}

// Follow the native companion tile (usually the tour), including its own visibility rules and destination.
function Tour() {
	const parts = useRegistry(HomeParts);
	const [tile, setTile] = useState<HomeTile | null>(null);
	const href = useLinkHref();
	const Way = Array.from(parts?.values() ?? []).find(({ value }) => value.slot === "tile")?.value.component;
	if (!Way) return null;
	return (
		<>
			<Way onTile={setTile} />
			{tile && (
				<a className={styles.row} data-home-tour="" href={href(tile.path)}>
					{tile.title}
				</a>
			)}
		</>
	);
}
