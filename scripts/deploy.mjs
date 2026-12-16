import { readFile } from "node:fs/promises";

const token = process.env.CLOUDFLARE_API_TOKEN;
if (!token) throw new Error("Configure the repository secret CLOUDFLARE_API_TOKEN for Worker deployment.");
const account = "bc7efad100a5eb6c7bf5c5b4363dce37";
const metadata = {
  keep_bindings: ["secret_text"],
  main_module: "worker.mjs",
  compatibility_date: "2025-06-01",
  compatibility_flags: ["fetch_redirect_error"],
  bindings: [{ type: "d1", name: "DB", id: "93b52431-259b-4df1-9d75-63c45e3471b8" }]
};
const form = new FormData();
form.append("metadata", new Blob([JSON.stringify(metadata)], { type: "application/json" }));
form.append("worker.mjs", new Blob([await readFile("dist/worker.mjs")], { type: "application/javascript+module" }), "worker.mjs");
form.append("plans.mjs", new Blob([await readFile("dist/plans.mjs")], { type: "application/javascript+module" }), "plans.mjs");
form.append("p03_phase2.mjs", new Blob([await readFile("dist/p03_phase2.mjs")], { type: "application/javascript+module" }), "p03_phase2.mjs");
form.append("market.mjs", new Blob([await readFile("dist/market.mjs")], { type: "application/javascript+module" }), "market.mjs");
form.append("market_ai.mjs", new Blob([await readFile("dist/market_ai.mjs")], { type: "application/javascript+module" }), "market_ai.mjs");
const response = await fetch("https://api.cloudflare.com/client/v4/accounts/" + account + "/workers/scripts/ai-2", {
  method: "PUT", headers: { Authorization: "Bearer " + token }, body: form
});
if (!response.ok) throw new Error("Worker upload failed: HTTP " + response.status);
const result = await response.json();
if (!result.success) throw new Error("Worker deployment failed");
console.log("Deployed AI-2", result.result.etag);
