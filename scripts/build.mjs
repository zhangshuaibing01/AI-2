import { mkdir, copyFile } from "node:fs/promises";
await mkdir("dist", { recursive: true });
const modules = [
  "worker.mjs",
  "plans.mjs",
  "p03_phase2.mjs",
  "market.mjs",
  "market_ai.mjs",
  "keywords.mjs",
  "keywords_ui.mjs",
  "keywords_view.mjs",
  "keywords_core.mjs",
  "keywords_ai.mjs",
  "keywords_plan.mjs",
  "keywords_actions.mjs",
  "keywords_actions_shared.mjs",
  "keywords_actions_kw.mjs",
  "keywords_actions_data.mjs",
  "keywords_actions_ai.mjs",
  "keywords_overlays_data.mjs",
  "keywords_overlays_data2.mjs",
  "keywords_overlays_ai.mjs",
  "price.mjs",
  "price_core.mjs",
  "price_ai.mjs",
  "price_actions.mjs",
  "price_views.mjs",
  "price_overlays.mjs"
];
for (const file of modules) await copyFile(`src/${file}`, `dist/${file}`);