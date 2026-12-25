import { useSyncExternalStore } from "react";

function isDark() {
	const value = document.documentElement.dataset.colorScheme;
	return value ? value === "dark" : !!window.matchMedia?.("(prefers-color-scheme: dark)")?.matches;
}
function watchColor(change: () => void) {
	const media = window.matchMedia?.("(prefers-color-scheme: dark)");
	const observer = new MutationObserver(change);
	observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-color-scheme"] });
	media?.addEventListener("change", change);
	return () => {
		observer.disconnect();
		media?.removeEventListener("change", change);
	};
}
export const useDark = () => useSyncExternalStore(watchColor, isDark);
