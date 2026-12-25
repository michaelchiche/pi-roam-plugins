import { figmaPlugin } from "./plugin.ts";

const en = {
	sectionTitle: "Figma MCP",
	sourceLabel: "Figma (extension Hermes)",
	authFailed: "Connexion Figma impossible. Vérifie le message dans les préférences Figma MCP.",
	sourceSignedOut: "Connexion Figma requise",
};

const fr = {
	sectionTitle: "Figma MCP",
	sourceLabel: "Figma (extension Hermes)",
	authFailed: "Connexion Figma impossible. Vérifie le message dans les préférences Figma MCP.",
	sourceSignedOut: "Connexion Figma requise",
};

export const messages = figmaPlugin.messages({ en, fr });
