/**
 * Offline eval runner — decision accuracy + escalation rate.
 * Always uses the deterministic offline engine (no secrets required).
 */
import { readFileSync, writeFileSync, mkdirSync } from "fs";
import path from "path";
import { PrismaClient } from "@prisma/client";
import { runOfflineAgent } from "../src/lib/agent/offline-engine";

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

async function ensureSeeded(prisma: PrismaClient) {
  const count = await prisma.order.count();
  if (count === 0) {
    throw new Error("Database empty. Run: npm run db:seed");
  }
}

async function main() {
  process.env.AGENT_MODE = "offline";
  const prisma = new PrismaClient();
  await ensureSeeded(prisma);

  const scenariosPath = path.join(__dirname, "scenarios.json");
  const scenarios = JSON.parse(readFileSync(scenariosPath, "utf8")) as Scenario[];

  const rows: {
    id: string;
    expected: string;
    actual: string;
    correct: boolean;
    reason: string;
  }[] = [];

  for (const s of scenarios) {
    const result = await runOfflineAgent({
      caseId: `eval-${s.id}`,
      caseNumber: `EVAL-${s.id}`,
      orderNumberInput: s.input.orderNumberInput,
      customerEmailInput: s.input.customerEmailInput,
      customerNameInput: s.input.customerNameInput,
      itemSkuInput: s.input.itemSkuInput,
      requestType: s.input.requestType,
      reasonCode: s.input.reasonCode,
      customerMessage: s.input.customerMessage,
    });
    rows.push({
      id: s.id,
      expected: s.expectedDecision,
      actual: result.decision,
      correct: result.decision === s.expectedDecision,
      reason: result.reason,
    });
  }

  const total = rows.length;
  const correct = rows.filter((r) => r.correct).length;
  const escalations = rows.filter((r) => r.actual === "escalate").length;
  const accuracy = correct / total;
  const escalationRate = escalations / total;
  const failures = rows.filter((r) => !r.correct);

  const report = {
    mode: "offline",
    model: "deterministic-policy-engine",
    date: new Date().toISOString().slice(0, 10),
    total,
    correct,
    accuracy,
    accuracyPct: Number((accuracy * 100).toFixed(1)),
    escalations,
    escalationRate,
    escalationRatePct: Number((escalationRate * 100).toFixed(1)),
    failures: failures.map((f) => ({
      id: f.id,
      expected: f.expected,
      actual: f.actual,
      reason: f.reason,
    })),
    rows,
  };

  const outDir = path.join(__dirname, "results");
  mkdirSync(outDir, { recursive: true });
  const outFile = path.join(outDir, `offline-${report.date}.json`);
  writeFileSync(outFile, JSON.stringify(report, null, 2));

  console.log("=== Returns Agent Eval (offline) ===");
  console.log(`date: ${report.date}`);
  console.log(`mode: ${report.mode}`);
  console.log(`model: ${report.model}`);
  console.log(`cases: ${total}`);
  console.log(`decision accuracy: ${report.accuracyPct}% (${correct}/${total})`);
  console.log(
    `escalation rate: ${report.escalationRatePct}% (${escalations}/${total})`,
  );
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

  // CI gate: require 100% on offline deterministic suite
  if (failures.length > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
