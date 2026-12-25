import { SearchableDropdown } from "@earendil-works/elanor-react";
import { arr, str } from "@earendil-works/pi-roam/v1";
import { plugin, useMessages, usePageSlot } from "@earendil-works/pi-roam/v1/web";
import { type KeyboardEvent, memo, useCallback, useLayoutEffect, useMemo, useRef } from "react";
import { partition, toggle } from "./favorites.ts";
import { favoritesPlugin } from "./plugin.ts";
import css from "./stars.module.css";
import type { ListedModel, ModelGroup } from "./vendor/model-list.ts";
import styles from "./vendor/model-picker.module.css";

export const labels = favoritesPlugin.messages({
	en: {
		heading: "Favorites",
		add: (name: string) => `Add ${name} to favorites`,
		remove: (name: string) => `Remove ${name} from favorites`,
	},
	fr: {
		heading: "Favoris",
		add: (name: string) => `Ajouter ${name} aux favoris`,
		remove: (name: string) => `Retirer ${name} des favoris`,
	},
});
const favorites = plugin(favoritesPlugin.name).pageSlot<string[]>("models", {
	initial: [],
	stored: { version: 1, schema: arr(str()) },
});
export function useFavorites(groups: readonly ModelGroup[]) {
	const [keys, setKeys] = usePageSlot(favorites);
	const list = useMemo(() => partition(groups, keys), [groups, keys]);
	const change = useCallback((key: string) => setKeys((before) => toggle(before, key)), [setKeys]);
	return { ...list, change };
}

// The list keeps focus in its search box. Don't add a Tab stop for every model.
export function starShortcut(event: KeyboardEvent<HTMLInputElement>) {
	if (!event.altKey || event.key !== "Enter" || event.nativeEvent.isComposing) return;
	const id = event.currentTarget.getAttribute("aria-activedescendant");
	const star = id && document.getElementById(id)?.parentElement?.querySelector<HTMLButtonElement>("[data-model-star]");
	if (!star) return;
	event.preventDefault();
	event.stopPropagation();
	if (!event.repeat) star.click();
}

type Favorites = ReturnType<typeof useFavorites>;
export function ModelOptions({
	list,
	found,
	searching,
	label,
}: {
	list: Favorites;
	found: readonly ListedModel[];
	searching: boolean;
	label: string;
}) {
	const { t } = useMessages(labels);
	const ref = useRef<HTMLDivElement>(null);
	const hasPinned = list.pinned.length > 0 && !searching;
	// Base UI normally scrolls to the current model, which may be many screens below favorites.
	useLayoutEffect(() => {
		if (!hasPinned) return;
		const frame = requestAnimationFrame(() => {
			if (ref.current) ref.current.scrollTop = 0;
		});
		return () => cancelAnimationFrame(frame);
	}, [hasPinned]);
	const row = (model: ListedModel) => (
		<ModelRow key={model.key} model={model} pinned={list.wanted.has(model.key)} change={list.change} />
	);
	return (
		<SearchableDropdown.List ref={ref} aria-label={label}>
			{hasPinned && (
				<SearchableDropdown.Group data-model-favorites="">
					<SearchableDropdown.GroupLabel>{t("heading")}</SearchableDropdown.GroupLabel>
					{list.pinned.map(row)}
				</SearchableDropdown.Group>
			)}
			{searching
				? found.map(row)
				: list.remaining.map((group) => (
						<SearchableDropdown.Group data-providers-group={group.provider} key={group.provider}>
							<SearchableDropdown.GroupLabel>{group.providerLabel}</SearchableDropdown.GroupLabel>
							{group.models.map(row)}
						</SearchableDropdown.Group>
					))}
		</SearchableDropdown.List>
	);
}

const ModelRow = memo(function ModelRow({
	model,
	pinned,
	change,
}: {
	model: ListedModel;
	pinned: boolean;
	change: Favorites["change"];
}) {
	const { t } = useMessages(labels);
	const label = t(pinned ? "remove" : "add", `${model.info.name} (${model.providerLabel})`);
	return (
		<div className={css.line}>
			<SearchableDropdown.Item
				className={`${styles.option} ${css.option}`}
				data-providers-model={model.info.model}
				value={model}
			>
				{model.info.name}
				<span className={styles.provider}>{model.providerLabel}</span>
				<SearchableDropdown.ItemIndicator data-providers-check="" />
			</SearchableDropdown.Item>
			<button
				type="button"
				className={css.star}
				data-model-star=""
				title={`${label} · Alt + Enter`}
				aria-label={label}
				aria-pressed={pinned}
				aria-keyshortcuts="Alt+Enter"
				tabIndex={-1}
				onMouseDown={(event) => event.preventDefault()}
				onClick={() => change(model.key)}
			>
				<svg
					viewBox="0 0 24 24"
					stroke="currentColor"
					strokeWidth="1.8"
					strokeLinejoin="round"
					fill={pinned ? "currentColor" : "none"}
					aria-hidden="true"
				>
					<path d="m12 2.8 2.9 6 6.6.9-4.8 4.7 1.2 6.5-5.9-3.1-5.9 3.1 1.2-6.5-4.8-4.7 6.6-.9Z" />
				</svg>
			</button>
		</div>
	);
});
