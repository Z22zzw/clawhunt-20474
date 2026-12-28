import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");

function assertExists(relPath) {
  const full = path.join(repoRoot, relPath);
  if (!fs.existsSync(full)) {
    throw new Error(`Missing required deliverable: ${relPath}`);
  }
  const stat = fs.statSync(full);
  if (stat.isFile() && stat.size === 0) {
    throw new Error(`Empty required file: ${relPath}`);
  }
}

const requiredFiles = [
  "package.json",
  "package-lock.json",
  "docs/task.md",
  "docs/source-and-license.md",
  "workspace/miniprogram/project.config.json",
  "workspace/miniprogram/package.json",
  "workspace/miniprogram/.env.example",
  "workspace/miniprogram/scripts/build-miniprogram.mjs",
  "workspace/miniprogram/miniprogram/app.json",
  "workspace/miniprogram/miniprogram/pages/home/index.wxml",
  "workspace/miniprogram/miniprogram/components/side-nav/side-nav.wxml",
  "workspace/mock-api/Dockerfile",
  "workspace/mock-api/docker-compose.yml",
  "workspace/mock-api/data/fixtures.json",
  "workspace/mock-api/src/order-service.mjs",
  "workspace/mock-api/src/slot-service.mjs",
  "workspace/mock-api/src/proxy-server.mjs",
  "workspace/mock-api/scripts/reset-fixtures.mjs",
  "reference/SOLUTION.md",
  "reference/miniprogram/project.config.json",
  "reference/miniprogram/miniprogram/app.json",
  "reference/mock-api/src/proxy-server.mjs",
  "reference/mock-api/docker-compose.yml",
  "verifier/types.ts",
  "verifier/runtime-sim.mjs",
  "verifier/miniapp.blackbox.mjs",
  "verifier/interaction.spec.mjs",
  "verifier/adversarial.spec.mjs",
  "scripts/reproduce-faults.mjs",
  "scripts/verify-smoke.mjs",
  "scripts/audit-source.mjs",
];

for (const f of requiredFiles) {
  assertExists(f);
}

// Verify workspace actually preserves initial faults (not pre-solved)
const wsProject = JSON.parse(
  fs.readFileSync(path.join(repoRoot, "workspace/miniprogram/project.config.json"), "utf8")
);
const wsApp = JSON.parse(
  fs.readFileSync(path.join(repoRoot, "workspace/miniprogram/miniprogram/app.json"), "utf8")
);
if (wsProject.miniprogramRoot !== "src-legacy/") {
  throw new Error("Workspace initial root fault missing (expected miniprogramRoot=src-legacy/)");
}
if (!wsApp.pages.includes("pages/legacy/index")) {
  throw new Error("Workspace initial page fault missing (expected pages/legacy/index)");
}

console.log("AC1 PACKAGE PASS task=1 miniapp=1 mock=1 reference=1 verifier=1 license=1");
