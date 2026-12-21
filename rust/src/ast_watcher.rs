use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use crate::ast_parser::FileSyntaxMap;

/// What the watcher observed for one file. Mirrors the Go engine's
/// `AstWatcherEventType` and the shared `schema/ast_watcher_protocol.md`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum AstWatcherEventType {
    Add,
    Change,
    Unlink,
    Error,
}

impl AstWatcherEventType {
    pub fn as_str(&self) -> &'static str {
        match self {
            AstWatcherEventType::Add => "add",
            AstWatcherEventType::Change => "change",
            AstWatcherEventType::Unlink => "unlink",
            AstWatcherEventType::Error => "error",
        }
    }
}

/// One tracked graph node with its sync fingerprint.
#[derive(Debug, Clone)]
pub struct AstWatcherFileRecord {
    pub file_path: String,
    pub map: Option<FileSyntaxMap>,
    pub mtime_ms: i64,
    pub size_bytes: i64,
    pub error: Option<String>,
}

/// One bounded in-memory log entry.
#[derive(Debug, Clone)]
pub struct AstWatcherEvent {
    pub kind: AstWatcherEventType,
    pub file_path: String,
    pub timestamp: String,
}

/// Summary of one incremental pass.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct AstWatcherSyncReport {
    pub scanned: usize,
    pub updated: usize,
    pub removed: usize,
    pub unchanged: usize,
    pub errors: usize,
}

const MAX_AST_WATCHER_EVENTS: usize = 100;

fn unix_seconds_to_iso8601(secs: u64, millis: u32) -> String {
    let days = (secs / 86_400) as i64;
    let rem = secs % 86_400;
    let hour = rem / 3_600;
    let min = (rem % 3_600) / 60;
    let sec = rem % 60;
    // Howard Hinnant's civil_from_days, valid for non-negative day counts.
    let z = days + 719_468;
    let era = z / 146_097;
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1_460 + doe / 36_524 - doe / 146_096) / 365;
    let mut y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    if m <= 2 {
        y += 1;
    }
    format!(
        "{:04}-{:02}-{:02}T{:02}:{:02}:{:02}.{:03}Z",
        y, m, d, hour, min, sec, millis
    )
}

fn now_timestamp() -> String {
    match SystemTime::now().duration_since(UNIX_EPOCH) {
        Ok(d) => unix_seconds_to_iso8601(d.as_secs(), d.subsec_millis()),
        Err(_) => String::from("1970-01-01T00:00:00.000Z"),
    }
}

fn fingerprint_of(path: &Path) -> Option<(i64, i64)> {
    let meta = fs::metadata(path).ok()?;
    if !meta.is_file() {
        return None;
    }
    let mtime_ms = meta
        .modified()
        .ok()?
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0);
    Some((mtime_ms, meta.len() as i64))
}

/// Incremental live AST filesystem watcher for `*.rs` files.
/// Keeps one `FileSyntaxMap` per tracked file and re-parses only files
/// whose `(mtime, size)` fingerprint changed since the last pass, so a
/// file-touch updates exactly one graph node instead of rebuilding the
/// tree. Poll-based (std only, no new dependencies) so the supervisor
/// loop can drive it. Per-file parse failures are recorded, never fatal.
pub struct AstWatcher {
    records: HashMap<String, AstWatcherFileRecord>,
    events: Vec<AstWatcherEvent>,
}

impl AstWatcher {
    pub fn new() -> Self {
        AstWatcher {
            records: HashMap::new(),
            events: Vec::new(),
        }
    }

    fn emit(&mut self, kind: AstWatcherEventType, file_path: &str) {
        self.events.push(AstWatcherEvent {
            kind,
            file_path: file_path.to_string(),
            timestamp: now_timestamp(),
        });
        if self.events.len() > MAX_AST_WATCHER_EVENTS {
            let excess = self.events.len() - MAX_AST_WATCHER_EVENTS;
            self.events.drain(..excess);
        }
    }

    /// Re-parses a single file and refreshes its record. Returns true when
    /// the graph node was updated. Missing files prune the record; parse
    /// failures are recorded with the last good map kept.
    pub fn sync_file(&mut self, file_path: &str) -> bool {
        let path = Path::new(file_path);
        let Some((mtime_ms, size_bytes)) = fingerprint_of(path) else {
            if self.records.remove(file_path).is_some() {
                self.emit(AstWatcherEventType::Unlink, file_path);
            }
            return false;
        };
        let kind = if self.records.contains_key(file_path) {
            AstWatcherEventType::Change
        } else {
            AstWatcherEventType::Add
        };
        match crate::ast_parser::AstParser::parse_file(file_path) {
            Ok(parsed) => {
                self.records.insert(
                    file_path.to_string(),
                    AstWatcherFileRecord {
                        file_path: file_path.to_string(),
                        map: Some(parsed),
                        mtime_ms,
                        size_bytes,
                        error: None,
                    },
                );
                self.emit(kind, file_path);
                true
            }
            Err(e) => {
                let keep = self
                    .records
                    .get(file_path)
                    .and_then(|r| r.map.clone());
                self.records.insert(
                    file_path.to_string(),
                    AstWatcherFileRecord {
                        file_path: file_path.to_string(),
                        map: keep,
                        mtime_ms,
                        size_bytes,
                        error: Some(e.to_string()),
                    },
                );
                self.emit(AstWatcherEventType::Error, file_path);
                false
            }
        }
    }

    /// Drops the record for a deleted file. No-op for unknown paths.
    pub fn remove_file(&mut self, file_path: &str) -> bool {
        if self.records.remove(file_path).is_some() {
            self.emit(AstWatcherEventType::Unlink, file_path);
            true
        } else {
            false
        }
    }

    /// One incremental pass over `*.rs` files directly inside `dir_path`:
    /// added/changed files are re-parsed, deleted files are pruned, and
    /// fingerprint-clean files are skipped untouched.
    pub fn poll_for_changes(&mut self, dir_path: &str) -> AstWatcherSyncReport {
        let mut report = AstWatcherSyncReport::default();
        let dir = Path::new(dir_path);
        let entries = match fs::read_dir(dir) {
            Ok(e) => e,
            Err(_) => return report,
        };
        let mut present: Vec<String> = Vec::new();
        for entry in entries.flatten() {
            let p = entry.path();
            let is_rs = p
                .extension()
                .and_then(|e| e.to_str())
                .map(|e| e.eq_ignore_ascii_case("rs"))
                .unwrap_or(false);
            if !is_rs {
                continue;
            }
            let full = p.to_string_lossy().to_string();
            let Some((mtime_ms, size_bytes)) = fingerprint_of(&p) else {
                continue;
            };
            present.push(full.clone());
            report.scanned += 1;
            if let Some(prior) = self.records.get(&full) {
                if prior.mtime_ms == mtime_ms && prior.size_bytes == size_bytes {
                    report.unchanged += 1;
                    continue;
                }
            }
            if self.sync_file(&full) {
                report.updated += 1;
            } else {
                report.errors += 1;
            }
        }
        // Prune records for files in this directory that vanished from disk.
        let tracked: Vec<String> = self.records.keys().cloned().collect();
        for key in tracked {
            let in_dir = Path::new(&key)
                .parent()
                .map(|par| par == dir)
                .unwrap_or(false);
            if in_dir && !present.contains(&key) && fs::metadata(&key).is_err() {
                self.records.remove(&key);
                self.emit(AstWatcherEventType::Unlink, &key);
                report.removed += 1;
            }
        }
        report
    }

    /// Returns the record for one file, or None when untracked.
    pub fn get_record(&self, file_path: &str) -> Option<&AstWatcherFileRecord> {
        self.records.get(file_path)
    }

    /// Returns all tracked records.
    pub fn get_graph(&self) -> Vec<&AstWatcherFileRecord> {
        self.records.values().collect()
    }

    /// Returns a copy of the bounded event log.
    pub fn get_events(&self) -> Vec<AstWatcherEvent> {
        self.events.clone()
    }

    /// Drops all records and events.
    pub fn clear(&mut self) {
        self.records.clear();
        self.events.clear();
    }
}

impl Default for AstWatcher {
    fn default() -> Self {
        Self::new()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicU64, Ordering};

    static COUNTER: AtomicU64 = AtomicU64::new(0);

    const FIXTURE: &str = r#"use std::fmt;

pub struct Greeter;

impl Greeter {
    pub fn hello(&self) -> String {
        fmt::format(format_args!("hi"))
    }
}
"#;

    fn setup_two_files() -> (PathBuf, PathBuf, PathBuf) {
        let id = COUNTER.fetch_add(1, Ordering::SeqCst);
        let dir = std::env::temp_dir().join(format!(
            "ast-watcher-rs-{}-{}",
            std::process::id(),
            id
        ));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).expect("create temp watcher dir");
        let first = dir.join("a.rs");
        let second = dir.join("b.rs");
        fs::write(&first, FIXTURE).expect("write fixture a.rs");
        fs::write(&second, FIXTURE).expect("write fixture b.rs");
        (dir, first, second)
    }

    fn teardown(dir: &Path) {
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn timestamp_is_iso8601() {
        assert_eq!(
            super::unix_seconds_to_iso8601(0, 0),
            "1970-01-01T00:00:00.000Z"
        );
        assert_eq!(
            super::unix_seconds_to_iso8601(1_700_000_000, 0),
            "2023-11-14T22:13:20.000Z"
        );
        let now = super::now_timestamp();
        assert!(now.ends_with('Z'), "timestamp should end with Z: {now}");
        assert!(now.contains('T'), "timestamp should contain T: {now}");
    }

    #[test]
    fn incremental_sync() {
        let (dir, first, _second) = setup_two_files();
        let dir_s = dir.to_string_lossy().to_string();
        let first_s = first.to_string_lossy().to_string();
        let mut w = AstWatcher::new();

        // First pass parses everything.
        let pass1 = w.poll_for_changes(&dir_s);
        assert_eq!(pass1.scanned, 2, "first pass should scan 2 files");
        assert_eq!(pass1.updated, 2, "first pass should update 2 files");
        assert_eq!(pass1.unchanged, 0, "first pass should have 0 unchanged");
        assert_eq!(w.get_graph().len(), 2, "should track 2 records");
        let rec = w.get_record(&first_s).expect("record for a.rs");
        assert!(rec.map.is_some(), "expected a parsed graph node");
        assert!(
            !rec.map.as_ref().unwrap().definitions.is_empty(),
            "expected definitions in parsed map"
        );

        // Clean second pass skips fingerprint-identical files.
        let pass2 = w.poll_for_changes(&dir_s);
        assert_eq!(pass2.scanned, 2);
        assert_eq!(pass2.updated, 0);
        assert_eq!(pass2.unchanged, 2);

        // Touch exactly one file (append a comment so size+mtime change);
        // exactly one node must update.
        let touched = format!("{}\n// touch\n", FIXTURE);
        fs::write(&first, touched).expect("touch fixture");
        let pass3 = w.poll_for_changes(&dir_s);
        assert_eq!(pass3.updated, 1, "touch should update exactly 1 file");
        assert_eq!(pass3.unchanged, 1, "touch should leave 1 file unchanged");

        // Broken syntax records an error but keeps the last good map.
        fs::write(&first, "fn broken( {{").expect("write broken fixture");
        let err_pass = w.poll_for_changes(&dir_s);
        assert_eq!(err_pass.errors, 1, "broken syntax yields 1 error");
        assert_eq!(err_pass.updated, 0);
        assert_eq!(err_pass.unchanged, 1);
        let bad = w.get_record(&first_s).expect("record for broken file");
        assert!(bad.error.is_some(), "expected an error message");
        assert!(
            bad.map.as_ref().map(|m| !m.definitions.is_empty()).unwrap_or(false),
            "broken file should keep its last good parsed map"
        );

        // Deleting the touched file prunes exactly its record.
        fs::remove_file(&first).expect("remove fixture");
        let pass4 = w.poll_for_changes(&dir_s);
        assert_eq!(pass4.removed, 1, "delete should remove 1 record");
        assert!(w.get_record(&first_s).is_none(), "record should be pruned");
        assert!(!w.get_events().is_empty(), "expected watcher events");

        teardown(&dir);
    }
}
