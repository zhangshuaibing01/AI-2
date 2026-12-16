import { mkdir, copyFile } from "node:fs/promises";
await mkdir("dist", { recursive: true });
await copyFile("src/worker.mjs", "dist/worker.mjs");
await copyFile("src/plans.mjs", "dist/plans.mjs");
await copyFile("src/p03_phase2.mjs", "dist/p03_phase2.mjs");
await copyFile("src/market.mjs", "dist/market.mjs");
await copyFile("src/market_ai.mjs", "dist/market_ai.mjs");
