import { threadTitlesPlugin } from "./plugin.ts";

const copy = {
	railRename: "Renommer automatiquement",
	sectionTitle: "Titres des sessions",
};

export const messages = threadTitlesPlugin.messages({ en: copy, de: copy });
