import assert from "node:assert/strict";
import { copyFile, cp, mkdir, mkdtemp, readdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { it, type TestContext } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { CodingApp, Project } from "@earendil-works/pi-roam/v1/coding";
import { makeThing, makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { BROWSER_SKIP, DESKTOP, ids, openPage, owner, PHONE, SHOTS } from "@earendil-works/pi-roam/v1/testing";
import { AutomationsApp, Proposal } from "../contract.ts";

const shots = SHOTS;
async function temporaryPlugin(t: TestContext) {
	const root = join(import.meta.dirname, "..");
	await mkdir(shots, { recursive: true });
	const fixture = await mkdtemp(join(root, "node_modules", "isolated-browser-"));
	t.after(() => rm(fixture, { recursive: true, force: true }));
	for (const name of await readdir(root))
		if (/\.(ts|tsx|css|json)$/.test(name)) await copyFile(join(root, name), join(fixture, name));
	await cp(join(root, "vendor"), join(fixture, "vendor"), { recursive: true });
	return fixture;
}

it(
	"Chromium: configure an opt-in parallel group and edit from its live D2 graph without starting a run",
	{ skip: BROWSER_SKIP },
	async (t) => {
		const fixture = await temporaryPlugin(t);
		const page = await openPage({ plugins: [fixture], as: owner, viewport: DESKTOP, colorScheme: "dark" }, context);
		const { browser: b, server, as: by } = page;
		try {
			const folder = join(server.home, "editing");
			await mkdir(folder);
			const pi = await server.host.root(async (ctx) => {
				const things = await ctx.get(Things, {});
				const id = await things.pi({}, ctx);
				await makeWorkspace(
					things,
					Project,
					{
						workspace: id,
						name: "Test local",
						input: { folder: ids.folder(folder) },
						by: { kind: "person", person: by.person },
					},
					ctx,
				);
				return id;
			}, context);
			await page.open(`/w/${pi}?app=${AutomationsApp}`);
			const click = async (selector: string) => {
				const element = `document.querySelector(${JSON.stringify(selector)})`;
				await b.wait(element);
				await b.evaluate(`${element}.scrollIntoView({block:'center'})`);
				await b.settled(selector);
				await b.click(selector);
			};
			const box = '[aria-label="Graphe interactif"]';
			const graph = `document.querySelector('${box}[aria-busy="false"] img')?.naturalWidth>0`;
			const waitGraph = async () => {
				await b.wait(`(${graph})||document.body.textContent.includes('Graphe indisponible')`);
				assert.ok(
					!(await b.evaluate(`document.body.textContent.includes('Graphe indisponible')`)),
					"Graph could not be rendered",
				);
				await b.wait(graph);
			};
			// The image may already be loaded while ResizeObserver still has the old panel/viewport width.
			const waitDesktopFit = () =>
				b.wait(`(() => {
				const area = document.querySelector('${box}[aria-busy="false"]');
				const image = area?.querySelector('[data-zoom="1"] img');
				if (!image?.naturalWidth || area.closest('[data-side]')) return false;
				const frame = area.getBoundingClientRect(), rect = image.getBoundingClientRect();
				return Math.abs(rect.left + rect.right - frame.left - frame.right) < 2;
			})()`);
			const shot = async (name: string) => {
				await new Promise((r) => setTimeout(r, 240));
				await b.screenshot(join(shots, `canvas-${name}.png`));
			};
			const press = async (label: string) => {
				const find = `Array.from(document.querySelectorAll('button')).find(b=>!b.closest('[hidden]')&&b.textContent.trim()===${JSON.stringify(label)})`;
				await b.wait(find);
				await b.evaluate(`${find}.setAttribute('data-test-action','yes')`);
				await click("[data-test-action]");
				await b.evaluate(`document.querySelector('[data-test-action]')?.removeAttribute('data-test-action')`);
			};
			const nodes = (i: number) => `[data-node="${i}"]`;
			const open = (i: number) => `button[aria-label^="Ouvrir l’étape ${i + 1} :"]`;
			const add = (i: number) =>
				i < 0 ? '[aria-label="Ajouter après le lancement"]' : `[aria-label="Ajouter après l’étape ${i + 1}"]`;
			const centre = async (selector: string) => {
				const box = await b.box(selector);
				return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
			};
			const count = async (n: number) => {
				await b.wait(`document.querySelectorAll('[data-node]').length===${n + 1}`);
				await waitGraph();
			};
			const closed = '[aria-label="Fermer l’inspecteur"]';
			const undo = '[aria-label="Annuler la dernière modification"]';
			const redo = '[aria-label="Rétablir"]';
			const waitText = async (text: string) => b.wait(`document.body.innerText.includes(${JSON.stringify(text)})`);
			const move = async (selector: string, x: number, y: number) => {
				const pos = await centre(selector);
				await b.drag(selector, pos.x + x, pos.y + y);
				await waitGraph();
			};
			await press("Activer le canevas Mastra");
			await count(2);
			await shot("desk");
			const original = await centre(nodes(0));
			await move(open(0), 11, -83);
			const moved = await centre(nodes(0));
			assert.ok(Math.abs(moved.y - original.y + 83) <= 2);
			assert.equal(await b.evaluate(`!!document.querySelector('[data-step]')`), false);
			await click(undo);
			await waitGraph();
			assert.deepEqual(await centre(nodes(0)), original);
			await click(redo);
			await waitGraph();
			assert.deepEqual(await centre(nodes(0)), moved);
			await click('[aria-label="Ranger les étapes"]');
			await waitGraph();
			const port = await centre(open(0));
			await b.drag(add(1), port.x, port.y);
			await waitText("créerait un cycle");
			await click('[aria-label="Masquer le message"]');
			const target = await centre(open(1));
			await b.drag(add(-1), target.x, target.y);
			await waitText("Relier cette étape");
			await press("Déplacer et relier");
			await waitText("Prompt de l’étape 1");
			assert.match(
				await b.evaluate<string>(`document.querySelector('[data-node="0"]').textContent`),
				/Proposer des tests/,
			);
			await click(undo);
			await waitGraph();
			await click(open(1));
			await shot("first");
			await click('[aria-label="Étape 2 en parallèle avec l’étape 1"]');
			await waitGraph();
			await shot("parallel");
			assert.ok((await centre(open(1))).y > (await centre(open(0))).y);
			await click('[aria-label="Approbation avant le groupe de l’étape 1"]');
			await click(closed);
			await click(add(1));
			await shot("add");
			await press("Faire une synthèse");
			await press("Ajouter l’étape");
			await count(3);
			await shot("joined");
			await b.type('[aria-label="Nom de l’étape"]', "Synthèse");
			await click('[aria-label="Insérer {{sujet}}"]');
			await press("Aperçu");
			await waitText("Prompt simulé");
			await shot("preview");
			await b.escape();
			await b.wait(`!document.querySelector('[data-step]')`);
			await click('[aria-label^="Insérer avant le groupe de l’étape 1,"]');
			await press("Bilan du jour");
			await press("Ajouter l’étape");
			await count(4);
			await click(closed);
			await waitGraph();
			await click('[aria-label="Simuler"]');
			await press("Groupe suivant");
			await waitText("2 agents en parallèle");
			await shot("simulation");
			await press("Groupe suivant");
			await press("Terminer");
			await waitDesktopFit();
			const position = await centre(open(0));
			await move(open(0), 0, -44);
			const offset = await centre(open(0));
			assert.ok(Math.abs(offset.y - position.y + 44) <= 2);
			await press("Liste");
			await waitText("Utiliser Mastra");
			await press("Voir le graphe");
			await b.wait(`document.querySelector('${box} img')?.naturalWidth>0`);
			await click(open(1));
			await b.wait(`document.activeElement?.matches('[data-step="1"] textarea')`);
			await press("Canevas");
			await count(4);
			assert.deepEqual(await centre(open(0)), offset);
			await click('[aria-label="Enregistrer"]');
			await waitText("Mes workflows");
			await waitText("Nouveau canevas Mastra");
			await press("Modifier");
			await count(4);
			assert.deepEqual(await centre(open(0)), offset);
			assert.match(await b.evaluate<string>(`document.querySelector('[data-node="3"]').textContent`), /Synthèse/);
			await click('[aria-label="Ranger les étapes"]');
			await waitGraph();
			await b.size({ ...DESKTOP, width: 1584, height: 970 });
			await waitDesktopFit();
			await click(open(2));
			await waitText("Prompt de l’étape 3");
			await shot("desktop");
			await b.escape();
			await b.wait(`document.activeElement?.matches('[aria-label^="Ouvrir l’étape 3 :"]')`);
			await waitDesktopFit();
			await click(open(2));
			await b.size({ ...DESKTOP, width: 856, height: 762 });
			await b.wait(`document.querySelector('[data-vertical] [aria-label="Graphe interactif"]')!==null`);
			await waitGraph();
			await shot("tablet");
			await b.size(PHONE);
			await b.colorScheme("light");
			await shot("mobile");
			await click(closed);
			await waitGraph();
			await shot("mobilecanvas");
			assert.ok(await b.evaluate(`document.querySelector('${box}').getBoundingClientRect().right<=innerWidth`));
			assert.ok((await centre(open(2))).x > (await centre(open(1))).x);
			const start = (await centre(open(0))).y;
			await b.swipe(18, 470, 18, 360);
			assert.ok((await centre(open(0))).y < start - 50);
			await b.size({ ...PHONE, width: 320, height: 680 });
			await shot("small");
			await click('[aria-label="Lancer"]');
			await waitText("Enregistrer et lancer");
			await shot("confirm");
			assert.ok(
				await b.evaluate(
					`Array.from(document.querySelectorAll('button')).find(el=>el.textContent.includes('Enregistrer et lancer')).disabled`,
				),
			);
			await click('[aria-label="Fermer le panneau"]');
			assert.deepEqual(b.errors, []);
		} catch (e) {
			console.log(b.console.slice(-4));
			console.log((await b.text("body")).slice(-940));
			await b.screenshot(join(shots, "canvas-error.png"));
			throw e;
		} finally {
			await page.close(context);
		}
	},
);

it(
	"Chromium: a proposal beside Chat scrolls under the pointer and has room for the D2 canvas",
	{ skip: BROWSER_SKIP },
	async (t) => {
		const fixture = await temporaryPlugin(t);
		const page = await openPage(
			{ plugins: [fixture], as: owner, viewport: { ...DESKTOP, width: 1330, height: 720 }, colorScheme: "dark" },
			context,
		);
		const { browser: b, server, as: person } = page;
		try {
			const folder = join(server.home, "review");
			await mkdir(folder);
			const url = await server.host.root(async (ctx) => {
				const things = await ctx.get(Things, {});
				const pi = await things.pi({}, ctx);
				const by = { kind: "person" as const, person: person.person };
				const { workspace: project } = await makeWorkspace(
					things,
					Project,
					{ workspace: pi, name: "Site de test", input: { folder: ids.folder(folder) }, by },
					ctx,
				);
				const { workspace } = await makeWorkspace(
					things,
					SessionWorkspace,
					{ workspace: project, name: "Tâches", input: { shared: false, nameFromFirstMessage: false }, by },
					ctx,
				);
				const name = "Préparer une revue de code";
				const steps = [
					"Lire le ticket {{sujet}} et le résumer. Ne rien modifier.",
					"Relever les changements pertinents puis proposer un plan de revue.",
					"Repérer les risques de régression et classer les risques.",
					"Préparer un plan de test.",
					"Rédiger la synthèse de la revue.",
					"Finaliser le rapport de revue.",
				].map((prompt, i) => ({ prompt, condition: "", approval: i === 4, retries: 0 }));
				const { thing } = await makeThing(
					things,
					Proposal,
					{
						workspace,
						name,
						input: { flow: { id: "", project, name, model: "", cron: "", zone: "UTC", enabled: false, steps } },
						by,
					},
					ctx,
				);
				return `/w/${pi}/${project}/${workspace}/-/~thing/${thing}?app=${CodingApp}`;
			}, context);
			const root = '[lang="fr"]:has(> div > nav[aria-label="Automations"])';
			const el = `document.querySelector('${root}')`;
			const graph = '[aria-label="Graphe interactif"]';
			async function checkTab(phone: boolean) {
				const label = phone ? "phone" : "desktop";
				await page.open(url);
				await b.wait(`${el}?.querySelector('[data-step="5"]')`);
				const rect = await b.box(root);
				assert.ok(
					rect.height > 440 && rect.y >= 0 && rect.height + rect.y <= (phone ? PHONE.height : 720) + 1,
					"the editor must fit in the tab",
				);
				assert.ok(
					await b.evaluate(`${el}.scrollHeight > ${el}.clientHeight+200`),
					"the long draft must scroll here, not in the host",
				);
				// Dispatch the real wheel over the content: scrollIntoView or setting scrollTop bypasses scroll chaining.
				const x = rect.x + rect.width / 2,
					y = rect.y + rect.height * 0.68;
				const wheel = async (deltaY: number) => {
					await b.call("Input.dispatchMouseEvent", { type: "mouseWheel", x, y, deltaY, deltaX: 0 });
				};
				await b.screenshot(join(shots, `proposal-${label}.png`));
				// Wait for the first gesture to finish; never assume a wheel delta equals the scrolled distance.
				await b.evaluate(
					`void ${el}.addEventListener('scrollend', e => e.target.dataset.scrolled = 'yes', {once:true})`,
				);
				if (phone) await b.swipe(x, y, x, y - 195);
				else {
					await b.call("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
					await wheel(330);
				}
				await b.wait(`${el}.scrollTop>100 && ${el}.dataset.scrolled==='yes'`);
				await b.screenshot(join(shots, `proposal-scrolled-${label}.png`));
				if (phone) await b.swipe(x, y - 245, x, y + 55);
				else await wheel(-(await b.evaluate<number>(`${el}.scrollHeight`)));
				await b.wait(`${el}.scrollTop===0`);
				await b.evaluate(
					`Array.from(${el}.querySelectorAll('button')).find(b=>b.textContent.trim()==='Activer le canevas Mastra').setAttribute('data-test-action','yes')`,
				);
				await b.click("[data-test-action]");
				await b.wait(`document.querySelector('${graph}')`);
				assert.ok((await b.box(graph)).height > 330, "the canvas must have a usable height");
				await b.wait(`document.querySelector('${graph} img')?.naturalWidth>0`);
				await b.screenshot(join(shots, `proposal-canvas-${label}.png`));
				await b.click('button[aria-label^="Ouvrir l’étape 1 :"]');
				await b.wait(`document.querySelector('textarea[aria-label="Prompt de l’étape 1"]')`);
				await b.click('button[aria-label="Fermer l’inspecteur"]');
				await b.wait(`!document.querySelector('[data-step]')`);
				const start = `document.querySelector('[data-node="-1"]').getBoundingClientRect().top`;
				const top = await b.evaluate<number>(start);
				if (phone) await b.swipe(rect.x + 42, y, rect.x + 42, y - 150);
				else await wheel(160);
				await b.wait(`${start}<${top - 80}`);
				assert.equal(
					await b.evaluate(`${el}.scrollTop`),
					0,
					"panning the board should not scroll the surrounding editor",
				);
			}
			await checkTab(false);
			await b.size(PHONE);
			await b.colorScheme("light");
			await checkTab(true);
			assert.deepEqual(b.errors, []);
		} finally {
			await page.close(context);
		}
	},
);
