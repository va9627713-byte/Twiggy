import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { runEvalSuite } from "../server/evals.js";

async function main() {
  const modeArg = process.argv.includes("--agent") ? "agent_llm" : "guardrail_mcp";
  const countIdx = process.argv.indexOf("--count");
  const count =
    countIdx >= 0 && process.argv[countIdx + 1]
      ? Number(process.argv[countIdx + 1])
      : modeArg === "guardrail_mcp"
        ? 40
        : 25;

  console.log(`Running Twiggy Genie M6 eval suite (mode=${modeArg}, count=${count})...`);
  const summary = await runEvalSuite({ mode: modeArg, count });

  console.log("\n=== Eval Summary ===");
  console.log(`Mode:                  ${summary.mode}`);
  console.log(`Total intents:         ${summary.total_intents}`);
  console.log(`Passed:                ${summary.passed_count} (${summary.task_success_rate}%)`);
  console.log(`Constraint violations: ${summary.constraint_violation_count}`);
  console.log(`Avg tool calls:        ${summary.avg_tool_calls}`);
  console.log(`Avg latency (ms):      ${summary.avg_latency_ms}`);
  console.log(`Total est. cost (USD): $${summary.total_estimated_cost_usd}`);

  const failures = summary.results.filter((r) => !r.passed);
  if (failures.length > 0) {
    console.log("\nFailures:");
    for (const f of failures) {
      console.log(`  #${f.id} "${f.text}": ${f.constraint_violations.join("; ")}`);
    }
  }

  const outPath = path.resolve(process.cwd(), "data", `eval_${modeArg}.json`);
  fs.writeFileSync(outPath, JSON.stringify(summary, null, 2), "utf8");
  console.log(`\nSaved full report to ${outPath}`);
}

main().catch((err) => {
  console.error("Eval failed:", err);
  process.exit(1);
});
