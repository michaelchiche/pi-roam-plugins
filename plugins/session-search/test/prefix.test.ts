import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { it } from "node:test";
import type { SessionId } from "@earendil-works/pi-roam/v1";
import { ranked } from "../index.server.ts";
import { extraMatch } from "../prefix.ts";

it("ranks only extra prefix matches in readable sessions, before applying the limit", () => {
	const db = new DatabaseSync(":memory:");
	try {
		db.exec(`CREATE TABLE messages(session TEXT, conversation TEXT, entry INTEGER, role TEXT, messageAt INTEGER, text TEXT);
 CREATE VIRTUAL TABLE message_search USING fts5(text,content='messages',content_rowid='rowid');
 INSERT INTO messages VALUES ('live','1',1,'user',1,'Flin'),('live','1',2,'assistant',2,'Microsoft Flint, démonstration'),('live','1',3,'user',3,'Réflexion'),('other','1',4,'user',4,'Flint Flint Flint');
 INSERT INTO message_search(message_search) VALUES ('rebuild');`);
		const entries = (query: string) =>
			ranked(db, extraMatch(query)!, ["live" as SessionId], 1).map((row) => row.entry);
		for (const q of ["fl de", "FLIN", "micro flin", "flin demo", "flin*", 'flin"', "flin\0"])
			assert.deepEqual(entries(q), [2], q);
		for (const q of ["Flint", "flin absent", "flin OR demo", "lin"]) assert.deepEqual(entries(q), [], q);
		assert.equal(extraMatch("f"), undefined);
		assert.equal(extraMatch("!*"), undefined);
	} finally {
		db.close();
	}
});
