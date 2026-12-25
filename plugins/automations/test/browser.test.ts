import assert from "node:assert/strict";
import { copyFile, cp, mkdir, mkdtemp, readdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { it, type TestContext } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { CodingApp, Project } from "@earendil-works/pi-roam/v1/coding";
import { makeThing, makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	BROWSER_SKIP,
	DESKTOP,
	ids,
	openPage,
	owner,
	PHONE,
	SHOTS,
	thingsStore,
} from "@earendil-works/pi-roam/v1/testing";
import { AutomationsApp, Proposal } from "../contract.ts";

const shots = SHOTS;
// Use a fictional name in screenshots rather than the test machine’s account name.
const demoOwner: typeof owner = async (server, ctx) => {
	const me = await owner(server, ctx);
	const name = "Alex";
	await (await thingsStore(server.host, ctx)).renamePerson({ person: me.person, name }, ctx);
	return { ...me, name };
};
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
		const page = await openPage(
			{ plugins: [fixture], as: demoOwner, viewport: DESKTOP, colorScheme: "dark" },
			context,
		);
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
						name: "Web app",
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
			const box = '[aria-label="Interactive graph"]';
			const graph = `document.querySelector('${box}[aria-busy="false"] img')?.naturalWidth>0`;
			const waitGraph = async () => {
				await b.wait(`(${graph})||document.body.textContent.includes('Graph unavailable')`);
				assert.ok(
					!(await b.evaluate(`document.body.textContent.includes('Graph unavailable')`)),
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
			const open = (i: number) => `button[aria-label^="Open step ${i + 1}:"]`;
			const add = (i: number) =>
				i < 0 ? '[aria-label="Add after start"]' : `[aria-label="Add after step ${i + 1}"]`;
			const centre = async (selector: string) => {
				const box = await b.box(selector);
				return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
			};
			const count = async (n: number) => {
				await b.wait(`document.querySelectorAll('[data-node]').length===${n + 1}`);
				await waitGraph();
			};
			const closed = '[aria-label="Close inspector"]';
			const undo = '[aria-label="Undo last change"]';
			const redo = '[aria-label="Redo"]';
			const waitText = async (text: string) => b.wait(`document.body.innerText.includes(${JSON.stringify(text)})`);
			const move = async (selector: string, x: number, y: number) => {
				const pos = await centre(selector);
				await b.drag(selector, pos.x + x, pos.y + y);
				await waitGraph();
			};
			await waitText("Code review");
			await shot("workflow");
			await press("Enable Mastra canvas");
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
			await click('[aria-label="Arrange steps"]');
			await waitGraph();
			const port = await centre(open(0));
			await b.drag(add(1), port.x, port.y);
			await waitText("would create a cycle");
			await click('[aria-label="Dismiss message"]');
			const target = await centre(open(1));
			await b.drag(add(-1), target.x, target.y);
			await waitText("Connect this step");
			await press("Move and connect");
			await waitText("Prompt for step 1");
			assert.match(
				await b.evaluate<string>(`document.querySelector('[data-node="0"]').textContent`),
				/Suggest tests/,
			);
			await click(undo);
			await waitGraph();
			await click(open(1));
			await shot("first");
			await click('[aria-label="Step 2 in parallel with step 1"]');
			await waitGraph();
			await shot("parallel");
			assert.ok((await centre(open(1))).y > (await centre(open(0))).y);
			await click('[aria-label="Approval before the group at step 1"]');
			await click(closed);
			await click(add(1));
			await shot("add");
			await press("Summarize");
			await press("Add step");
			await count(3);
			await shot("joined");
			await b.type('[aria-label="Step name"]', "Summary");
			await click('[aria-label="Insert {{topic}}"]');
			await press("Preview");
			await waitText("Simulated prompt");
			await shot("preview");
			await b.escape();
			await b.wait(`!document.querySelector('[data-step]')`);
			await click('[aria-label^="Insert before the group at step 1,"]');
			await press("Daily recap");
			await press("Add step");
			await count(4);
			await click(closed);
			await waitGraph();
			await click('[aria-label="Simulate"]');
			await press("Next group");
			await waitText("2 agents in parallel");
			await shot("simulation");
			await press("Next group");
			await press("Finish");
			await waitDesktopFit();
			const position = await centre(open(0));
			await move(open(0), 0, -44);
			const offset = await centre(open(0));
			assert.ok(Math.abs(offset.y - position.y + 44) <= 2);
			await press("List");
			await waitText("Use Mastra");
			await press("Show graph");
			await b.wait(`document.querySelector('${box} img')?.naturalWidth>0`);
			await click(open(1));
			await b.wait(`document.activeElement?.matches('[data-step="1"] textarea')`);
			await press("Canvas");
			await count(4);
			assert.deepEqual(await centre(open(0)), offset);
			await click('[aria-label="Save"]');
			await waitText("My workflows");
			await waitText("New Mastra canvas");
			await press("Edit");
			await count(4);
			assert.deepEqual(await centre(open(0)), offset);
			assert.match(await b.evaluate<string>(`document.querySelector('[data-node="3"]').textContent`), /Summary/);
			await click('[aria-label="Arrange steps"]');
			await waitGraph();
			await b.size({ ...DESKTOP, width: 1584, height: 970 });
			await waitDesktopFit();
			await click(open(2));
			await waitText("Prompt for step 3");
			await shot("desktop");
			await b.escape();
			await b.wait(`document.activeElement?.matches('[aria-label^="Open step 3:"]')`);
			await waitDesktopFit();
			await click(open(2));
			await b.size({ ...DESKTOP, width: 856, height: 762 });
			await b.wait(`document.querySelector('[data-vertical] [aria-label="Interactive graph"]')!==null`);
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
			await click('[aria-label="Run"]');
			await waitText("Save and run");
			await shot("confirm");
			assert.ok(
				await b.evaluate(
					`Array.from(document.querySelectorAll('button')).find(el=>el.textContent.includes('Save and run')).disabled`,
				),
			);
			await click('[aria-label="Close panel"]');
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
			{ plugins: [fixture], as: demoOwner, viewport: { ...DESKTOP, width: 1330, height: 720 }, colorScheme: "dark" },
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
					{ workspace: pi, name: "Demo site", input: { folder: ids.folder(folder) }, by },
					ctx,
				);
				const { workspace } = await makeWorkspace(
					things,
					SessionWorkspace,
					{ workspace: project, name: "Tasks", input: { shared: false, nameFromFirstMessage: false }, by },
					ctx,
				);
				const name = "Prepare a code review";
				const steps = [
					"Read ticket {{topic}} and summarize it. Do not edit anything.",
					"Identify relevant changes and suggest a review plan.",
					"Identify regression risks and rank them by severity.",
					"Prepare a test plan.",
					"Summarize the review.",
					"Finalize the review report.",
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
			const root = '[lang="en"]:has(> div > nav[aria-label="Automations"])';
			const el = `document.querySelector('${root}')`;
			const graph = '[aria-label="Interactive graph"]';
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
				// A touch fling can travel farther than its reverse. Wait for each real gesture
				// to settle and repeat the return gesture if necessary, without forcing scrollTop.
				async function scroll(back: boolean) {
					await b.evaluate(
						`(() => {const root = ${el}; delete root.dataset.scrolled; root.addEventListener('scrollend', () => root.dataset.scrolled='yes',{once:true});})()`,
					);
					if (phone) {
						if (back) await b.swipe(x, y - 245, x, y + 55);
						else await b.swipe(x, y, x, y - 195);
					} else {
						await b.call("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
						await wheel(back ? -(await b.evaluate<number>(`${el}.scrollHeight`)) : 330);
					}
					await b.wait(`${el}.dataset.scrolled==='yes'`);
				}
				await scroll(false);
				assert.ok(await b.evaluate(`${el}.scrollTop>100`));
				await b.screenshot(join(shots, `proposal-scrolled-${label}.png`));
				for (let i = 0; i < 5 && (await b.evaluate(`${el}.scrollTop>0`)); i++) await scroll(true);
				assert.equal(await b.evaluate(`${el}.scrollTop`), 0);
				await b.evaluate(
					`Array.from(${el}.querySelectorAll('button')).find(b=>b.textContent.trim()==='Enable Mastra canvas').setAttribute('data-test-action','yes')`,
				);
				await b.click("[data-test-action]");
				await b.wait(`document.querySelector('${graph}')`);
				assert.ok((await b.box(graph)).height > 330, "the canvas must have a usable height");
				await b.wait(`document.querySelector('${graph} img')?.naturalWidth>0`);
				await b.screenshot(join(shots, `proposal-canvas-${label}.png`));
				await b.click('button[aria-label^="Open step 1:"]');
				await b.wait(`document.querySelector('textarea[aria-label="Prompt for step 1"]')`);
				await b.click('button[aria-label="Close inspector"]');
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
