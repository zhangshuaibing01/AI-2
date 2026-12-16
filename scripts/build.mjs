import { mkdir, copyFile } from "node:fs/promises";
await mkdir("dist", { recursive: true });
await copyFile("src/worker.mjs", "dist/worker.mjs");
await copyFile("src/plans.mjs", "dist/plans.mjs");
