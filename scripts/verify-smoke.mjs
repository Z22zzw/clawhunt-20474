import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runCiDryRun } from "./miniprogram-ci-dryrun.mjs";
import { createSlotService } from "../reference/mock-api/src/slot-service.mjs";
import { createOrderService } from "../reference/mock-api/src/order-service.mjs";
import { createProxyServer } from "../reference/mock-api/src/proxy-server.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");

function loadEnvExample(envPath) {
  const out = {};
  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq > 0) {
      out[trimmed.slice(0, eq).trim()] = trimmed.slice(eq + 1).trim();
    }
  }
  return out;
}

const RUNS = 3;
let lastPagesCount = 0;

for (let run = 1; run <= RUNS; run++) {
  const envCfg = loadEnvExample(path.join(repoRoot, "reference/miniprogram/.env.example"));
  if (!envCfg.SERVICE_BASE_URL) {
    throw new Error("reference/miniprogram/.env.example missing SERVICE_BASE_URL");
  }
  const parsedBase = new URL(envCfg.SERVICE_BASE_URL);
  const proxyPort = Number(parsedBase.port || 8787);

  // 1. Build miniprogram assets
  execFileSync(process.execPath, [path.join(repoRoot, "reference/miniprogram/scripts/build-miniprogram.mjs")], {
    stdio: "pipe",
  });

  // 2. Run miniprogram-ci dry-run check
  const ciReport = await runCiDryRun("reference/miniprogram");
  lastPagesCount = ciReport.pagesCount;

  // 3. Start local mock-api topology (slot + order + proxy on 127.0.0.1:8787)
  const slotSvc = createSlotService({ port: 8789, host: "127.0.0.1" });
  const orderSvc = createOrderService({ port: 8788, host: "127.0.0.1", slotBaseUrl: "http://127.0.0.1:8789" });
  const proxySvc = createProxyServer({
    port: proxyPort,
    host: "127.0.0.1",
    orderUpstream: "http://127.0.0.1:8788",
    slotUpstream: "http://127.0.0.1:8789",
  });

  await slotSvc.start();
  await orderSvc.start();
  await proxySvc.start();

  try {
    const baseUrl = envCfg.SERVICE_BASE_URL;
    const reqOpts = { headers: { connection: "close" } };
    // Reset fixtures
    const resetRes = await fetch(`${baseUrl}/api/reset`, { method: "POST", ...reqOpts });
    if (!resetRes.ok) throw new Error(`Reset failed on run ${run}: HTTP ${resetRes.status}`);

    // Verify /healthz reports both orderApi and slotApi healthy
    const healthRes = await fetch(`${baseUrl}/healthz`, reqOpts);
    const health = await healthRes.json();
    if (
      healthRes.status !== 200 ||
      !health.ok ||
      health.dependencies?.orderApi !== "ok" ||
      health.dependencies?.slotApi !== "ok"
    ) {
      throw new Error(`Health check failed on run ${run}: ${JSON.stringify(health)}`);
    }

    // Verify core APIs reachable through proxy
    const [addrRes, slotRes, orderRes] = await Promise.all([
      fetch(`${baseUrl}/api/addresses`, reqOpts),
      fetch(`${baseUrl}/api/slots?category=plumbing`, reqOpts),
      fetch(`${baseUrl}/api/orders`, reqOpts),
    ]);
    if (!addrRes.ok || !slotRes.ok || !orderRes.ok) {
      throw new Error(`API smoke failed on run ${run}`);
    }
    const addrData = await addrRes.json();
    const slotData = await slotRes.json();
    const orderData = await orderRes.json();
    if (addrData.items.length < 1 || slotData.items.length < 1 || orderData.items.length < 1) {
      throw new Error(`Unexpected empty fixture payload on run ${run}`);
    }

    console.log(
      `[smoke run ${run}/${RUNS}] baseUrl=${baseUrl} pages=${ciReport.pagesCount} addresses=${addrData.items.length} slots=${slotData.items.length} orders=${orderData.items.length} health=ok`
    );
  } finally {
    await proxySvc.stop();
    await orderSvc.stop();
    await slotSvc.stop();
  }
}

console.log(`MINIAPP SMOKE PASS run=${RUNS} pages=${lastPagesCount} api=ok assets=ok health=ok`);
