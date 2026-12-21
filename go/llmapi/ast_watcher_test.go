package llmapi

import (
	"os"
	"path/filepath"
	"testing"
	"time"
)

const astWatcherFixture = `package fixture

import "fmt"

type Greeter struct{}

func (g Greeter) Hello() string {
	return fmt.Sprintf("hi")
}
`

func writeWatcherFixture(t *testing.T, dir, name string) string {
	t.Helper()
	full := filepath.Join(dir, name)
	if err := os.WriteFile(full, []byte(astWatcherFixture), 0o644); err != nil {
		t.Fatalf("failed to write fixture: %v", err)
	}
	return full
}

func TestAstWatcherIncrementalSync(t *testing.T) {
	dir := t.TempDir()
	first := writeWatcherFixture(t, dir, "a.go")
	writeWatcherFixture(t, dir, "b.go")

	w := NewAstWatcher()
	firstPass := w.PollForChanges(dir)
	if firstPass.Scanned != 2 || firstPass.Updated != 2 || firstPass.Unchanged != 0 {
		t.Fatalf("expected full first pass (2 scanned/updated), got %+v", firstPass)
	}
	if len(w.GetGraph()) != 2 {
		t.Fatalf("expected 2 tracked records, got %d", len(w.GetGraph()))
	}
	rec := w.GetRecord(first)
	if rec == nil || rec.Map == nil {
		t.Fatalf("expected a parsed graph node for %s", first)
	}
	if len(rec.Map.Definitions) == 0 {
		t.Fatalf("expected definitions in parsed map for %s", first)
	}

	second := w.PollForChanges(dir)
	if second.Unchanged != 2 || second.Updated != 0 || second.Scanned != 2 {
		t.Fatalf("expected clean second pass (2 unchanged), got %+v", second)
	}

	// Touch exactly one file: use os.Chtimes to force a new mtime so the
	// probe does not depend on write granularity.
	mtime := time.Now().Add(2 * time.Second)
	if err := os.Chtimes(first, mtime, mtime); err != nil {
		t.Fatalf("failed to touch fixture: %v", err)
	}
	third := w.PollForChanges(dir)
	if third.Updated != 1 || third.Unchanged != 1 {
		t.Fatalf("expected single-file incremental update, got %+v", third)
	}

	// Error probe: broken syntax records an error but keeps the last good map.
	if err := os.WriteFile(first, []byte("package fixture\nfunc broken( {{"), 0o644); err != nil {
		t.Fatalf("failed to write broken fixture: %v", err)
	}
	errPass := w.PollForChanges(dir)
	if errPass.Errors != 1 || errPass.Updated != 0 || errPass.Unchanged != 1 {
		t.Fatalf("expected single-file error isolation, got %+v", errPass)
	}
	badRec := w.GetRecord(first)
	if badRec == nil || badRec.Error == nil {
		t.Fatalf("expected an error message on the broken file record")
	}
	if badRec.Map == nil || len(badRec.Map.Definitions) == 0 {
		t.Fatalf("expected broken file to keep its last good parsed map")
	}

	// Unlink probe: deleting the touched file must prune exactly its record.
	if err := os.Remove(first); err != nil {
		t.Fatalf("failed to remove fixture: %v", err)
	}
	fourth := w.PollForChanges(dir)
	if fourth.Removed != 1 {
		t.Fatalf("expected 1 removal, got %+v", fourth)
	}
	if w.GetRecord(first) != nil {
		t.Fatalf("expected pruned record for %s", first)
	}
	if len(w.GetEvents()) == 0 {
		t.Fatalf("expected watcher events to be logged")
	}
}
