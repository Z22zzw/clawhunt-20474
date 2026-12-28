import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createSlotService } from "../workspace/mock-api/src/slot-service.mjs";
import { createOrderService } from "../workspace/mock-api/src/order-service.mjs";
import { createProxyServer } from "../workspace/mock-api/src/proxy-server.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");

const faults = {
  root: 0,
  page: 0,
  env: 0,
  proxy: 0,
  asset: 0,
  health: 0,
  peer: 0,
};

// 1. root fault: miniprogramRoot points to non-existent src-legacy/
const wsProjectDir = path.join(repoRoot, "workspace/miniprogram");
const wsProjectConfig = JSON.parse(fs.readFileSync(path.join(wsProjectDir, "project.config.json"), "utf8"));
const configuredRoot = path.resolve(wsProjectDir, wsProjectConfig.miniprogramRoot || "");
if (!fs.existsSync(configuredRoot)) {
  faults.root = 1;
}

// 2. page fault: app.json references non-existent pages/legacy/index
const wsAppJson = JSON.parse(fs.readFileSync(path.join(wsProjectDir, "miniprogram/app.json"), "utf8"));
const missingPages = (wsAppJson.pages || []).filter(
  (p) => !fs.existsSync(path.join(wsProjectDir, "miniprogram", `${p}.wxml`))
);
if (missingPages.length > 0) {
  faults.page = 1;
}

// 3. env fault: .env.example lacks SERVICE_BASE_URL
const wsEnv = fs.readFileSync(path.join(wsProjectDir, ".env.example"), "utf8");
if (!/^SERVICE_BASE_URL=.+/m.test(wsEnv)) {
  faults.env = 1;
}

// 5. asset fault: build script writes dist/build-legacy instead of dist/miniprogram
const buildScript = fs.readFileSync(path.join(wsProjectDir, "scripts/build-miniprogram.mjs"), "utf8");
if (buildScript.includes("dist/build-legacy") && !buildScript.includes('"dist/miniprogram"')) {
  faults.asset = 1;
}

// 7. peer fault: peerDependencies conflicts with devDependencies
const wsPkg = JSON.parse(fs.readFileSync(path.join(wsProjectDir, "package.json"), "utf8"));
if (
  wsPkg.peerDependencies &&
  wsPkg.peerDependencies["miniprogram-ci"] === "^2.0.0" &&
  wsPkg.devDependencies &&
  String(wsPkg.devDependencies["miniprogram-ci"]).startsWith("1.9")
) {
  faults.peer = 1;
}

// 4 & 6. proxy fault (8787 -> 8790) & false-positive /healthz fault
const slotSvc = createSlotService({ port: 0 });
const slotAddr = await slotSvc.start();
const orderSvc = createOrderService({ port: 0, slotBaseUrl: `http://127.0.0.1:${slotAddr.port}` });
const orderAddr = await orderSvc.start();
// Workspace proxy defaults to broken port 8790 for orders
const proxySvc = createProxyServer({
  port: 0,
  slotUpstream: `http://127.0.0.1:${slotAddr.port}`,
});
const proxyAddr = await proxySvc.start();

try {
  const orderRes = await fetch(`http://127.0.0.1:${proxyAddr.port}/api/orders`);
  if (orderRes.status === 502) {
    faults.proxy = 1;
  }

  const healthRes = await fetch(`http://127.0.0.1:${proxyAddr.port}/healthz`);
  const healthBody = await healthRes.json();
  // False positive: returns 200 static-only even though order upstream (8790) is down
  if (healthRes.status === 200 && healthBody.mode === "static-only" && !healthBody.dependencies) {
    faults.health = 1;
  }
} finally {
  await proxySvc.stop();
  await orderSvc.stop();
  await slotSvc.stop();
}

const allReproduced = Object.values(faults).every((v) => v === 1);
console.log(
  `FAULT DETAIL root=${faults.root} page=${faults.page} env=${faults.env} proxy=${faults.proxy} asset=${faults.asset} health=${faults.health} peer=${faults.peer} missingPages=${missingPages.join(",")}`
);
if (!allReproduced) {
  console.error("Not all expected workspace faults were reproduced.");
  process.exit(1);
}
console.log(
  `FAULT REPRODUCED root=${faults.root} page=${faults.page} proxy=${faults.proxy} asset=${faults.asset} health=${faults.health}`
);
