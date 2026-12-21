import assert from "assert";
import fs from "fs";
import os from "os";
import path from "path";
import { AstWatcher } from "./ast_watcher";

const fixture = `export class Greeter {
  hello(): string {
    return "hi";
  }
}

export function greet(name: string): string {
  return \`hi \${name}\`;
}
`;

// Setup: temp dir with two tracked *.ts fixtures.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ast-watcher-"));
const first = path.join(dir, "a.ts");
const second = path.join(dir, "b.ts");
fs.writeFileSync(first, fixture);
fs.writeFileSync(second, fixture);

const watcher = new AstWatcher();

// Test 1: first pass parses everything.
const firstPass = watcher.pollForChanges(dir);
assert.strictEqual(firstPass.scanned, 2, "first pass should scan 2 files");
assert.strictEqual(firstPass.updated, 2, "first pass should update 2 files");
assert.strictEqual(firstPass.unchanged, 0, "first pass should have 0 unchanged");
assert.strictEqual(watcher.getGraph().length, 2, "should track 2 records");
const rec = watcher.getRecord(first);
assert.ok(rec && rec.map, "expected a parsed graph node for a.ts");
assert.ok(rec.map!.definitions.length > 0, "expected definitions in parsed map for a.ts");

// Test 2: clean second pass skips fingerprint-identical files.
const secondPass = watcher.pollForChanges(dir);
assert.strictEqual(secondPass.scanned, 2, "second pass should scan 2 files");
assert.strictEqual(secondPass.updated, 0, "second pass should update 0 files");
assert.strictEqual(secondPass.unchanged, 2, "second pass should skip 2 unchanged files");

// Test 3: touching exactly one file updates exactly one node (future mtime
// forces a fingerprint change without depending on write granularity).
const future = new Date(Date.now() + 2000);
fs.utimesSync(first, future, future);
const third = watcher.pollForChanges(dir);
assert.strictEqual(third.updated, 1, "touch should update exactly 1 file");
assert.strictEqual(third.unchanged, 1, "touch should leave 1 file unchanged");

// Test 3b: a syntax-broken file records an error but keeps its last good map.
fs.writeFileSync(first, "!!! NOT VALID TYPESCRIPT (((");
const errorPass = watcher.pollForChanges(dir);
assert.strictEqual(errorPass.errors, 1, "broken syntax should yield exactly 1 error");
assert.strictEqual(errorPass.updated, 0, "broken syntax should update 0 files");
assert.strictEqual(errorPass.unchanged, 1, "broken syntax should leave 1 file unchanged");
const badRec = watcher.getRecord(first);
assert.ok(badRec && badRec.error, "expected an error message on the broken file record");
assert.ok(
  badRec.map && badRec.map.definitions.length > 0,
  "broken file should keep its last good parsed map",
);

// Test 4: deleting the touched file prunes exactly its record.
fs.unlinkSync(first);
const fourth = watcher.pollForChanges(dir);
assert.strictEqual(fourth.removed, 1, "delete should remove exactly 1 record");
assert.strictEqual(watcher.getRecord(first), undefined, "deleted file record should be pruned");
assert.ok(watcher.getEvents().length > 0, "expected watcher events to be logged");

// Cleanup temp dir.
fs.rmSync(dir, { recursive: true, force: true });

console.log("TypeScript AstWatcher tests passed cleanly!");
