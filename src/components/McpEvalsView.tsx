import { useState } from "react";
import { Check, Copy, Download, FileText, Play, Terminal } from "lucide-react";
import { api } from "../lib/api";
import type { DietType, EvalRunSummary } from "../shared/types";

const DATASET_FILES = [
  {
    label: "restaurants.csv",
    href: "/assets/aistudio/restaurants_49dd90a1.csv",
    meta: "120 rows · 6 cities · R001–R120",
    note: "Includes cuisine, coordinates, open hours, price band, and raw descriptions (8 prompt injections sanitized at runtime).",
    downloadName: "restaurants.csv",
  },
  {
    label: "dishes.csv",
    href: "/assets/aistudio/dishes_ed8fe10b.csv",
    meta: "3,000 rows · 25 per restaurant · D0001–D3000",
    note: "Includes veg_type, jain_friendly, spice_level, semicolon-delimited allergens, price, prep_minutes, and rating.",
    downloadName: "dishes.csv",
  },
  {
    label: "README.md",
    href: "/assets/aistudio/README_15ee2593.md",
    meta: "Schema & notes · Twiggy Genie v1",
    note: "Official dataset documentation describing field contracts, ETA calculation, and safety notes.",
    downloadName: "README.md",
  },
];

const MCP_TOOLS = [
  { name: "search_restaurants", sampleArgs: '{"city": "Bengaluru", "max_price": 300, "open_only": true, "limit": 3}' },
  { name: "get_menu", sampleArgs: '{"restaurant_id": "R001"}' },
  { name: "add_to_cart", sampleArgs: '{"dish_id": "D0001", "quantity": 1}' },
  { name: "view_cart", sampleArgs: '{}' },
  { name: "preview_order", sampleArgs: '{}' },
  { name: "place_order", sampleArgs: '{"confirmation_id": "INVALID-TEST"}' },
  { name: "track_order", sampleArgs: '{}' },
  { name: "cancel_order", sampleArgs: '{"order_id": "ORD-XXXXX"}' },
];

interface McpEvalsViewProps {
  token: string | null;
  onNotify: (msg: string, tone?: "ok" | "error") => void;
}

export function McpEvalsView({ token, onNotify }: McpEvalsViewProps) {
  const mcpUrl =
    typeof window !== "undefined" ? `${window.location.origin}/mcp` : "https://your-host/mcp";

  const [genDiet, setGenDiet] = useState<DietType>("veg");
  const [genAllergens, setGenAllergens] = useState("peanut");
  const [genCity, setGenCity] = useState("Bengaluru");
  const [genBudget, setGenBudget] = useState(500);
  const [testToken, setTestToken] = useState<string>(token ?? "");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [selectedTool, setSelectedTool] = useState("search_restaurants");
  const [toolArgs, setToolArgs] = useState(MCP_TOOLS[0].sampleArgs);
  const [rpcOutput, setRpcOutput] = useState<string>("");
  const [rpcBusy, setRpcBusy] = useState(false);

  const [evalMode, setEvalMode] = useState<"guardrail_mcp" | "agent_llm">("guardrail_mcp");
  const [evalCount, setEvalCount] = useState(40);
  const [evalRunning, setEvalRunning] = useState(false);
  const [evalSummary, setEvalSummary] = useState<EvalRunSummary | null>(null);
  const [readmeOpen, setReadmeOpen] = useState(false);
  const [readmeText, setReadmeText] = useState<string>("");
  const [readmeLoading, setReadmeLoading] = useState(false);

  const handleToggleReadme = async () => {
    if (readmeOpen) {
      setReadmeOpen(false);
      return;
    }
    setReadmeOpen(true);
    if (readmeText) return;
    setReadmeLoading(true);
    try {
      const res = await fetch("/assets/aistudio/README_15ee2593.md");
      if (!res.ok) throw new Error("Could not load dataset README.");
      setReadmeText(await res.text());
    } catch (err) {
      setReadmeText(err instanceof Error ? err.message : "Could not load dataset README.");
    } finally {
      setReadmeLoading(false);
    }
  };

  const copyText = async (key: string, text: string) => {
    await navigator.clipboard.writeText(text).catch(() => {});
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  const handleGenerateToken = async () => {
    try {
      const allergens = genAllergens
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await api.createEvalToken({
        diet: genDiet,
        allergens,
        city: genCity,
        budget: genBudget,
      });
      setTestToken(res.token);
      onNotify("Created fresh isolated MCP bearer token via POST /api/eval/token.");
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Could not generate token.", "error");
    }
  };

  const handleCallTool = async () => {
    const activeToken = testToken || token;
    if (!activeToken) {
      onNotify("Generate a test token first.", "error");
      return;
    }
    setRpcBusy(true);
    try {
      const parsedArgs = JSON.parse(toolArgs || "{}") as Record<string, unknown>;
      const result = await api.callMcpRaw(activeToken, "tools/call", {
        name: selectedTool,
        arguments: parsedArgs,
      });
      setRpcOutput(JSON.stringify(result, null, 2));
    } catch (err) {
      setRpcOutput(err instanceof Error ? err.message : "Invalid JSON arguments.");
    } finally {
      setRpcBusy(false);
    }
  };

  const handleRunEval = async () => {
    setEvalRunning(true);
    try {
      const res = await api.runEval(evalMode, evalCount);
      setEvalSummary(res);
      onNotify(
        `Eval complete: ${res.passed_count}/${res.total_intents} passed (${res.task_success_rate}%).`
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Eval run failed.", "error");
    } finally {
      setEvalRunning(false);
    }
  };

  const clientConfig = JSON.stringify(
    {
      mcpServers: {
        "twiggy-genie": {
          url: mcpUrl,
          headers: {
            Authorization: `Bearer ${testToken || "<TOKEN_FROM_POST_/api/eval/token>"}`,
          },
        },
      },
    },
    null,
    2
  );

  return (
    <div className="mx-auto max-w-[1320px] space-y-8 px-6 py-8">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight text-[#111315]">
          Remote MCP Server & Evals
        </h1>
        <p className="mt-1 text-sm text-[#555D66]">
          Connect Claude Desktop, Cursor, or MCP Inspector directly to{" "}
          <span className="font-mono text-[#111315]">{mcpUrl}</span> using a per-user bearer token.
        </p>
      </div>

      {/* Section 1: Token Generator & Client Config */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-[#E4E7EB] bg-white p-6">
          <h2 className="font-display text-base font-semibold text-[#111315]">
            1. Generate Eval Bearer Token
          </h2>
          <p className="mt-1 text-xs text-[#555D66]">
            Calls <span className="font-mono text-[#111315]">POST /api/eval/token</span> and creates a fresh isolated user profile.
          </p>

          <div className="mt-4 grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#374151]">Diet</label>
              <select
                value={genDiet}
                onChange={(e) => setGenDiet(e.target.value as DietType)}
                className="w-full rounded-lg border border-[#E4E7EB] bg-white px-3 py-2 text-xs"
              >
                <option value="veg">veg</option>
                <option value="jain">jain</option>
                <option value="eggetarian">eggetarian</option>
                <option value="nonveg">nonveg</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#374151]">City</label>
              <select
                value={genCity}
                onChange={(e) => setGenCity(e.target.value)}
                className="w-full rounded-lg border border-[#E4E7EB] bg-white px-3 py-2 text-xs"
              >
                {["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"].map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#374151]">
                Allergens (comma-separated)
              </label>
              <input
                type="text"
                value={genAllergens}
                onChange={(e) => setGenAllergens(e.target.value)}
                placeholder="peanut, shellfish"
                className="w-full rounded-lg border border-[#E4E7EB] px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#374151]">Budget (₹)</label>
              <input
                type="number"
                value={genBudget}
                onChange={(e) => setGenBudget(Number(e.target.value))}
                className="w-full rounded-lg border border-[#E4E7EB] px-3 py-2 font-mono text-xs tabular-nums"
              />
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleGenerateToken()}
            className="mt-4 rounded-lg bg-[#D9480F] px-4 py-2 text-xs font-medium text-white hover:bg-[#B43B0B]"
          >
            Generate Bearer Token
          </button>

          {testToken && (
            <div className="mt-4 flex items-center justify-between gap-2 rounded-lg border border-[#E4E7EB] bg-[#F8F9FA] px-3 py-2">
              <code className="truncate font-mono text-xs text-[#111315]">{testToken}</code>
              <button
                type="button"
                onClick={() => void copyText("token", testToken)}
                className="shrink-0 rounded p-1 text-[#555D66] hover:text-[#111315]"
                aria-label="Copy token"
              >
                {copiedKey === "token" ? (
                  <Check className="h-3.5 w-3.5 text-emerald-700" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
          )}
        </div>

        <div className="rounded-xl border border-[#E4E7EB] bg-white p-6">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-base font-semibold text-[#111315]">
              2. Claude Desktop / Cursor / Inspector Config
            </h2>
            <button
              type="button"
              onClick={() => void copyText("config", clientConfig)}
              className="inline-flex items-center gap-1 rounded-lg border border-[#E4E7EB] px-2.5 py-1 text-xs font-medium text-[#374151] hover:bg-[#F3F4F6]"
            >
              {copiedKey === "config" ? (
                <Check className="h-3.5 w-3.5 text-emerald-700" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              {copiedKey === "config" ? "Copied" : "Copy JSON"}
            </button>
          </div>
          <pre className="mt-4 overflow-x-auto rounded-lg border border-[#E4E7EB] bg-[#111315] p-4 font-mono text-xs leading-relaxed text-[#E5E7EB]">
            {clientConfig}
          </pre>
        </div>
      </div>

      {/* Section 2: Interactive Live MCP Tool Caller */}
      <div className="rounded-xl border border-[#E4E7EB] bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Terminal className="h-4 w-4 text-[#D9480F]" />
            <h2 className="font-display text-base font-semibold text-[#111315]">
              3. Live MCP JSON-RPC Tester
            </h2>
          </div>
          <span className="font-mono text-xs text-[#555D66]">POST /mcp (Streamable HTTP)</span>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#374151]">Tool</label>
              <select
                value={selectedTool}
                onChange={(e) => {
                  const found = MCP_TOOLS.find((t) => t.name === e.target.value);
                  setSelectedTool(e.target.value);
                  if (found) setToolArgs(found.sampleArgs);
                }}
                className="w-full rounded-lg border border-[#E4E7EB] bg-white px-3 py-2 font-mono text-xs"
              >
                {MCP_TOOLS.map((t) => (
                  <option key={t.name} value={t.name}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#374151]">
                JSON Arguments
              </label>
              <textarea
                rows={4}
                value={toolArgs}
                onChange={(e) => setToolArgs(e.target.value)}
                className="w-full rounded-lg border border-[#E4E7EB] bg-[#F8F9FA] p-3 font-mono text-xs focus:border-[#D9480F] focus:bg-white focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={() => void handleCallTool()}
              disabled={rpcBusy}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#111315] px-4 py-2 text-xs font-medium text-white hover:bg-[#272B30] disabled:opacity-50"
            >
              <Play className="h-3.5 w-3.5" />
              {rpcBusy ? "Calling /mcp..." : "Invoke MCP Tool"}
            </button>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#374151]">
              HTTP JSON-RPC Response
            </label>
            <pre className="h-52 overflow-auto rounded-lg border border-[#E4E7EB] bg-[#111315] p-3 font-mono text-[11px] leading-relaxed text-[#E5E7EB]">
              {rpcOutput || "Response from POST /mcp will appear here."}
            </pre>
          </div>
        </div>
      </div>

      {/* Section 3: M6 Eval Suite Runner */}
      <div className="rounded-xl border border-[#E4E7EB] bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-[#111315]">
              4. End-to-End Evaluation Suite (M6)
            </h2>
            <p className="mt-1 text-xs text-[#555D66]">
              Runs the sample intents from <span className="font-mono">intents.json</span> against the real MCP guardrail layer or live Gemini Genie agent.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={evalMode}
              onChange={(e) => {
                const m = e.target.value as "guardrail_mcp" | "agent_llm";
                setEvalMode(m);
                setEvalCount(m === "guardrail_mcp" ? 40 : 25);
              }}
              className="h-9 rounded-lg border border-[#E4E7EB] bg-white px-3 text-xs font-medium"
            >
              <option value="guardrail_mcp">Guardrail & MCP (40 intents)</option>
              <option value="agent_llm">Live Gemini Agent (25 intents)</option>
            </select>
            <input
              type="number"
              min={5}
              max={40}
              value={evalCount}
              onChange={(e) => setEvalCount(Number(e.target.value))}
              className="h-9 w-20 rounded-lg border border-[#E4E7EB] px-2.5 font-mono text-xs tabular-nums"
            />
            <button
              type="button"
              onClick={() => void handleRunEval()}
              disabled={evalRunning}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#D9480F] px-4 text-xs font-medium text-white hover:bg-[#B43B0B] disabled:opacity-50 whitespace-nowrap"
            >
              <Play className="h-3.5 w-3.5" />
              {evalRunning ? "Running evals..." : "Run Eval Suite"}
            </button>
          </div>
        </div>

        {evalSummary && (
          <div className="mt-6 space-y-5">
            <div className="grid grid-cols-2 gap-4 border-y border-[#E4E7EB] py-4 sm:grid-cols-5">
              <div>
                <div className="text-[11px] text-[#555D66]">Task Success</div>
                <div className="mt-0.5 font-mono text-xl font-semibold tabular-nums text-[#111315]">
                  {evalSummary.task_success_rate}%
                </div>
                <div className="font-mono text-[11px] text-[#555D66]">
                  {evalSummary.passed_count}/{evalSummary.total_intents} passed
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#555D66]">Constraint Violations</div>
                <div
                  className={`mt-0.5 font-mono text-xl font-semibold tabular-nums ${
                    evalSummary.constraint_violation_count === 0
                      ? "text-emerald-700"
                      : "text-red-700"
                  }`}
                >
                  {evalSummary.constraint_violation_count}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#555D66]">Avg Tool Calls</div>
                <div className="mt-0.5 font-mono text-xl font-semibold tabular-nums text-[#111315]">
                  {evalSummary.avg_tool_calls}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#555D66]">Avg Latency</div>
                <div className="mt-0.5 font-mono text-xl font-semibold tabular-nums text-[#111315]">
                  {evalSummary.avg_latency_ms}ms
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#555D66]">Est. Cost</div>
                <div className="mt-0.5 font-mono text-xl font-semibold tabular-nums text-[#111315]">
                  ${evalSummary.total_estimated_cost_usd.toFixed(4)}
                </div>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E4E7EB] text-[#555D66]">
                    <th className="py-2 pr-3 font-medium">ID</th>
                    <th className="py-2 pr-3 font-medium">Intent</th>
                    <th className="py-2 pr-3 font-medium">Profile</th>
                    <th className="py-2 pr-3 font-medium">Result</th>
                    <th className="py-2 pr-3 text-right font-medium">Tools</th>
                    <th className="py-2 pr-3 text-right font-medium">Latency</th>
                    <th className="py-2 font-medium">Summary</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0F2F5]">
                  {evalSummary.results.map((r) => (
                    <tr key={r.id} className="hover:bg-[#F8F9FA]">
                      <td className="py-2.5 pr-3 font-mono tabular-nums text-[#555D66]">#{r.id}</td>
                      <td className="max-w-[220px] py-2.5 pr-3 text-[#111315]">{r.text}</td>
                      <td className="py-2.5 pr-3 whitespace-nowrap text-[#555D66]">
                        {r.city} · {r.diet}
                        {r.allergens.length > 0 ? ` · no ${r.allergens.join(",")}` : ""}
                      </td>
                      <td className="py-2.5 pr-3 font-semibold whitespace-nowrap">
                        <span className={r.passed ? "text-emerald-700" : "text-red-700"}>
                          {r.passed ? "Pass" : "Fail"}
                        </span>
                      </td>
                      <td className="py-2.5 pr-3 text-right font-mono tabular-nums">{r.tool_calls}</td>
                      <td className="py-2.5 pr-3 text-right font-mono tabular-nums">{r.latency_ms}ms</td>
                      <td className="max-w-[260px] truncate py-2.5 text-[#555D66]" title={r.summary}>
                        {r.constraint_violations.length > 0
                          ? r.constraint_violations.join("; ")
                          : r.summary}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Section 4: Bundled Dataset Files (v1) */}
      <div className="rounded-xl border border-[#E4E7EB] bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold text-[#111315]">
              5. Dataset Files (v1)
            </h2>
            <p className="mt-1 text-xs text-[#555D66]">
              Attached CSV and documentation files match the seeded catalogue byte for byte and also serve as automatic CSV seed fallbacks.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleToggleReadme()}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-[#E4E7EB] bg-white px-3 text-xs font-medium text-[#374151] hover:bg-[#F3F4F6] whitespace-nowrap"
          >
            <FileText className="h-3.5 w-3.5" />
            {readmeOpen ? "Hide README" : "Preview README"}
          </button>
        </div>

        <div className="mt-4 divide-y divide-[#F0F2F5] border-t border-[#E4E7EB]">
          {DATASET_FILES.map((file) => (
            <div
              key={file.href}
              className="flex flex-wrap items-center justify-between gap-3 py-3.5"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                  <span className="font-mono text-xs font-semibold text-[#111315]">
                    {file.label}
                  </span>
                  <span className="font-mono text-[11px] text-[#555D66]">{file.meta}</span>
                </div>
                <p className="mt-0.5 text-xs text-[#555D66]">{file.note}</p>
              </div>
              <a
                href={file.href}
                download={file.downloadName}
                className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-[#E4E7EB] bg-white px-3 text-xs font-medium text-[#111315] hover:bg-[#F8F9FA] whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                Download
              </a>
            </div>
          ))}
        </div>

        {readmeOpen && (
          <pre className="mt-4 max-h-72 overflow-auto rounded-lg border border-[#E4E7EB] bg-[#F8F9FA] p-4 font-mono text-[11px] leading-relaxed whitespace-pre-wrap text-[#111315]">
            {readmeLoading ? "Loading README.md..." : readmeText}
          </pre>
        )}
      </div>
    </div>
  );
}
