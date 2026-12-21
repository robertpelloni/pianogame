import fs from "fs";
import path from "path";
import { AstParser, FileSyntaxMap } from "./ast_parser";

export type AstWatcherEventType = "add" | "change" | "unlink" | "error";

export interface AstWatcherFileRecord {
  filePath: string;
  map: FileSyntaxMap | null;
  mtimeMs: number;
  sizeBytes: number;
  error: string | null;
}

export interface AstWatcherEvent {
  type: AstWatcherEventType;
  filePath: string;
  timestamp: string;
}

export interface AstWatcherSyncReport {
  scanned: number;
  updated: number;
  removed: number;
  unchanged: number;
  errors: number;
}

/**
 * Incremental live AST filesystem watcher.
 * Keeps one FileSyntaxMap per tracked *.ts file and re-parses only files
 * whose (mtime, size) fingerprint changed since the last pass, so a
 * file-touch updates exactly one graph node instead of rebuilding the tree.
 * Per-file parse failures are recorded on the record and never fail a sync.
 */
export class AstWatcher {
  private records: Map<string, AstWatcherFileRecord> = new Map();
  private events: AstWatcherEvent[] = [];
  private static readonly maxEvents = 100;

  private emit(type: AstWatcherEventType, filePath: string): void {
    this.events.push({ type, filePath, timestamp: new Date().toISOString() });
    if (this.events.length > AstWatcher.maxEvents) {
      this.events.splice(0, this.events.length - AstWatcher.maxEvents);
    }
  }

  private fingerprint(filePath: string): { mtimeMs: number; sizeBytes: number } | null {
    try {
      const stat = fs.statSync(filePath);
      if (!stat.isFile()) {
        return null;
      }
      return { mtimeMs: stat.mtimeMs, sizeBytes: stat.size };
    } catch {
      return null;
    }
  }

  /**
   * Re-parses a single file and refreshes its record. Returns true when the
   * graph node was updated, false when the file is missing or unparseable
   * (the failure is recorded and an "error" event is emitted).
   */
  public syncFile(filePath: string): boolean {
    const fp = this.fingerprint(filePath);
    if (!fp) {
      const known = this.records.get(filePath);
      if (known) {
        this.records.delete(filePath);
        this.emit("unlink", filePath);
      }
      return false;
    }
    const prior = this.records.get(filePath);
    const kind: AstWatcherEventType = prior ? "change" : "add";
    try {
      const content = fs.readFileSync(filePath, "utf-8");
      const map = AstParser.parseSource(filePath, content);
      this.records.set(filePath, {
        filePath,
        map,
        mtimeMs: fp.mtimeMs,
        sizeBytes: fp.sizeBytes,
        error: null,
      });
      this.emit(kind, filePath);
      return true;
    } catch (err: any) {
      this.records.set(filePath, {
        filePath,
        map: prior?.map ?? null,
        mtimeMs: fp.mtimeMs,
        sizeBytes: fp.sizeBytes,
        error: err?.message ?? String(err),
      });
      this.emit("error", filePath);
      return false;
    }
  }

  /**
   * Removes the record for a file deleted on disk. No-op for unknown paths.
   */
  public removeFile(filePath: string): boolean {
    if (this.records.delete(filePath)) {
      this.emit("unlink", filePath);
      return true;
    }
    return false;
  }

  /**
   * One incremental pass over *.ts files directly inside dirPath:
   * re-parses added/changed files only, prunes records for deleted files,
   * and skips fingerprint-clean files untouched.
   */
  public pollForChanges(dirPath: string): AstWatcherSyncReport {
    dirPath = path.resolve(dirPath);
    const report: AstWatcherSyncReport = {
      scanned: 0,
      updated: 0,
      removed: 0,
      unchanged: 0,
      errors: 0,
    };
    let present: Set<string> = new Set();
    try {
      const entries = fs.readdirSync(dirPath);
      for (const entry of entries) {
        if (!/\.ts$/i.test(entry)) {
          continue;
        }
        const full = path.join(dirPath, entry);
        const fp = this.fingerprint(full);
        if (!fp) {
          continue;
        }
        present.add(full);
        report.scanned += 1;
        const prior = this.records.get(full);
        if (prior && prior.mtimeMs === fp.mtimeMs && prior.sizeBytes === fp.sizeBytes) {
          report.unchanged += 1;
          continue;
        }
        if (this.syncFile(full)) {
          report.updated += 1;
        } else {
          report.errors += 1;
        }
      }
    } catch {
      return report;
    }
    for (const tracked of Array.from(this.records.keys())) {
      if (path.dirname(tracked) === dirPath && !present.has(tracked)) {
        this.records.delete(tracked);
        this.emit("unlink", tracked);
        report.removed += 1;
      }
    }
    return report;
  }

  /**
   * Opt-in live driver: polls dirPath every intervalMs and forwards each
   * report to onReport. Returns a stop function. Manual pollForChanges
   * remains the default; this only drives the same pass on a timer so the
   * dashboard "live sync" wording has a real auto path without changing
   * existing semantics.
   */
  public startAutoSync(
    dirPath: string,
    intervalMs = 5000,
    onReport?: (report: AstWatcherSyncReport) => void,
  ): () => void {
    const timer = setInterval(() => {
      try {
        const report = this.pollForChanges(dirPath);
        if (onReport) {
          onReport(report);
        }
      } catch {
        // Per-file errors are already isolated in pollForChanges; a timer
        // tick must never throw.
      }
    }, intervalMs);
    return () => clearInterval(timer);
  }

  public getRecord(filePath: string): AstWatcherFileRecord | undefined {
    return this.records.get(filePath);
  }

  public getGraph(): AstWatcherFileRecord[] {
    return Array.from(this.records.values());
  }

  public getEvents(): AstWatcherEvent[] {
    return [...this.events];
  }

  public clear(): void {
    this.records.clear();
    this.events = [];
  }
}
