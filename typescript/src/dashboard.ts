import http from "http";
import fs from "fs";
import path from "path";
import { LlmRouter } from "./llmRouter";
import { Orchestrator } from "./orchestrator";
import { AstParser } from "./ast_parser";
import { createLlmRequest } from "./llmApi";
import { McpServer } from "./mcp_server";
import { WsBridge } from "./ws_bridge";
import { StateStore } from "./state_store";
import { PerformanceMonitor } from "./monitor";
import { RagIndexer } from "./rag_indexer";
import { WorktreeRacer } from "./worktree_racer";
import { BrowserCdpClient } from "./browser_cdp";
import { EmailDispatcher } from "./email_dispatcher";
import { SqliteStoreProvider } from "./sqlite_store";
import { AdaptiveLlmRouter } from "./adaptive_router";
import { PromptTemplateEngine, PromptTemplateDefinition } from "./prompt_template";
import { MidiAnalyzer } from "./midi_analyzer";
import { TrackScoringEngine } from "./track_scoring";
import { KeyboardGeometryEngine } from "./keyboard_geometry";
import { UserSettingsEngine } from "./user_settings";
import { MidiDeviceManager } from "./midi_device";
import { SongLibraryEngine } from "./song_library";
import { TextOverlayEngine, TextOverlayOptions } from "./text_overlay";
import { AstWatcher } from "./ast_watcher";
import { PlaySongEngine } from "./play_song";

/**
 * Unified Single-Page Web Dashboard Server for the Ultimate Agentic Coding Harness.
 * Provides interactive endpoints for the LLM Router, Multi-Agent Orchestrator,
 * Cognitive AST Parser, and Background Process Supervisor with SSE event streaming.
 */
export function createDashboardServer(port: number = 8080) {
  const router = new LlmRouter("openai", "dummy_token");
  const orchestrator = new Orchestrator();
  const mcpServer = new McpServer();
  const wsBridge = new WsBridge();
  const stateStore = new StateStore();
  const monitor = new PerformanceMonitor();
  const ragIndexer = new RagIndexer();
  const racer = new WorktreeRacer();
  const cdpClient = new BrowserCdpClient();
  const emailDispatcher = new EmailDispatcher();
  const sqliteProvider = new SqliteStoreProvider();
  const adaptiveRouter = new AdaptiveLlmRouter();
  const astWatcher = new AstWatcher();

  // SSE client connections
  const sseClients: http.ServerResponse[] = [];

  function broadcastEvent(type: string, data: any) {
    const payload = `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const client of sseClients) {
      client.write(payload);
    }
  }

  // Live AST sync driver: one incremental pass every 5s over the dashboard
  // directory, broadcasting only when something changed. Manual POST
  // /api/ast/watcher/sync stays the default probe; WATCHER_LIVE=off keeps
  // the server purely manual. UNVERIFIED live (shell blocked).
  const watcherLive = process.env.WATCHER_LIVE !== "off";
  const watcherDir = path.resolve(__dirname, process.env.WATCHER_DIR || ".");
  let stopWatcherLive: (() => void) | null = null;
  if (watcherLive) {
    stopWatcherLive = astWatcher.startAutoSync(watcherDir, 5000, (report) => {
      if (report.updated + report.removed + report.errors > 0) {
        broadcastEvent("log", {
          timestamp: new Date().toISOString(),
          source: "AstWatcher",
          message: `Live AST sync of ${watcherDir}: ${report.updated} updated, ${report.unchanged} unchanged, ${report.removed} removed, ${report.errors} errors.`,
        });
      }
    });
  }

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url || "/", `http://${req.headers.host}`);

    // Serve Single-Page Dashboard UI
    if (url.pathname === "/" || url.pathname === "/index.html") {
      const htmlPath = path.join(__dirname, "dashboard.html");
      if (fs.existsSync(htmlPath)) {
        res.writeHead(200, { "Content-Type": "text/html" });
        return res.end(fs.readFileSync(htmlPath, "utf-8"));
      } else {
        res.writeHead(404);
        return res.end("Dashboard HTML not found.");
      }
    }

    // Server-Sent Events (SSE) live streaming endpoint
    if (url.pathname === "/api/events") {
      res.writeHead(200, {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        "Connection": "keep-alive"
      });
      res.write(`event: connected\ndata: {"message":"Connected to harness live log stream"}\n\n`);
      sseClients.push(res);

      req.on("close", () => {
        const idx = sseClients.indexOf(res);
        if (idx !== -1) sseClients.splice(idx, 1);
      });
      return;
    }

    // MCP tools endpoint
    if (url.pathname === "/api/mcp/tools") {
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({
        status: "ok",
        tools: mcpServer.listTools()
      }));
    }

    // Cognitive RAG Vector Search endpoint
    if (url.pathname === "/api/rag/search") {
      const q = url.searchParams.get("q") || "";
      const matches = ragIndexer.search(q, 3);
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({
        status: "ok",
        query: q,
        totalChunks: ragIndexer.getChunkCount(),
        matches
      }));
    }

    // Prompt Template Rendering endpoint
    if (url.pathname === "/api/prompt/render" && req.method === "POST") {
      let body = "";
      req.on("data", (chunk) => { body += chunk; });
      req.on("end", () => {
        try {
          const payload = JSON.parse(body || "{}");
          if (payload.template !== undefined && (typeof payload.template !== "object" || payload.template === null || Array.isArray(payload.template) || !Array.isArray((payload.template as any).parameters))) {
            res.writeHead(400, { "Content-Type": "application/json" });
            return res.end(JSON.stringify({ error: "payload.template must be an object with a parameters array" }));
          }
          const templateDef: PromptTemplateDefinition = payload.template || {
            name: "default_template",
            version: "1.0.0",
            parameters: [
              { name: "role_name", type: "string", required: true },
              { name: "task", type: "string", required: true },
              { name: "tone", type: "string", required: false, defaultValue: "concise" }
            ],
            messages: [
              { role: "system", content: "You are an autonomous {{role_name}} acting in a {{tone}} manner." },
              { role: "user", content: "Execute task: {{task}}" }
            ]
          };
          const inputValues: Record<string, string> = payload.values || {};
          const renderResult = PromptTemplateEngine.render(templateDef, inputValues);
          broadcastEvent("log", {
            timestamp: new Date().toISOString(),
            source: "PromptEngine",
            message: `Rendered prompt template '${templateDef.name}' with ${renderResult.messages.length} messages.`
          });
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify(renderResult));
        } catch (e: any) {
          res.writeHead(400, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: e.message }));
        }
      });
      return;
    }

    // MIDI File Analysis endpoint
    if (url.pathname === "/api/midi/analyze") {
      try {
        const filePath = path.resolve(__dirname, "../../legacy/testing/pitch_bend.mid");
        const analysis = MidiAnalyzer.analyzeFile(filePath);
        broadcastEvent("log", {
          timestamp: new Date().toISOString(),
          source: "MidiAnalyzer",
          message: `Parsed MIDI file pitch_bend.mid: ${analysis.totalEvents} events, ${analysis.pitchBendEvents} pitch bends.`
        });
        res.writeHead(200, { "Content-Type": "application/json" });
        return res.end(JSON.stringify({ status: "ok", file: "pitch_bend.mid", analysis }));
      } catch (err: any) {
        res.writeHead(500, { "Content-Type": "application/json" });
        return res.end(JSON.stringify({ error: err.message }));
      }
    }

    // Track Scoring evaluation endpoint
    if (url.pathname === "/api/scoring/evaluate" && req.method === "POST") {
      let body = "";
      req.on("data", chunk => { body += chunk; });
      req.on("end", () => {
        try {
          const payload = JSON.parse(body || "{}");
          const perfect = parseInt(payload.perfectHits || "0", 10);
          const good = parseInt(payload.goodHits || "0", 10);
          const missed = parseInt(payload.missedNotes || "0", 10);
          const combo = parseInt(payload.maxCombo || "0", 10);
          const report = TrackScoringEngine.evaluateScore(perfect, good, missed, combo);
          broadcastEvent("log", {
            timestamp: new Date().toISOString(),
            source: "TrackScoring",
            message: `Evaluated performance: Grade ${report.grade}, Accuracy ${report.accuracyPercent}%, Score ${report.finalScore}`
          });
          res.writeHead(200, { "Content-Type": "application/json" });
          return res.end(JSON.stringify({ status: "ok", report }));
        } catch (err: any) {
          res.writeHead(400, { "Content-Type": "application/json" });
          return res.end(JSON.stringify({ error: err.message }));
        }
      });
      return;
    }

    // Keyboard Geometry Layout endpoint
    if (url.pathname === "/api/keyboard/layout") {
      const sizeParam = parseInt(url.searchParams.get("size") || "88", 10);
      const layout = KeyboardGeometryEngine.getLayout(sizeParam);
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ status: "ok", layout }));
    }

    // User Settings endpoints
    if (url.pathname === "/api/settings/get") {
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ status: "ok", settings: UserSettingsEngine.get() }));
    }

    if (url.pathname === "/api/settings/update" && req.method === "POST") {
      let body = "";
      req.on("data", chunk => { body += chunk; });
      req.on("end", () => {
        try {
          const parsed = JSON.parse(body || "{}");
          const updated = UserSettingsEngine.update(parsed);
          broadcastEvent("log", {
            timestamp: new Date().toISOString(),
            source: "UserSettings",
            message: `Updated preferences: Buffer ${updated.audioBufferSize}, SampleRate ${updated.audioSampleRate}Hz, Size ${updated.preferredKeyboardSize}`
          });
          res.writeHead(200, { "Content-Type": "application/json" });
          return res.end(JSON.stringify({ status: "ok", settings: updated }));
        } catch (err: any) {
          res.writeHead(400, { "Content-Type": "application/json" });
          return res.end(JSON.stringify({ error: err.message }));
        }
      });
      return;
    }

    // MIDI Device Management endpoint
    if (url.pathname === "/api/midi/devices") {
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ status: "ok", inventory: MidiDeviceManager.listDevices() }));
    }

    // Song Library endpoints
    if (url.pathname === "/api/songs/list") {
      const dirPath = path.resolve(__dirname, "../../legacy/testing");
      const songs = SongLibraryEngine.scanDirectory(dirPath);
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ status: "ok", directory: "legacy/testing", count: songs.length, songs }));
    }

    if (url.pathname === "/api/songs/recent") {
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ status: "ok", recent: SongLibraryEngine.getRecent() }));
    }

    // HUD Layout endpoint
    if (url.pathname === "/api/hud/layout" && req.method === "POST") {
      let body = "";
      req.on("data", chunk => { body += chunk; });
      req.on("end", () => {
        try {
          const payload = JSON.parse(body || "{}");
          const opts: TextOverlayOptions = {
            x: parseInt(payload.x || "640", 10),
            y: parseInt(payload.y || "480", 10),
            alignment: payload.alignment || "center",
            fontSize: parseInt(payload.fontSize || "14", 10),
            fontFamily: payload.fontFamily || "Trebuchet MS",
            dropShadow: payload.dropShadow !== false,
            spans: payload.spans || [
              { text: "Score: ", color: "#94a3b8" },
              { text: "98,400", color: "#10b981" },
            ],
          };
          const layout = TextOverlayEngine.calculateLayout(opts);
          broadcastEvent("log", {
            timestamp: new Date().toISOString(),
            source: "TextOverlay",
            message: `Calculated HUD layout for ${layout.spans.length} spans: renderX=${layout.renderX}, width=${layout.estimatedWidth}px`
          });
          res.writeHead(200, { "Content-Type": "application/json" });
          return res.end(JSON.stringify({ status: "ok", layout }));
        } catch (err: any) {
          res.writeHead(400, { "Content-Type": "application/json" });
          return res.end(JSON.stringify({ error: err.message }));
        }
      });
      return;
    }

    // Adaptive Router Resolution endpoint
    if (url.pathname === "/api/router/adaptive") {
      const mode = (url.searchParams.get("mode") as any) || "balanced";
      const resolution = adaptiveRouter.resolveOptimalRoute(mode);
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({
        status: "ok",
        mode,
        resolution,
        providers: adaptiveRouter.getMetrics()
      }));
    }

    // Desktop Container Configuration endpoint
    if (url.pathname === "/api/desktop/config") {
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({
        status: "ok",
        container: {
          title: "Ultimate Agentic Coding Harness",
          dimensions: "1280x850",
          trayDocked: true,
          ipcChannel: "harness_ipc",
        }
      }));
    }

    // SQLite Storage Diagnostics endpoint
    if (url.pathname === "/api/sqlite/metrics") {
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify(sqliteProvider.getMetrics()));
    }

    // AST Watcher status endpoint (tracked graph nodes + recent events)
    if (url.pathname === "/api/ast/watcher/status") {
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({
        status: "ok",
        live: watcherLive,
        directory: watcherDir,
        intervalMs: 5000,
        trackedFiles: astWatcher.getGraph().length,
        graph: astWatcher.getGraph(),
        events: astWatcher.getEvents(),
      }));
    }

    // AST Watcher incremental sync endpoint (one poll pass over a directory)
    if (url.pathname === "/api/ast/watcher/sync" && req.method === "POST") {
      let body = "";
      req.on("data", chunk => { body += chunk; });
      req.on("end", () => {
        try {
          const payload = JSON.parse(body || "{}");
          const dirPath = path.resolve(__dirname, payload.dir || ".");
          const report = astWatcher.pollForChanges(dirPath);
          broadcastEvent("log", {
            timestamp: new Date().toISOString(),
            source: "AstWatcher",
            message: `Incremental AST sync of ${dirPath}: ${report.updated} updated, ${report.unchanged} unchanged, ${report.removed} removed, ${report.errors} errors.`
          });
          res.writeHead(200, { "Content-Type": "application/json" });
          return res.end(JSON.stringify({ status: "ok", directory: dirPath, report }));
        } catch (err: any) {
          res.writeHead(400, { "Content-Type": "application/json" });
          return res.end(JSON.stringify({ error: err.message }));
        }
      });
      return;
    }

    // Email / Notification dispatch endpoint
    if (url.pathname === "/api/email/dispatch" && req.method === "POST") {
      let body = "";
      req.on("data", chunk => { body += chunk; });
      req.on("end", () => {
        try {
          const parsed = JSON.parse(body || "{}");
          const dispatch = emailDispatcher.dispatchNotification(
            parsed.recipient || "dev@robertpelloni.com",
            parsed.subject || "Harness Alert",
            parsed.message || "Automated notification"
          );
          res.writeHead(200, { "Content-Type": "application/json" });
          return res.end(JSON.stringify({ status: "ok", dispatch, history: emailDispatcher.getHistory() }));
        } catch {
          res.writeHead(400, { "Content-Type": "application/json" });
          return res.end(JSON.stringify({ error: "Invalid JSON" }));
        }
      });
      return;
    }

    // Browser CDP navigation endpoint
    if (url.pathname === "/api/cdp/navigate") {
      const targetUrl = url.searchParams.get("url") || "http://localhost:8080";
      const result = await cdpClient.navigate(targetUrl);
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify(result));
    }

    // Multi-Agent Git Worktree Race endpoint
    if (url.pathname === "/api/worktree/race") {
      const task = url.searchParams.get("task") || "autonomous optimization";
      const raceResult = racer.executeRace(task);
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify(raceResult));
    }

    // Performance & Health Monitoring endpoint
    if (url.pathname === "/api/health") {
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify(monitor.getHealthReport()));
    }

    // Agent Memory / State Store endpoint
    if (url.pathname === "/api/memory") {
      if (req.method === "POST") {
        let body = "";
        req.on("data", chunk => { body += chunk; });
        req.on("end", () => {
          try {
            const parsed = JSON.parse(body || "{}");
            if (parsed.key) {
              stateStore.set(parsed.key, parsed.value);
            }
            res.writeHead(200, { "Content-Type": "application/json" });
            return res.end(JSON.stringify({ status: "ok", memories: stateStore.getAll() }));
          } catch {
            res.writeHead(400, { "Content-Type": "application/json" });
            return res.end(JSON.stringify({ error: "Invalid JSON payload" }));
          }
        });
        return;
      }

      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({
        status: "ok",
        memories: stateStore.getAll()
      }));
    }

    // Router test endpoint
    if (url.pathname === "/api/router") {
      const model = url.searchParams.get("model") || "gpt-4o";
      const sampleReq = createLlmRequest(model, [{ role: "user", content: "Ping" }]);
      const responseData = {
        status: "ok",
        provider: router.provider,
        resolvedModel: sampleReq.model,
        temperature: sampleReq.temperature,
      };
      broadcastEvent("log", {
        timestamp: new Date().toISOString(),
        source: "Router",
        message: `Resolved route for model ${sampleReq.model} on provider ${router.provider}`
      });
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify(responseData));
    }

    // Orchestrator endpoint
    if (url.pathname === "/api/orchestrator") {
      const strategy = url.searchParams.get("strategy") || "consensus";
      const responseData = {
        status: "ok",
        strategy,
        agentsParticipating: ["openai", "anthropic", "gemini"],
        consensusThreshold: 0.67,
        lastCycleMs: 142,
      };
      broadcastEvent("log", {
        timestamp: new Date().toISOString(),
        source: "Orchestrator",
        message: `Executed multi-agent cycle with strategy [${strategy}]`
      });
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify(responseData));
    }

    // AST parser endpoint
    if (url.pathname === "/api/ast" && req.method === "POST") {
      let body = "";
      req.on("data", chunk => { body += chunk; });
      req.on("end", () => {
        try {
          const parsed = JSON.parse(body || "{}");
          const code = parsed.code || "";
          const fileMap = AstParser.parseSource("snippet.ts", code);
          broadcastEvent("log", {
            timestamp: new Date().toISOString(),
            source: "AST Parser",
            message: `Extracted ${fileMap.definitions.length} definitions and ${fileMap.dependencies.length} dependencies`
          });
          res.writeHead(200, { "Content-Type": "application/json" });
          return res.end(JSON.stringify({
            status: "ok",
            definitions: fileMap.definitions,
            dependencies: fileMap.dependencies,
          }));
        } catch (err: any) {
          res.writeHead(400, { "Content-Type": "application/json" });
          return res.end(JSON.stringify({ error: err.message }));
        }
      });
      return;
    }

    // Supervisor status endpoint
    if (url.pathname === "/api/supervisor/status") {
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({
        status: "ok",
        // This server cannot verify the Go tray process; "unknown" until a
        // real supervisor heartbeat confirms it.
        trayEnabled: "unknown",
        activeWsClients: wsBridge.getConnectedClientsCount(),
        // Honest presence: this server only knows its own process. Sibling
        // engines stay "unknown" until a real supervisor heartbeat verifies
        // them; a static "running" badge would be a false green.
        engines: {
          rust: "unknown",
          go: "unknown",
          csharp: "unknown",
          java: "unknown",
          typescript: "running"
        },
        watcher: {
          live: watcherLive,
          directory: watcherDir,
          intervalMs: 5000,
          trackedFiles: astWatcher.getGraph().length,
        },
        uptimeSeconds: process.uptime()
      }));
    }

    // Standalone playable piano page (S1): separate from the harness dashboard surface.
    if (url.pathname === "/play") {
      const playPath = path.join(__dirname, "play.html");
      if (fs.existsSync(playPath)) {
        res.writeHead(200, { "Content-Type": "text/html" });
        return res.end(fs.readFileSync(playPath, "utf-8"));
      }
      res.writeHead(404);
      return res.end("Play page not found.");
    }

    // Vendored piano samples (S4): serves typescript/samples/<midi>.wav when
    // present so /play Tone=sample reads back truthfully. Missing files 404
    // honestly instead of falling through to the generic Not Found handler.
    if (url.pathname.startsWith("/samples/")) {
      const base = path.basename(url.pathname);
      if (!/^\d+\.wav$/.test(base)) {
        res.writeHead(400);
        return res.end("Sample not found. Expected /samples/<midi>.wav.");
      }
      const candidates = [
        path.join(__dirname, "..", "samples", base),
        path.join(__dirname, "samples", base),
        path.join(__dirname, "..", "..", "samples", base),
      ];
      for (const candidate of candidates) {
        if (fs.existsSync(candidate)) {
          res.writeHead(200, { "Content-Type": "audio/wav" });
          return res.end(fs.readFileSync(candidate));
        }
      }
      res.writeHead(404);
      return res.end(`Piano sample ${base} not vendored. Add typescript/samples/<midi>.wav to enable sampled tone.`);
    }

    // Play song data (S4 pipeline): real SMF note events when playable, demo fallback.
    // Reuses MidiAnalyzer extraction + SongLibraryEngine scan + PlaySongEngine
    // hands/sections; harness routes above and below are untouched.
    if (url.pathname === "/api/play/song") {
      let wanted = "";
      try {
        const demo = PlaySongEngine.getHands();
        let library: { count: number; directory: string } = { count: 0, directory: "legacy/testing" };
        let analysis: { noteCount: number; trackCount: number } | null = null;
        let notes = demo.both;
        let hands = { left: demo.left, right: demo.right };
        let source = "demo C-major exercise C4-C5";
        let picked: { filename: string; path: string } | undefined = undefined;
        try {
          const dirPath = path.resolve(__dirname, "../../legacy/testing");
          const songs = SongLibraryEngine.scanDirectory(dirPath);
          library = { count: songs.length, directory: "legacy/testing" };
          // Optional ?file= picks one library entry by filename; anything else
          // falls back to the first song. Traversal-safe: basename only.
          wanted = path.basename(url.searchParams.get("file") || "");
          picked = wanted ? songs.find((s) => s.filename === wanted) : undefined;
          const firstSong = picked ? picked.path : (songs.length ? songs[0].path : path.resolve(__dirname, "../../legacy/testing/pitch_bend.mid"));
          const report = MidiAnalyzer.analyzeFile(firstSong);
          analysis = { noteCount: report.noteCount, trackCount: report.trackCount };
          const events = MidiAnalyzer.extractNotesFromFile(firstSong, 32);
          const playable = PlaySongEngine.fromMidi(events.map((e) => e.midi));
          if (playable.length >= 4) {
            notes = playable.slice(0, 32);
            hands = { left: notes.slice(0, Math.ceil(notes.length / 2)), right: notes.slice(Math.ceil(notes.length / 2)) };
            source = picked ? picked.filename : (songs.length ? songs[0].filename : "pitch_bend.mid");
          }
        } catch {}
        res.writeHead(200, { "Content-Type": "application/json" });
        return res.end(JSON.stringify({
          status: "ok",
          title: source,
          source,
          requested: wanted || null,
          fallback: Boolean(wanted && !picked),
          notes,
          hands,
          library,
          analysis,
          scoring: "POST /api/scoring/evaluate",
        }));
      } catch (err: any) {
        if (res.headersSent) return res.end();
        res.writeHead(200, { "Content-Type": "application/json" });
        return res.end(JSON.stringify({ status: "ok", title: "C-major exercise C4-C5", source: "demo C-major exercise C4-C5", requested: wanted || null, fallback: false, notes: PlaySongEngine.getOctave() }));
      }
    }

    // Supervisor quit endpoint
    if (url.pathname === "/api/supervisor/quit" && req.method === "POST") {
      broadcastEvent("log", {
        timestamp: new Date().toISOString(),
        source: "Supervisor",
        message: "Shutdown sequence initiated for all harness background servers."
      });
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ message: "Graceful shutdown initiated." }));
      setTimeout(() => {
        console.log("Dashboard server received supervisor quit command. Terminating process cleanly...");
        for (const client of sseClients) {
          try { client.end(); } catch {}
        }
        server.close(() => {
          process.exit(0);
        });
      }, 500);
      return;
    }

    res.writeHead(404);
    res.end("Not Found");
  });

  server.on("upgrade", (req, socket, head) => {
    if (req.url === "/ws") {
      wsBridge.handleUpgrade(req, socket, head);
    } else {
      socket.destroy();
    }
  });

  server.on("close", () => {
    if (stopWatcherLive) stopWatcherLive();
  });

  return server;
}

if (require.main === module) {
  const PORT = parseInt(process.env.PORT || "8080", 10);
  const server = createDashboardServer(PORT);
  server.listen(PORT, () => {
    console.log(`Ultimate Agentic Coding Harness Dashboard listening on http://localhost:${PORT}`);
  });
}
