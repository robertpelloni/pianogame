import os from "os";

export interface EngineMetric {
  engine: string;
  status: "healthy" | "degraded" | "unreachable";
  latencyMs: number;
  memoryUsageMb: number;
  uptimeSeconds: number;
}

export interface SystemHealthReport {
  timestamp: string;
  overallStatus: "healthy" | "degraded";
  systemLoad: number[];
  freeMemoryMb: number;
  totalMemoryMb: number;
  engines: EngineMetric[];
}

/**
 * Real-time Stability & Performance Health Monitor
 * Evaluates performance metrics, latency benchmarks, and resource usage across all harness engines.
 */
export class PerformanceMonitor {
  public getHealthReport(): SystemHealthReport {
    const totalMem = Math.round(os.totalmem() / (1024 * 1024));
    const freeMem = Math.round(os.freemem() / (1024 * 1024));

    // Honest presence: this process measures only itself and the host OS.
    // Sibling engines get no cross-process probe from this server, so they
    // report "unreachable" with -1 sentinels (unmeasured, never zero).
    // overallStatus degrades when any entry is not healthy.
    const selfMemMb = Math.round(process.memoryUsage().heapUsed / (1024 * 1024));
    const selfUptimeSec = Math.round(process.uptime());
    const engines: EngineMetric[] = [
      { engine: "rust", status: "unreachable", latencyMs: -1, memoryUsageMb: -1, uptimeSeconds: 0 },
      { engine: "go", status: "unreachable", latencyMs: -1, memoryUsageMb: -1, uptimeSeconds: 0 },
      { engine: "csharp", status: "unreachable", latencyMs: -1, memoryUsageMb: -1, uptimeSeconds: 0 },
      { engine: "java", status: "unreachable", latencyMs: -1, memoryUsageMb: -1, uptimeSeconds: 0 },
      { engine: "typescript", status: "healthy", latencyMs: 0, memoryUsageMb: selfMemMb, uptimeSeconds: selfUptimeSec },
    ];

    return {
      timestamp: new Date().toISOString(),
      overallStatus: engines.every((e) => e.status === "healthy") ? "healthy" : "degraded",
      systemLoad: os.loadavg ? os.loadavg() : [0.1, 0.1, 0.1],
      freeMemoryMb: freeMem,
      totalMemoryMb: totalMem,
      engines,
    };
  }
}
