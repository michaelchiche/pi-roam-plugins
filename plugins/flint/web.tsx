import { collect, defineFacet } from "@earendil-works/pi-roam/v1";
import { Chart } from "chart.js/auto";
import { Renderers, type RenderProps } from "hermes-visualizations/contract.web";
import { useEffect, useRef, useState } from "react";
import styles from "./chart.module.css";
import { chartFor, spec } from "./flint.ts";

export default defineFacet((_host, self) => {
	collect(self, Renderers, [
		{
			language: "flint",
			label: "Flint",
			title: "Graphique Flint",
			filename: "flint.json",
			kind: "chart",
			component: Plot,
		},
	]);
});

function Plot({ source, dark, report, media }: RenderProps) {
	const [rows, setRows] = useState<ReturnType<typeof spec> & { notice?: string }>();
	const [showRows, setShowRows] = useState(false);
	const canvas = useRef<HTMLCanvasElement>(null);
	useEffect(() => {
		const el = canvas.current!;
		try {
			const data = spec(source);
			if (!el.getContext("2d")) throw Error("Canvas indisponible.");
			const { notice, ...config } = chartFor(data.input, dark);
			const chart = new Chart(el, config);
			media.current = el;
			setRows({ ...data, notice });
			report({ kind: "ready", title: data.title });
			return () => {
				media.current = null;
				chart.destroy();
			};
		} catch (e) {
			Chart.getChart(el)?.destroy();
			report({ kind: "error", reason: e instanceof Error ? e.message : "Source non valide." });
		}
	}, [source, dark, report, media]);
	return (
		<>
			<div className={styles.plot} hidden={!rows}>
				<canvas ref={canvas} role="img" aria-label={rows?.title ?? "Graphique Flint"} />
			</div>
			{rows?.notice && <output>{rows.notice}</output>}
			{rows ? (
				<details className={styles.table} onToggle={(event) => setShowRows(event.currentTarget.open)}>
					<summary>Voir les données · {rows.values.length}</summary>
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
