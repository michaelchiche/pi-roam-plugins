import { createContext, useContext } from "react";

import { english, type Text } from "./text.ts";

export { english, type Text, translator } from "./text.ts";
export const Language = createContext<Text>(english);
export function useText() {
	return useContext(Language);
}
