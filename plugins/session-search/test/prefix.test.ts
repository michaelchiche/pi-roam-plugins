import assert from "node:assert/strict";
import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { it } from "node:test";
import type { SessionId } from "@earendil-works/pi-roam/v1";
import { candidates, ranked, readIndex } from "../index.server.ts";
import { extraMatch } from "../prefix.ts";

const live = "live" as SessionId;
function populate(db: DatabaseSync, texts: string[]) {
	db.exec(`CREATE TABLE messages(session TEXT, conversation TEXT, entry INTEGER, role TEXT, messageAt INTEGER, text TEXT);
		CREATE VIRTUAL TABLE message_search USING fts5(text,content='messages',content_rowid='rowid');`);
	const insert = db.prepare("INSERT INTO messages VALUES (?, '1', ?, 'user', ?, ?)");
	for (const [i, text] of texts.entries()) insert.run(live, i + 1, i + 1, text);
	insert.run("other", 1, 100, "Flint Flint Flint");
	db.exec("INSERT INTO message_search(message_search) VALUES ('rebuild')");
}

it("ranks only extra prefix matches in readable sessions, before applying the limit", () => {
	using db = new DatabaseSync(":memory:");
	populate(db, ["Flin", "Microsoft Flint, démonstration", "Réflexion"]);
	const entries = (query: string) => ranked(db, extraMatch(query)!, [live], 1, 2).map((row) => row.entry);
	for (const q of ["fl de", "FLIN", "micro flin", "flin demo", "flin*", 'flin"', "flin\0"])
		assert.deepEqual(entries(q), [2], q);
	for (const q of ["Flint", "flin absent", "flin OR demo", "lin"]) assert.deepEqual(entries(q), [], q);
	for (const q of ["f", "!*", "flin !", "flin-f", "e\u0301"]) assert.equal(extraMatch(q), undefined, q);
	assert.deepEqual(ranked(db, extraMatch("flin")!, [], 1, 2), []);
});

it("reads legacy and split indexes without writing, and skips unknown formats", async (t) => {
	const dir = await mkdtemp(join(tmpdir(), "finder-index-"));
	t.after(() => rm(dir, { recursive: true, force: true }));
	const file = join(dir, "search.sqlite");
	using writer = new DatabaseSync(file);
	populate(writer, ["Microsoft Flint"]);
	for (const version of [0, 1, 2, 3]) {
		writer.exec(`PRAGMA user_version = ${version}`);
		const hit = await readIndex(file, async (db, format) => {
			assert.equal(format, version);
			assert.throws(() => db.exec("DELETE FROM messages"), /readonly/);
			const match = extraMatch("Flin", format)!;
			assert.deepEqual(candidates(db, match).sort(), [live, "other"]);
			return ranked(db, match, [live], 1, format)[0]?.snippet;
		});
		assert.equal(hit, version === 1 || version === 2 ? "Microsoft Flint" : null);
		assert.equal(writer.prepare("PRAGMA user_version").get()?.user_version, version);
	}
});

it("does not create or repair an unavailable index or mask unrelated failures", async (t) => {
	const dir = await mkdtemp(join(tmpdir(), "finder-index-"));
	t.after(() => rm(dir, { recursive: true, force: true }));
	const file = join(dir, "search.sqlite");
	const read = () => readIndex(file, async () => assert.fail("cannot read this index"));
	assert.equal(await read(), null);
	assert.deepEqual(await readdir(dir), []);
	await writeFile(file, "not a search database");
	assert.equal(await read(), null);
	await rm(file);
	using db = new DatabaseSync(file);
	db.exec("PRAGMA user_version = 2");
	assert.equal(await readIndex(file, async (db) => candidates(db, extraMatch("flin")!)), null);
	await assert.rejects(read(), /cannot read this index/);
});

it("honors format 2 CJK phrases, real gaps and mixed prefixes, without exposing index markers", () => {
	using db = new DatabaseSync(":memory:");
	populate(db, [
		"解\u001f压\u001f\ue000gap\ue000，缩\u001f小 Microsoft Flint",
		"压\u001f缩\u001f图\u001f表 Microsoft Flint",
		"日\u001f本\u001f語\u001fFlint 한\u001f글",
	]);
	const search = (query: string) => ranked(db, extraMatch(query, 2)!, [live], 10, 2).map((row) => row.snippet);
	assert.deepEqual(search("压缩 flin"), ["压缩图表 Microsoft Flint"]);
	assert.deepEqual(search("压，缩 flin"), ["解压，缩小 Microsoft Flint"]);
	assert.deepEqual(search("本語flin 한글"), ["日本語Flint 한글"]);
	assert.deepEqual(search("本語flint"), []);
	for (const q of ["压缩", "日本語", "カレー", "한글", "本語f"]) assert.equal(extraMatch(q, 2), undefined, q);
	assert.ok(extraMatch("压缩", 1));
});

it("keeps a late prefix in a bounded, well-formed excerpt", () => {
	using db = new DatabaseSync(":memory:");
	populate(db, [`${"x".repeat(400)} Flint ${"🎵".repeat(300)}`]);
	const hit = ranked(db, extraMatch("flin")!, [live], 1, 2)[0]!;
	assert.match(hit.snippet, /^…x{47} Flint /);
	assert.ok(hit.snippet.length <= 300 && hit.snippet.isWellFormed());
});
