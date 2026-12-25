import { collect, defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { Chart } from "chart.js/auto";
import { useEffect, useRef, useState } from "react";
import { Renderers, type RenderProps } from "satochiche-visualizations/contract.web";
import styles from "./chart.module.css";
import { chartFor, spec } from "./flint.ts";
import { messages } from "./messages.ts";

export default defineFacet((_host, self) => {
	self.contribute(Translations, messages.translations);
	collect(self, Renderers, [
		{
			language: "flint",
			label: "Flint",
			title: messages("title"),
			filename: "flint.json",
			kind: "chart",
			component: Plot,
		},
	]);
});

function Plot({ source, dark, report, media }: RenderProps) {
	const { t, locale } = useMessages(messages);
	const [rows, setRows] = useState<ReturnType<typeof spec> & { notice?: string }>();
	const [showRows, setShowRows] = useState(false);
	const canvas = useRef<HTMLCanvasElement>(null);
	useEffect(() => {
		const el = canvas.current!;
		try {
			const data = spec(source, t);
			if (!el.getContext("2d")) throw Error(t("canvas"));
			const { notice, ...config } = chartFor(data.input, dark, t);
			config.options.locale = locale ?? "en";
			const chart = new Chart(el, config);
			media.current = el;
			setRows({ ...data, notice });
			report({ kind: "ready", title: data.title, subject: { title: t("title"), filename: "flint.json" } });
			return () => {
				media.current = null;
				chart.destroy();
			};
		} catch (e) {
			Chart.getChart(el)?.destroy();
			report({ kind: "error", reason: e instanceof Error ? e.message : t("invalid") });
		}
	}, [source, dark, report, media, t, locale]);
	return (
		<>
			<div className={styles.plot} hidden={!rows}>
				<canvas ref={canvas} role="img" aria-label={rows?.title ?? t("title")} />
			</div>
			{rows?.notice && <output>{rows.notice}</output>}
			{rows ? (
				<details className={styles.table} onToggle={(event) => setShowRows(event.currentTarget.open)}>
					<summary>{t("data", rows.values.length)}</summary>
					{showRows ? (
						<div className={styles.rows}>
							<table>
								<thead>
									<tr>
										{rows.fields.map((key) => (
											<th key={key} scope="col">
												{key}
											</th>
										))}
									</tr>
								</thead>
								<tbody>
									{rows.values.map((row, index) => (
										<tr key={String(index)}>
											{rows.fields.map((field) => (
												<td key={field}>{row[field]}</td>
											))}
										</tr>
									))}
								</tbody>
							</table>
						</div>
					) : null}
				</details>
			) : null}
		</>
	);
}
