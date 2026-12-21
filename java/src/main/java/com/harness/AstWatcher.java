package com.harness;

import java.io.IOException;
import java.nio.file.DirectoryStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Incremental live AST filesystem watcher for {@code *.java} files. Keeps one
 * {@link AstParser.FileSyntaxMap} per tracked file and re-parses only files
 * whose (mtime, size) fingerprint changed since the last pass, so a
 * file-touch updates exactly one graph node instead of rebuilding the tree.
 * Poll-based (stdlib only, no new dependencies) so the supervisor loop can
 * drive it. Per-file parse failures are recorded, never fatal.
 * Mirrors {@code schema/ast_watcher_protocol.md}.
 */
public class AstWatcher {

    public enum EventType {
        ADD("add"),
        CHANGE("change"),
        UNLINK("unlink"),
        ERROR("error");

        private final String wire;

        EventType(String wire) {
            this.wire = wire;
        }

        public String wire() {
            return wire;
        }
    }

    public static class FileRecord {
        public String filePath;
        public AstParser.FileSyntaxMap map;
        public long mtimeMs;
        public long sizeBytes;
        public String error;

        public FileRecord(String filePath, AstParser.FileSyntaxMap map,
                          long mtimeMs, long sizeBytes, String error) {
            this.filePath = filePath;
            this.map = map;
            this.mtimeMs = mtimeMs;
            this.sizeBytes = sizeBytes;
            this.error = error;
        }
    }

    public static class WatcherEvent {
        public EventType type;
        public String filePath;
        public String timestamp;

        public WatcherEvent(EventType type, String filePath, String timestamp) {
            this.type = type;
            this.filePath = filePath;
            this.timestamp = timestamp;
        }
    }

    public static class SyncReport {
        public int scanned;
        public int updated;
        public int removed;
        public int unchanged;
        public int errors;
    }

    private static final int MAX_EVENTS = 100;

    private final AstParser parser = new AstParser();
    private final Map<String, FileRecord> records = new HashMap<>();
    private final List<WatcherEvent> events = new ArrayList<>();

    private void emit(EventType type, String filePath) {
        events.add(new WatcherEvent(type, filePath, Instant.now().toString()));
        if (events.size() > MAX_EVENTS) {
            events.subList(0, events.size() - MAX_EVENTS).clear();
        }
    }

    private static long[] fingerprint(Path path) {
        try {
            if (!Files.isRegularFile(path)) {
                return null;
            }
            long mtimeMs = Files.getLastModifiedTime(path).toMillis();
            long sizeBytes = Files.size(path);
            return new long[]{mtimeMs, sizeBytes};
        } catch (IOException e) {
            return null;
        }
    }

    /**
     * Re-parses a single file and refreshes its record. Returns true when the
     * graph node was updated. Missing files prune the record; parse failures
     * are recorded with the last good map kept.
     */
    public boolean syncFile(String filePath) {
        Path path = Paths.get(filePath);
        long[] fp = fingerprint(path);
        if (fp == null) {
            if (records.remove(filePath) != null) {
                emit(EventType.UNLINK, filePath);
            }
            return false;
        }
        EventType kind = records.containsKey(filePath) ? EventType.CHANGE : EventType.ADD;
        FileRecord prior = records.get(filePath);
        try {
            AstParser.FileSyntaxMap map = parser.parseFile(filePath);
            records.put(filePath, new FileRecord(filePath, map, fp[0], fp[1], null));
            emit(kind, filePath);
            return true;
        } catch (Exception e) {
            AstParser.FileSyntaxMap keep = prior != null ? prior.map : null;
            String message = e.getMessage() != null ? e.getMessage() : e.toString();
            records.put(filePath, new FileRecord(filePath, keep, fp[0], fp[1], message));
            emit(EventType.ERROR, filePath);
            return false;
        }
    }

    /** Drops the record for a deleted file. No-op for unknown paths. */
    public boolean removeFile(String filePath) {
        if (records.remove(filePath) != null) {
            emit(EventType.UNLINK, filePath);
            return true;
        }
        return false;
    }

    /**
     * One incremental pass over {@code *.java} files directly inside
     * {@code dirPath}: added/changed files are re-parsed, deleted files are
     * pruned, and fingerprint-clean files are skipped untouched.
     */
    public SyncReport pollForChanges(String dirPath) {
        SyncReport report = new SyncReport();
        Path dir;
        try {
            dir = Paths.get(dirPath).toAbsolutePath().normalize();
        } catch (Exception e) {
            return report;
        }
        Set<String> present = new HashSet<>();
        try (DirectoryStream<Path> stream = Files.newDirectoryStream(dir, "*.java")) {
            for (Path entry : stream) {
                long[] fp = fingerprint(entry);
                if (fp == null) {
                    continue;
                }
                String full = entry.toAbsolutePath().normalize().toString();
                present.add(full);
                report.scanned++;
                FileRecord prior = records.get(full);
                if (prior != null && prior.mtimeMs == fp[0] && prior.sizeBytes == fp[1]) {
                    report.unchanged++;
                    continue;
                }
                if (syncFile(full)) {
                    report.updated++;
                } else {
                    report.errors++;
                }
            }
        } catch (IOException e) {
            return report;
        }
        for (String tracked : new ArrayList<>(records.keySet())) {
            Path parent = Paths.get(tracked).toAbsolutePath().normalize().getParent();
            if (parent != null && parent.equals(dir) && !present.contains(tracked)) {
                records.remove(tracked);
                emit(EventType.UNLINK, tracked);
                report.removed++;
            }
        }
        return report;
    }

    /** Returns the record for one file, or null when untracked. */
    public FileRecord getRecord(String filePath) {
        return records.get(filePath);
    }

    /** Returns all tracked records. */
    public List<FileRecord> getGraph() {
        return new ArrayList<>(records.values());
    }

    /** Returns a copy of the bounded event log. */
    public List<WatcherEvent> getEvents() {
        return new ArrayList<>(events);
    }

    /** Drops all records and events. */
    public void clear() {
        records.clear();
        events.clear();
    }
}
