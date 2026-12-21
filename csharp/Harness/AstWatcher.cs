using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using Microsoft.CodeAnalysis;

namespace Harness
{
    public enum AstWatcherEventType
    {
        Add,
        Change,
        Unlink,
        Error
    }

    public static class AstWatcherEventTypeExtensions
    {
        public static string AsString(this AstWatcherEventType type)
        {
            return type switch
            {
                AstWatcherEventType.Add => "add",
                AstWatcherEventType.Change => "change",
                AstWatcherEventType.Unlink => "unlink",
                AstWatcherEventType.Error => "error",
                _ => "error",
            };
        }
    }

    public class AstWatcherFileRecord
    {
        public string FilePath { get; set; } = string.Empty;
        public FileSyntaxMap? Map { get; set; }
        public long MtimeMs { get; set; }
        public long SizeBytes { get; set; }
        public string? Error { get; set; }
    }

    public class AstWatcherEvent
    {
        public AstWatcherEventType Type { get; set; }
        public string FilePath { get; set; } = string.Empty;
        public string Timestamp { get; set; } = string.Empty;
    }

    public class AstWatcherSyncReport
    {
        public int Scanned { get; set; }
        public int Updated { get; set; }
        public int Removed { get; set; }
        public int Unchanged { get; set; }
        public int Errors { get; set; }
    }

    /// <summary>
    /// Incremental live AST filesystem watcher for *.cs files. Keeps one
    /// FileSyntaxMap per tracked file and re-parses only files whose
    /// (mtime, size) fingerprint changed since the last pass, so a
    /// file-touch updates exactly one graph node instead of rebuilding the
    /// tree. Poll-based so the supervisor loop can drive it with no new
    /// dependencies. Per-file parse failures are recorded, never fatal.
    /// Mirrors schema/ast_watcher_protocol.md.
    /// </summary>
    public class AstWatcher
    {
        private const int MaxEvents = 100;

        private readonly AstParser _parser = new AstParser();
        private readonly Dictionary<string, AstWatcherFileRecord> _records = new Dictionary<string, AstWatcherFileRecord>();
        private readonly List<AstWatcherEvent> _events = new List<AstWatcherEvent>();

        private void Emit(AstWatcherEventType type, string filePath)
        {
            _events.Add(new AstWatcherEvent
            {
                Type = type,
                FilePath = filePath,
                Timestamp = DateTime.UtcNow.ToString("o"),
            });
            if (_events.Count > MaxEvents)
            {
                _events.RemoveRange(0, _events.Count - MaxEvents);
            }
        }

        private static (long mtimeMs, long sizeBytes)? Fingerprint(string filePath)
        {
            try
            {
                var info = new FileInfo(filePath);
                if (!info.Exists)
                {
                    return null;
                }
                var mtimeMs = new DateTimeOffset(File.GetLastWriteTimeUtc(filePath)).ToUnixTimeMilliseconds();
                return (mtimeMs, info.Length);
            }
            catch
            {
                return null;
            }
        }

        /// <summary>
        /// Re-parses a single file and refreshes its record. Returns true when
        /// the graph node was updated. Missing files prune the record; files
        /// with syntax errors are recorded with the last good map kept.
        /// </summary>
        public bool SyncFile(string filePath)
        {
            var fp = Fingerprint(filePath);
            if (fp == null)
            {
                if (_records.Remove(filePath))
                {
                    Emit(AstWatcherEventType.Unlink, filePath);
                }
                return false;
            }

            var kind = _records.ContainsKey(filePath) ? AstWatcherEventType.Change : AstWatcherEventType.Add;
            _records.TryGetValue(filePath, out var prior);

            try
            {
                var map = _parser.ParseFile(filePath);
                // Roslyn is error-tolerant: surface real syntax errors via
                // diagnostics so one broken file cannot poison a sync pass.
                var content = File.ReadAllText(filePath);
                var tree = Microsoft.CodeAnalysis.CSharp.CSharpSyntaxTree.ParseText(content);
                var firstError = tree.GetDiagnostics()
                    .FirstOrDefault(d => d.Severity == DiagnosticSeverity.Error);
                if (firstError != null)
                {
                    _records[filePath] = new AstWatcherFileRecord
                    {
                        FilePath = filePath,
                        Map = prior?.Map,
                        MtimeMs = fp.Value.mtimeMs,
                        SizeBytes = fp.Value.sizeBytes,
                        Error = firstError.ToString(),
                    };
                    Emit(AstWatcherEventType.Error, filePath);
                    return false;
                }

                _records[filePath] = new AstWatcherFileRecord
                {
                    FilePath = filePath,
                    Map = map,
                    MtimeMs = fp.Value.mtimeMs,
                    SizeBytes = fp.Value.sizeBytes,
                    Error = null,
                };
                Emit(kind, filePath);
                return true;
            }
            catch (Exception ex)
            {
                _records[filePath] = new AstWatcherFileRecord
                {
                    FilePath = filePath,
                    Map = prior?.Map,
                    MtimeMs = fp.Value.mtimeMs,
                    SizeBytes = fp.Value.sizeBytes,
                    Error = ex.Message,
                };
                Emit(AstWatcherEventType.Error, filePath);
                return false;
            }
        }

        /// <summary>Drops the record for a deleted file. No-op for unknown paths.</summary>
        public bool RemoveFile(string filePath)
        {
            if (_records.Remove(filePath))
            {
                Emit(AstWatcherEventType.Unlink, filePath);
                return true;
            }
            return false;
        }

        /// <summary>
        /// One incremental pass over *.cs files directly inside dirPath:
        /// added/changed files are re-parsed, deleted files are pruned, and
        /// fingerprint-clean files are skipped untouched.
        /// </summary>
        public AstWatcherSyncReport PollForChanges(string dirPath)
        {
            var report = new AstWatcherSyncReport();
            string fullDir;
            try
            {
                fullDir = Path.GetFullPath(dirPath);
            }
            catch
            {
                return report;
            }

            var present = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            try
            {
                foreach (var file in Directory.GetFiles(fullDir, "*.cs"))
                {
                    var fp = Fingerprint(file);
                    if (fp == null)
                    {
                        continue;
                    }
                    present.Add(file);
                    report.Scanned++;
                    if (_records.TryGetValue(file, out var prior)
                        && prior.MtimeMs == fp.Value.mtimeMs
                        && prior.SizeBytes == fp.Value.sizeBytes)
                    {
                        report.Unchanged++;
                        continue;
                    }
                    if (SyncFile(file))
                    {
                        report.Updated++;
                    }
                    else
                    {
                        report.Errors++;
                    }
                }
            }
            catch
            {
                return report;
            }

            foreach (var tracked in _records.Keys.ToList())
            {
                if (string.Equals(Path.GetDirectoryName(tracked), fullDir, StringComparison.OrdinalIgnoreCase)
                    && !present.Contains(tracked))
                {
                    _records.Remove(tracked);
                    Emit(AstWatcherEventType.Unlink, tracked);
                    report.Removed++;
                }
            }
            return report;
        }

        public AstWatcherFileRecord? GetRecord(string filePath)
        {
            return _records.TryGetValue(filePath, out var rec) ? rec : null;
        }

        public List<AstWatcherFileRecord> GetGraph()
        {
            return _records.Values.ToList();
        }

        public List<AstWatcherEvent> GetEvents()
        {
            return new List<AstWatcherEvent>(_events);
        }

        public void Clear()
        {
            _records.Clear();
            _events.Clear();
        }
    }
}
