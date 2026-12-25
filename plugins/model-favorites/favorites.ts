import type { ListedModel, ModelGroup } from "./vendor/model-list.ts";

export function toggle(keys: readonly string[], key: string) {
	return keys.includes(key) ? keys.filter((k) => k !== key) : [...keys, key];
}

// A ListedModel key includes the provider ID. Never persist a display label or an entire model.
export function partition(groups: readonly ModelGroup[], keys: readonly string[]) {
	const wanted = new Set(keys);
	const available = new Map<string, ListedModel>();
	const remaining: ModelGroup[] = [];
	for (const group of groups) {
		const models = group.models.filter((model) => {
			if (!wanted.has(model.key)) return true;
			available.set(model.key, model);
			return false;
		});
		if (models.length) remaining.push({ ...group, models });
	}
	const pinned = [...wanted].flatMap((key) => available.get(key) ?? []);
	// The combobox's keyboard indices must exactly match the rendered rows.
	const all = [...pinned, ...remaining.flatMap((group) => group.models)];
	return { pinned, remaining, all, wanted };
}
