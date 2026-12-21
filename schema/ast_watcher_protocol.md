# AST Filesystem Watcher Synchronization Protocol

## Overview
Defines incremental live synchronization between the on-disk source tree and
the in-memory cognitive AST graph (`FileSyntaxMap` per file). A full re-parse
of the tree on every change does not scale; the watcher keeps a fingerprint
(mtime + size) per tracked file and re-parses only what changed.

## Engine scope
Each language engine watches its own source suffix using its own parser, and
all engines share the same graph/event shapes over JSON:

- TypeScript engine (`typescript/src/ast_watcher.ts`): tracks `*.ts`, parses
  via `AstParser.parseSource`.
- Go engine (`go/llmapi/ast_watcher.go`): tracks `*.go`, parses via
  `AstParser.ParseFile` (stdlib `go/parser`, polling only — no new
  dependencies).
- (Rust/C#/Java parity is an explicit non-goal per the project lane:
  TS+Go is the sufficient protocol scope. Full implementations were observed
  in-tree on 2026-12-15 (`rust/src/ast_watcher.rs` with inline tests,
  `csharp/Harness/AstWatcher.cs`, `java/src/main/java/com/harness/AstWatcher.java`);
  they are not part of the protocol and do not gate TODO close-out until the
  lane lifts this non-goal.)

## Data shapes

### `WatcherFileRecord`
| Field | Type | Notes |
|---|---|---|
| `filePath` | string | Absolute path of the tracked file. |
| `map` | `FileSyntaxMap` \| null | Last good parse; null when the file has never parsed cleanly. |
| `mtimeMs` | number | Last-modified time observed at the last sync. |
| `sizeBytes` | number | File size observed at the last sync. |
| `error` | string \| null | Last per-file parse error; a single bad file never fails a sync. |

### `WatcherEvent`
| Field | Type | Notes |
|---|---|---|
| `type` | `"add"` \| `"change"` \| `"unlink"` \| `"error"` | What the watcher observed. |
| `filePath` | string | Affected file. |
| `timestamp` | string | ISO-8601 observation time. |

### `WatcherSyncReport`
| Field | Type | Notes |
|---|---|---|
| `scanned` | number | Files fingerprinted this pass. |
| `updated` | number | Files re-parsed (added or changed). |
| `removed` | number | Tracked files pruned (deleted from disk). |
| `unchanged` | number | Files whose fingerprint matched; skipped. |
| `errors` | number | Files that failed to parse this pass. |

## Sync rules
1. Fingerprint = `(mtimeMs, sizeBytes)`. A file is dirty when either differs
   from the record, or when it has no record (add), or when a tracked file no
   longer exists on disk (unlink → prune the record, emit event).
2. Dirty files are re-parsed one at a time. A parse failure updates `error` on
   the record, emits an `"error"` event, and keeps the last good `map`.
3. Clean files are never re-read and never re-parsed (`unchanged`).
4. Live mode is poll-based (`pollForChanges(dir)` / `PollForChanges(dir)`):
   one incremental pass per call, so hosts without native file hooks
   (headless CI, supervisor loop) get identical semantics. Native `fs.watch`
   or supervisor ticks may drive the poll; the protocol does not require them.
5. Every pass appends to a bounded in-memory event log (latest 100 entries)
   for the dashboard `/api/ast/watcher` endpoints.

## Verification
- File-touch probe: modify one tracked file, run one incremental pass, and
  confirm `updated == 1` with all other files `unchanged`.
- Error-isolation probe: overwrite one tracked file with unparseable syntax,
  run one pass, and confirm `errors == 1` with other files `unchanged`,
  an error message on the broken record, and the last good `map` kept.
- Unlink probe: delete one tracked file, run one pass, and confirm
  `removed == 1` and the record is pruned.
- Repo gates once shell access returns: `go test ./go/llmapi/ -run TestAstWatcher`,
  `tsc --noEmit`, `./scripts/build_and_verify_all.sh`.
