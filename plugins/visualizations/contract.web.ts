import { plugin, type TableItem } from "@earendil-works/pi-roam/v1";
import { plugin as webPlugin } from "@earendil-works/pi-roam/v1/web";
import type { ComponentType, ReactNode, RefObject } from "react";

export type Media = HTMLImageElement | HTMLCanvasElement;
export type VisualSource = { language: string; title: string; filename: string; scale?: number };
export type AnnotationProps = {
	host: HTMLElement;
	media: RefObject<Media | null>;
	subject: VisualSource & { source: string };
	dark: boolean;
	beforeOpen?: () => void;
};
// Optional: the same action can also be placed inside a renderer's zoom dialog.
export const VisualAnnotation = webPlugin("satochiche.visualizations").component<AnnotationProps>("annotate");

// A renderer can supply localized annotation metadata without changing its static defaults.
export type Status =
	| { kind: "pending" }
	| { kind: "error"; reason: string }
	| { kind: "ready"; title?: string; subject?: Pick<VisualSource, "title" | "filename"> };
export type RenderProps = {
	source: string;
	dark: boolean;
	report: (status: Status) => void;
	media: RefObject<Media | null>;
	annotation: (beforeOpen?: () => void) => ReactNode;
};
export type Renderer = VisualSource & {
	label: string;
	kind: string;
	component: ComponentType<RenderProps>;
};
export const Renderers = plugin("satochiche.visualizations").registry<
	readonly Renderer[],
	ReadonlyMap<string, TableItem<Renderer>>
>("renderers", { version: 1 });
