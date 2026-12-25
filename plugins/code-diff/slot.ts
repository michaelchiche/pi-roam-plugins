import { plugin } from "@earendil-works/pi-roam/v1/web";

// Shared optional slot: Pi Roam allows a single replacement of AnswerFoot.
export type CodeBlockProps = { markdown: string; reservedLanguages?: ReadonlySet<string> };
export const AnswerCodeBlocks = plugin("satochiche.visualizations").component<CodeBlockProps>("code-blocks");
