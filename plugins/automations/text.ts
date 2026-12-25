// Keep a stable translator per locale. Standalone previews and unknown locales use English.
export type Text = (en: string, fr: string) => string;
export const english: Text = (en) => en;
const french: Text = (_, fr) => fr;
export function translator(locale?: string): Text {
	return /^fr(?:-|$)/i.test(locale ?? "") ? french : english;
}
