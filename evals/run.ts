/**
 * Eval runner for offline | minimax | gemini modes.
 *
 * Usage:
 *   npx tsx evals/run.ts --mode offline
 *   npx tsx evals/run.ts --mode minimax
 *   npm run eval:offline
 *   npm run eval:minimax
 *
 * MiniMax requires MINIMAX_API_KEY. Offline is the CI gate (100% required).
 * LLM modes report accuracy but do not fail CI on mismatches.
 */
import { readFileSync, writeFileSync, mkdirSync } from "fs";
import path from "path";
import { PrismaClient } from "@prisma/client";
import { runOfflineAgent } from "../src/lib/agent/offline-engine";
import { runMinimaxAgent } from "../src/lib/agent/minimax";
import { runGeminiAgent } from "../src/lib/agent/gemini";
import type { AgentMode, AgentResult } from "../src/lib/agent/types";

type Scenario = {
  id: string;
  description: string;
  expectedDecision: "approve" | "reject" | "escalate";
  input: {
    orderNumberInput: string;
    customerEmailInput: string;
    customerNameInput?: string;
    itemSkuInput?: string;
    requestType: "return" | "exchange";
    reasonCode: string;
    customerMessage: string;
  };
};

function parseArgs(argv: string[]): {
  mode: AgentMode;
  concurrency: number;
} {
  let mode: AgentMode = "offline";
  let concurrency = 1;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--mode" && argv[i + 1]) {
      const v = argv[++i].toLowerCase();
      if (v !== "offline" && v !== "minimax" && v !== "gemini") {
        throw new Error(`Invalid --mode ${v}. Use offline | minimax | gemini`);
      }
      mode = v;
    } else if (a === "--concurrency" && argv[i + 1]) {
      concurrency = Math.max(1, Math.min(3, Number(argv[++i]) || 1));
    }
  }
  return { mode, concurrency };
}

async function ensureSeeded(prisma: PrismaClient) {
  const count = await prisma.order.count();
  if (count === 0) {
    throw new Error("Database empty. Run: npm run db:seed");
  }
}

async function runOne(
  mode: AgentMode,
  s: Scenario,
): Promise<AgentResult> {
  const req = {
    caseId: `eval-${s.id}`,
    caseNumber: `EVAL-${s.id}`,
    orderNumberInput: s.input.orderNumberInput,
    customerEmailInput: s.input.customerEmailInput,
    customerNameInput: s.input.customerNameInput,
    itemSkuInput: s.input.itemSkuInput,
    requestType: s.input.requestType,
    reasonCode: s.input.reasonCode,
    customerMessage: s.input.customerMessage,
  };
  if (mode === "minimax") return runMinimaxAgent(req);
  if (mode === "gemini") return runGeminiAgent(req);
  return runOfflineAgent(req);
}

async function mapPool<T, R>(
  items: T[],
  concurrency: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i], i);
    }
  }
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, () =>
    worker(),
  );
  await Promise.all(workers);
  return results;
}

async function main() {
  const { mode, concurrency } = parseArgs(process.argv.slice(2));
  process.env.AGENT_MODE = mode;

  if (mode === "minimax" && !process.env.MINIMAX_API_KEY?.trim()) {
    console.error(
      "ERROR: MINIMAX_API_KEY is missing.\n" +
        "Set MINIMAX_API_KEY (optional: MINIMAX_MODEL, MINIMAX_BASE_URL) then re-run:\n" +
        "  npm run eval:minimax\n" +
        "  # or: npx tsx evals/run.ts --mode minimax",
    );
    process.exit(2);
  }
  if (mode === "gemini" && !process.env.GEMINI_API_KEY?.trim()) {
    console.error(
      "ERROR: GEMINI_API_KEY is missing. Set it or use --mode offline / --mode minimax.",
    );
    process.exit(2);
  }

  const prisma = new PrismaClient();
  await ensureSeeded(prisma);

  const scenariosPath = path.join(__dirname, "scenarios.json");
  const scenarios = JSON.parse(readFileSync(scenariosPath, "utf8")) as Scenario[];

  const wallStart = Date.now();
  const results = await mapPool(scenarios, concurrency, async (s) => {
    const result = await runOne(mode, s);
    return { scenario: s, result };
  });
  const wallMs = Date.now() - wallStart;

  const rows = results.map(({ scenario: s, result }) => ({
    id: s.id,
    expected: s.expectedDecision,
    actual: result.decision,
    correct: result.decision === s.expectedDecision,
    reason: result.reason,
    latencyMs: result.latencyMs ?? null,
    timedOut: result.timedOut,
    error: result.error ?? null,
    usage: result.usage ?? null,
    model: result.model ?? null,
  }));

  const total = rows.length;
  const correct = rows.filter((r) => r.correct).length;
  const escalations = rows.filter((r) => r.actual === "escalate").length;
  const accuracy = correct / total;
  const escalationRate = escalations / total;
  const failures = rows.filter((r) => !r.correct);
  const latencies = rows
    .map((r) => r.latencyMs)
    .filter((n): n is number => typeof n === "number");
  const avgLatencyMs =
    latencies.length === 0
      ? null
      : Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length);
  const p95LatencyMs =
    latencies.length === 0
      ? null
      : (() => {
          const sorted = [...latencies].sort((a, b) => a - b);
          return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))];
        })();

  const usageTotals = rows.reduce(
    (acc, r) => {
      if (!r.usage) return acc;
      acc.promptTokens += r.usage.promptTokens;
      acc.completionTokens += r.usage.completionTokens;
      acc.totalTokens += r.usage.totalTokens;
      return acc;
    },
    { promptTokens: 0, completionTokens: 0, totalTokens: 0 },
  );

  const model =
    rows.find((r) => r.model)?.model ??
    (mode === "offline"
      ? "deterministic-policy-engine"
      : mode === "minimax"
        ? process.env.MINIMAX_MODEL || "MiniMax-M3.1-Flash"
        : process.env.GEMINI_MODEL || "gemini-2.0-flash");

  const date = new Date().toISOString().slice(0, 10);
  const report = {
    mode,
    model,
    date,
    concurrency,
    total,
    correct,
    accuracy,
    accuracyPct: Number((accuracy * 100).toFixed(1)),
    escalations,
    escalationRate,
    escalationRatePct: Number((escalationRate * 100).toFixed(1)),
    latency: {
      wallMs,
      avgMs: avgLatencyMs,
      p95Ms: p95LatencyMs,
    },
    tokenUsage: usageTotals.totalTokens > 0 ? usageTotals : null,
    failures: failures.map((f) => ({
      id: f.id,
      expected: f.expected,
      actual: f.actual,
      reason: f.reason,
      error: f.error,
    })),
    rows,
  };

  const outDir = path.join(__dirname, "results");
  mkdirSync(outDir, { recursive: true });
  const outFile = path.join(outDir, `${mode}-${date}.json`);
  writeFileSync(outFile, JSON.stringify(report, null, 2));

  console.log(`=== Returns Agent Eval (${mode}) ===`);
  console.log(`date: ${date}`);
  console.log(`mode: ${mode}`);
  console.log(`model: ${model}`);
  console.log(`concurrency: ${concurrency}`);
  console.log(`cases: ${total}`);
  console.log(`decision accuracy: ${report.accuracyPct}% (${correct}/${total})`);
  console.log(
    `escalation rate: ${report.escalationRatePct}% (${escalations}/${total})`,
  );
  console.log(
    `latency: wall=${wallMs}ms avg=${avgLatencyMs ?? "n/a"}ms p95=${p95LatencyMs ?? "n/a"}ms`,
  );
  if (report.tokenUsage) {
    console.log(
      `tokens: prompt=${report.tokenUsage.promptTokens} completion=${report.tokenUsage.completionTokens} total=${report.tokenUsage.totalTokens}`,
    );
  } else {
    console.log("tokens: n/a (not returned or offline mode)");
  }
  if (failures.length) {
    console.log("failures:");
    for (const f of failures) {
      console.log(`  - ${f.id}: expected=${f.expected} actual=${f.actual}`);
    }
  } else {
    console.log("failures: none");
  }
  console.log(`wrote ${outFile}`);

  await prisma.$disconnect();

  // CI gate only for deterministic offline suite
  if (mode === "offline" && failures.length > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
