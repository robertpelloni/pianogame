package llmapi

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"time"
)

// AstWatcherEventType describes what the watcher observed for one file.
type AstWatcherEventType string

const (
	AstWatcherAdd    AstWatcherEventType = "add"
	AstWatcherChange AstWatcherEventType = "change"
	AstWatcherUnlink AstWatcherEventType = "unlink"
	AstWatcherError  AstWatcherEventType = "error"
)

// AstWatcherFileRecord is one tracked graph node with its sync fingerprint.
type AstWatcherFileRecord struct {
	FilePath  string         `json:"filePath"`
	Map       *FileSyntaxMap `json:"map"`
	MtimeMs   int64          `json:"mtimeMs"`
	SizeBytes int64          `json:"sizeBytes"`
	Error     *string        `json:"error"`
}

// AstWatcherEvent is one bounded in-memory log entry.
type AstWatcherEvent struct {
	Type      AstWatcherEventType `json:"type"`
	FilePath  string              `json:"filePath"`
	Timestamp string              `json:"timestamp"`
}

// AstWatcherSyncReport summarizes one incremental pass.
type AstWatcherSyncReport struct {
	Scanned   int `json:"scanned"`
	Updated   int `json:"updated"`
	Removed   int `json:"removed"`
	Unchanged int `json:"unchanged"`
	Errors    int `json:"errors"`
}

const maxAstWatcherEvents = 100

// AstWatcher keeps one FileSyntaxMap per tracked *.go file and re-parses
// only files whose (mtime, size) fingerprint changed since the last pass.
// Poll-based (stdlib only) so the supervisor loop can drive it with no new
// dependencies. Per-file parse failures are recorded, never fatal.
type AstWatcher struct {
	parser  *AstParser
	records map[string]*AstWatcherFileRecord
	events  []AstWatcherEvent
}

// NewAstWatcher creates an empty watcher backed by the Go AST parser.
func NewAstWatcher() *AstWatcher {
	return &AstWatcher{
		parser:  NewAstParser(),
		records: make(map[string]*AstWatcherFileRecord),
		events:  make([]AstWatcherEvent, 0),
	}
}

func (w *AstWatcher) emit(t AstWatcherEventType, filePath string) {
	w.events = append(w.events, AstWatcherEvent{
		Type:      t,
		FilePath:  filePath,
		Timestamp: time.Now().UTC().Format(time.RFC3339),
	})
	if len(w.events) > maxAstWatcherEvents {
		w.events = w.events[len(w.events)-maxAstWatcherEvents:]
	}
}

func fingerprintSizeMtime(info os.FileInfo) (mtimeMs, sizeBytes int64) {
	return info.ModTime().UnixMilli(), info.Size()
}

// SyncFile re-parses a single file and refreshes its record. It returns true
// when the graph node was updated. Missing files prune the record; parse
// failures are recorded with the last good map kept.
func (w *AstWatcher) SyncFile(filePath string) bool {
	info, err := os.Stat(filePath)
	if err != nil {
		if _, known := w.records[filePath]; known {
			delete(w.records, filePath)
			w.emit(AstWatcherUnlink, filePath)
		}
		return false
	}
	if info.IsDir() {
		return false
	}
	mtimeMs, sizeBytes := fingerprintSizeMtime(info)
	_, prior := w.records[filePath]
	kind := AstWatcherAdd
	if prior {
		kind = AstWatcherChange
	}
	parsed, perr := w.parser.ParseFile(filePath)
	if perr != nil {
		msg := perr.Error()
		var keep *FileSyntaxMap
		if prior {
			keep = w.records[filePath].Map
		}
		w.records[filePath] = &AstWatcherFileRecord{
			FilePath:  filePath,
			Map:       keep,
			MtimeMs:   mtimeMs,
			SizeBytes: sizeBytes,
			Error:     &msg,
		}
		w.emit(AstWatcherError, filePath)
		return false
	}
	w.records[filePath] = &AstWatcherFileRecord{
		FilePath:  filePath,
		Map:       parsed,
		MtimeMs:   mtimeMs,
		SizeBytes: sizeBytes,
		Error:     nil,
	}
	w.emit(kind, filePath)
	return true
}

// RemoveFile drops the record for a deleted file. No-op for unknown paths.
func (w *AstWatcher) RemoveFile(filePath string) bool {
	if _, known := w.records[filePath]; known {
		delete(w.records, filePath)
		w.emit(AstWatcherUnlink, filePath)
		return true
	}
	return false
}

// PollForChanges runs one incremental pass over *.go files directly inside
// dirPath: added/changed files are re-parsed, deleted files are pruned, and
// fingerprint-clean files are skipped untouched.
func (w *AstWatcher) PollForChanges(dirPath string) AstWatcherSyncReport {
	dirPath = filepath.Clean(dirPath)
	report := AstWatcherSyncReport{}
	entries, err := os.ReadDir(dirPath)
	if err != nil {
		return report
	}
	present := make(map[string]struct{}, len(entries))
	for _, entry := range entries {
		if entry.IsDir() || !strings.HasSuffix(strings.ToLower(entry.Name()), ".go") {
			continue
		}
		full := filepath.Join(dirPath, entry.Name())
		info, serr := os.Stat(full)
		if serr != nil || info.IsDir() {
			continue
		}
		present[full] = struct{}{}
		report.Scanned++
		mtimeMs, sizeBytes := fingerprintSizeMtime(info)
		if prior, known := w.records[full]; known && prior.MtimeMs == mtimeMs && prior.SizeBytes == sizeBytes {
			report.Unchanged++
			continue
		}
		if w.SyncFile(full) {
			report.Updated++
		} else {
			report.Errors++
		}
	}
	for tracked := range w.records {
		if filepath.Dir(tracked) == dirPath {
			if _, ok := present[tracked]; !ok {
				delete(w.records, tracked)
				w.emit(AstWatcherUnlink, tracked)
				report.Removed++
			}
		}
	}
	return report
}

// StartAutoSync is the opt-in live driver: it polls dirPath every interval
// in the background and forwards each report to onReport. Manual
// PollForChanges remains the default; this only drives the same pass on a
// ticker so supervisor or dashboard hosts have a real auto path. The
// returned stop function cancels the loop.
func (w *AstWatcher) StartAutoSync(ctx context.Context, dirPath string, interval time.Duration, onReport func(AstWatcherSyncReport)) context.CancelFunc {
	child, cancel := context.WithCancel(ctx)
	go func() {
		ticker := time.NewTicker(interval)
		defer ticker.Stop()
		for {
			select {
			case <-child.Done():
				return
			case <-ticker.C:
				report := w.PollForChanges(dirPath)
				if onReport != nil {
					onReport(report)
				}
			}
		}
	}()
	return cancel
}

// GetRecord returns the record for one file, or nil when untracked.
func (w *AstWatcher) GetRecord(filePath string) *AstWatcherFileRecord {
	return w.records[filePath]
}

// GetGraph returns all tracked records.
func (w *AstWatcher) GetGraph() []*AstWatcherFileRecord {
	out := make([]*AstWatcherFileRecord, 0, len(w.records))
	for _, rec := range w.records {
		out = append(out, rec)
	}
	return out
}

// GetEvents returns a copy of the bounded event log.
func (w *AstWatcher) GetEvents() []AstWatcherEvent {
	out := make([]AstWatcherEvent, len(w.events))
	copy(out, w.events)
	return out
}

// Clear drops all records and events.
func (w *AstWatcher) Clear() {
	w.records = make(map[string]*AstWatcherFileRecord)
	w.events = make([]AstWatcherEvent, 0)
}
