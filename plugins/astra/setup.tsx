import { Button, Stack, Text } from "@earendil-works/elanor-react";
import {
	contribute,
	type FacetHost,
	idOf,
	mayMake,
	type PiRoamPrincipal,
	type ThingId,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { type AttemptId, CredentialSignIn, flowOf } from "@earendil-works/pi-roam/v1/auth";
import { type BuiltInModelProvider, builtInKindOf } from "@earendil-works/pi-roam/v1/providers";
import {
	Components,
	componentOf,
	SheetFrame,
	useAction,
	useComponent,
	useHost,
	useMakeIn,
	useMessages,
	useNames,
	useThing,
	useThings,
	useWorkspace,
} from "@earendil-works/pi-roam/v1/web";
import { SignInForm, type SignInFormProps, SignInResume } from "@earendil-works/pi-roam/v1/web/auth";
import { type ComponentType, useEffect, useEffectEvent, useRef, useState } from "react";
import { LONG, LONG_NAME, SHORT, type WindowChoice } from "./context.ts";
import { messages } from "./messages.ts";
import { astra } from "./own.ts";

// Pi 1.12 has one sign-in per person, including across tabs. An idle OpenAI Settings row normally
// resumes *any* unbound attempt on its flow and adopts it as a replacement. Make the native row
// require its own press too. No credentials, events or callbacks are handled by this decorator.
const isolated = new WeakSet<ComponentType<SignInFormProps>>();
export function isolateOpenAiRows(host: FacetHost<PiRoamPrincipal>) {
	contribute(host, astra.id("login-scope"), (self) => {
		const components = self.registry(Components);
		const wrapper = self.writable<ReturnType<typeof componentOf>[]>([]);
		self.contribute(Components, wrapper);
		self.onLive(async () => {
			const entry = components.value.get(SignInForm.name)?.value;
			if (!entry || entry.replaces) return;
			const Native = entry.component as ComponentType<SignInFormProps>;
			const openAI = ["openai", "openai-codex"].flatMap((type) => {
				const kind = builtInKindOf(type);
				return kind ? [flowOf(kind)] : [];
			});
			function Scoped(props: SignInFormProps) {
				const form = <Native {...props} />;
				return props.press === "row" && !props.forThing && openAI.includes(props.flow) ? (
					<SignInResume value="started-here">{form}</SignInResume>
				) : (
					form
				);
			}
			isolated.add(Scoped);
			wrapper.set([componentOf(SignInForm, Scoped, { replaces: true })]);
		});
	});
}

type SetupProps = { window: WindowChoice; workspace: WorkspaceId; close: () => void };

// Setup is separate from Apply. Pi's own sign-in UI and Make keep credentials on the server.
export function LongSetup(props: SetupProps) {
	const { t } = useMessages(messages);
	const kind = builtInKindOf(props.window.type);
	const form = useComponent(SignInForm);
	return (
		<SheetFrame title={t("profile")} onClose={props.close}>
			{kind && form && isolated.has(form) ? (
				<SetupForm key={props.window.provider} {...props} kind={kind} />
			) : (
				<Text>{t("setupUnsafe")}</Text>
			)}
		</SheetFrame>
	);
}

function SetupForm({ window, workspace, kind, close }: SetupProps & { kind: BuiltInModelProvider }) {
	const { t } = useMessages(messages);
	const names = useNames();
	const listed = useThings(workspace, { kind });
	const rows = listed.kind === "ready" ? listed.rows : [];
	const source = rows.find((row) => row.thing === window.provider);
	const home = source?.from ?? workspace;
	const at = useWorkspace(source ? home : undefined, ["info", "makes"]);
	const original = useThing(kind, workspace, source && idOf(kind, source), ["info"]);
	const host = useHost();
	const make = useMakeIn();
	const action = useAction();
	const [made, setMade] = useState<ThingId>();
	const [complete, setComplete] = useState(false);
	const duplicate = rows.some((row) => row.name === LONG_NAME);
	const method =
		original.kind === "ready" && original.held.data.info.status === "signedIn"
			? original.held.data.info.method
			: undefined;
	const ready =
		source?.ticks.includes("configure") &&
		at.kind === "ready" &&
		at.held.can.make &&
		at.held.data.makes &&
		mayMake(at.held.data.makes, kind) &&
		method;
	const loading = listed.kind === "loading" || (source && (original.kind === "loading" || at.kind === "loading"));
	const create = async (attempt: AttemptId) => {
		if (!ready || made || window.tokens !== SHORT || window.alternative || duplicate || window.ambiguous) return;
		const result = await action.run(async (ctx) => {
			const { thing } = await make(home, kind, { name: LONG_NAME, input: { attempt } }, ctx).catch(async (error) => {
				await host.root(async (root) => (await root.get(CredentialSignIn, {})).cancel({ attempt }, root), ctx);
				throw error;
			});
			setMade(thing);
			if (thing === window.provider) return false;
			// Only the ID returned by this Make can be configured. Never edit a login found by its name.
			return host.root(async (root) => {
				const login = await root.get(kind.contract, { workspace: home, thing });
				const model = window.choice.model;
				const view = await login.model?.({ model }, root);
				if (
					!view ||
					view.custom ||
					view.effective.contextWindow !== SHORT ||
					!login.setOverride ||
					login.info.value.status !== "signedIn" ||
					login.info.value.method !== method
				)
					return false;
				await login.setOverride({ model, patch: { contextWindow: LONG } }, root);
				return (await login.model?.({ model }, root))?.effective.contextWindow === LONG;
			}, ctx);
		});
		setComplete(result.kind === "done" && result.value);
	};
	function outcome() {
		if (complete) return "prepared";
		if (made) return "setupPartial";
		if (action.error) return "setupFailed";
		if (duplicate || window.alternative || window.ambiguous) return "setupExists";
		if (window.tokens !== SHORT || !ready) return "setupLocked";
	}
	const status = outcome();
	return (
		<Stack gap="medium" align="stretch" data-astra-profile="">
			{action.pending || loading ? (
				<output>{t("preparing")}</output>
			) : status || at.kind !== "ready" || !method ? (
				<>
					<Text>{t(status ?? "setupLocked")}</Text>
					<Button type="button" onClick={close}>
						{t("done")}
					</Button>
				</>
			) : (
				<>
					<Text>{t("setupIntro", names.place(at.held.data.info.kind, at.held.data.info.name))}</Text>
					<Text>{t("setupHint")}</Text>
					<SignInStep key={`${window.provider}/${home}/${method}`} kind={kind} method={method} create={create} />
				</>
			)}
		</Stack>
	);
}

// Consent belongs to this mounted form, never a later form after a catalog or permission change.
function SignInStep({
	kind,
	method,
	create,
}: {
	kind: BuiltInModelProvider;
	method: "oauth" | "api_key";
	create: (attempt: AttemptId) => Promise<void>;
}) {
	const { t } = useMessages(messages);
	const host = useHost();
	const action = useAction();
	const [attempt, signedIn] = useState<AttemptId>();
	// Pi cancels a running attempt when the form unmounts. Drop a completed but unused one as well.
	const unused = useRef<AttemptId | undefined>(undefined);
	const discard = useEffectEvent(() => {
		const attempt = unused.current;
		if (attempt)
			void action.overlap((ctx) =>
				host.root(async (root) => (await root.get(CredentialSignIn, {})).cancel({ attempt }, root), ctx),
			);
	});
	useEffect(() => () => discard(), []);
	return (
		<>
			<SignInResume value="started-here">
				<SignInForm
					flow={flowOf(kind)}
					name={kind.name === builtInKindOf("openai")?.name ? "OpenAI" : "OpenAI Codex"}
					methods={[method]}
					label={t(method === "oauth" ? "login" : "loginKey")}
					onDone={(id) => {
						unused.current = id;
						signedIn(id);
					}}
					onUndone={() => {
						unused.current = undefined;
						signedIn(undefined);
					}}
				/>
			</SignInResume>
			{attempt && (
				<Button
					data-astra-create=""
					type="button"
					onClick={() => {
						// Transfer once. The parent takes care of cleanup if Make fails.
						if (unused.current !== attempt) return;
						unused.current = undefined;
						void create(attempt);
					}}
				>
					{t("createProfile")}
				</Button>
			)}
		</>
	);
}
