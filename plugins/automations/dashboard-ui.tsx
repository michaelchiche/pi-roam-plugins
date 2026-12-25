import { Button, Field, Input, Switch } from "@earendil-works/elanor-react";
import { ErrorLine } from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import s from "./dashboard.module.css";
import { diagnostic } from "./diagnostics.ts";
import { english, type Text, useText } from "./language.ts";
import type { Command, Flow, Project } from "./model.ts";

export type Act = (cmd: Command) => Promise<void>;

/** A refusal belongs under the control that issued it, not to the next screen. */
export function useTask() {
	const t = useText();
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string>();
	async function perform(task: () => Promise<void>) {
		if (busy) return;
		setBusy(true);
		setError(undefined);
		try {
			await task();
		} catch (e) {
			setError(e instanceof Error ? e.message : String(e));
		} finally {
			setBusy(false);
		}
	}
	return { busy, error: error && diagnostic(error, t), perform, clear: () => setError(undefined) };
}

export function projectName(projects: Project[], id: string, t: Text = english) {
	return projects.find((p) => p.id === id)?.name ?? t("Project unavailable", "Projet indisponible");
}

export function isWorkflow(flow: Flow) {
	return (
		flow.workflow === true ||
		flow.steps.length > 1 ||
		flow.steps.some((step) => step.approval || step.retries > 0 || step.condition)
	);
}

export function Toggle({
	label,
	checked,
	change,
	disabled = false,
}: {
	label: string;
	checked: boolean;
	change: (on: boolean) => void;
	disabled?: boolean;
}) {
	return (
		<Switch.Root aria-label={label} checked={checked} disabled={disabled} onCheckedChange={change}>
			<Switch.Thumb />
		</Switch.Root>
	);
}

export function TextField({
	label,
	value,
	change,
	hint,
	placeholder,
	max,
	required = false,
}: {
	label: string;
	value: string;
	change: (value: string) => void;
	hint?: string;
	placeholder?: string;
	max: number;
	required?: boolean;
}) {
	return (
		<Field.Root>
			<Field.Label>{label}</Field.Label>
			<Input value={value} onValueChange={change} maxLength={max} placeholder={placeholder} required={required} />
			{hint && <Field.Description>{hint}</Field.Description>}
		</Field.Root>
	);
}

export function FormActions({
	back,
	label,
	task,
	disabled,
}: {
	back: () => void;
	label: string;
	task: ReturnType<typeof useTask>;
	disabled?: boolean;
}) {
	const t = useText();
	return (
		<div className={s.footer}>
			<ErrorLine text={task.error} />
			<div className={s.row}>
				<Button hierarchy="tertiary" onClick={back} disabled={task.busy}>
					{t("Cancel", "Annuler")}
				</Button>
				<Button type="submit" pending={task.busy} disabled={disabled}>
					{label}
				</Button>
			</div>
		</div>
	);
}
