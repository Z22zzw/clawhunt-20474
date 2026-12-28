import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runCiDryRun } from "../scripts/miniprogram-ci-dryrun.mjs";
import { createSlotService } from "../reference/mock-api/src/slot-service.mjs";
import { createOrderService } from "../reference/mock-api/src/order-service.mjs";
import { createProxyServer } from "../reference/mock-api/src/proxy-server.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");

function parseArg(flag, fallback) {
  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && process.argv[idx + 1]) return process.argv[idx + 1];
  return fallback;
}

export async function runDeployChecks(targetRel = "reference") {
  const targetDir = path.resolve(repoRoot, targetRel);
  const miniDir = path.join(targetDir, "miniprogram");
  const checks = [];

  async function test(name, fn) {
    await fn();
    checks.push(name);
  }

  // 1. miniprogramRoot valid
  await test("miniprogramRoot exists", async () => {
    const cfg = JSON.parse(fs.readFileSync(path.join(miniDir, "project.config.json"), "utf8"));
    assert.equal(cfg.miniprogramRoot, "miniprogram/");
    assert.ok(fs.existsSync(path.join(miniDir, cfg.miniprogramRoot)));
  });

  // 2. app.json 4 valid pages, no legacy page
  await test("app.json declares 4 valid pages", async () => {
    const appJson = JSON.parse(fs.readFileSync(path.join(miniDir, "miniprogram/app.json"), "utf8"));
    assert.equal(appJson.pages.length, 4);
    assert.ok(!appJson.pages.includes("pages/legacy/index"));
  });

  // 3. all 4 page asset bundles present (no 404)
  await test("all 4 pages have wxml/wxss/js/json", async () => {
    const appJson = JSON.parse(fs.readFileSync(path.join(miniDir, "miniprogram/app.json"), "utf8"));
    for (const p of appJson.pages) {
      for (const ext of [".wxml", ".wxss", ".js", ".json"]) {
        assert.ok(fs.existsSync(path.join(miniDir, "miniprogram", `${p}${ext}`)), `Missing ${p}${ext}`);
      }
    }
  });

  // 4. side-nav native component intact
  await test("side-nav component assets intact", async () => {
    for (const ext of [".wxml", ".wxss", ".js", ".json"]) {
      assert.ok(fs.existsSync(path.join(miniDir, `miniprogram/components/side-nav/side-nav${ext}`)));
    }
  });

  // 5. .env.example defines SERVICE_BASE_URL on 127.0.0.1
  await test(".env.example defines SERVICE_BASE_URL", async () => {
    const envTxt = fs.readFileSync(path.join(miniDir, ".env.example"), "utf8");
    const m = envTxt.match(/^SERVICE_BASE_URL=(.+)$/m);
    assert.ok(m && m[1].startsWith("http://127.0.0.1:"));
  });

  // 6. package.json peerDependencies conflict resolved
  await test("miniprogram package.json has no peer conflict", async () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(miniDir, "package.json"), "utf8"));
    assert.ok(pkg.peerDependencies["miniprogram-ci"].startsWith("^1.9"));
  });

  // 7. build script outputs to dist/miniprogram
  await test("build script outputs to dist/miniprogram", async () => {
    execFileSync(process.execPath, [path.join(miniDir, "scripts/build-miniprogram.mjs")], { stdio: "pipe" });
    assert.ok(fs.existsSync(path.join(miniDir, "dist/miniprogram/build-manifest.json")));
  });

  // 8. miniprogram-ci dry-run succeeds
  await test("miniprogram-ci dry-run passes", async () => {
    const rep = await runCiDryRun(path.relative(repoRoot, miniDir));
    assert.equal(rep.ok, true);
    assert.equal(rep.pagesCount, 4);
  });

  // Start mock topology for checks 9..13
  const slotSvc = createSlotService({ port: 0 });
  const slotAddr = await slotSvc.start();
  const orderSvc = createOrderService({ port: 0, slotBaseUrl: `http://127.0.0.1:${slotAddr.port}` });
  const orderAddr = await orderSvc.start();
  const proxySvc = createProxyServer({
    port: 0,
    orderUpstream: `http://127.0.0.1:${orderAddr.port}`,
    slotUpstream: `http://127.0.0.1:${slotAddr.port}`,
  });
  const proxyAddr = await proxySvc.start();
  const baseUrl = `http://127.0.0.1:${proxyAddr.port}`;

  try {
    // 9. /healthz reports both orderApi and slotApi ok
    await test("/healthz healthy when both upstreams up", async () => {
      const res = await fetch(`${baseUrl}/healthz`);
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.ok, true);
      assert.equal(body.dependencies.orderApi, "ok");
      assert.equal(body.dependencies.slotApi, "ok");
    });

    // 10. /healthz returns 503 when orderApi is down
    await test("/healthz returns 503 when orderApi down", async () => {
      const brokenOrderProxy = createProxyServer({
        port: 0,
        orderUpstream: "http://127.0.0.1:19991",
        slotUpstream: `http://127.0.0.1:${slotAddr.port}`,
        timeoutMs: 800,
      });
      const bAddr = await brokenOrderProxy.start();
      try {
        const res = await fetch(`http://127.0.0.1:${bAddr.port}/healthz`);
        assert.equal(res.status, 503);
        const body = await res.json();
        assert.equal(body.ok, false);
        assert.equal(body.dependencies.orderApi, "down");
      } finally {
        await brokenOrderProxy.stop();
      }
    });

    // 11. /healthz returns 503 when slotApi is down
    await test("/healthz returns 503 when slotApi down", async () => {
      const brokenSlotProxy = createProxyServer({
        port: 0,
        orderUpstream: `http://127.0.0.1:${orderAddr.port}`,
        slotUpstream: "http://127.0.0.1:19992",
        timeoutMs: 800,
      });
      const bAddr = await brokenSlotProxy.start();
      try {
        const res = await fetch(`http://127.0.0.1:${bAddr.port}/healthz`);
        assert.equal(res.status, 503);
        const body = await res.json();
        assert.equal(body.ok, false);
        assert.equal(body.dependencies.slotApi, "down");
      } finally {
        await brokenSlotProxy.stop();
      }
    });

    // 12. Duplicate /api/api prefix rejected
    await test("proxy rejects duplicate /api/api prefix", async () => {
      const res = await fetch(`${baseUrl}/api/api/orders`);
      assert.equal(res.status, 404);
      const body = await res.json();
      assert.equal(body.code, "DUPLICATE_API_PREFIX");
    });

    // 13. Unknown route returns 404 JSON
    await test("unknown route returns 404 JSON", async () => {
      const res = await fetch(`${baseUrl}/api/does-not-exist`);
      assert.equal(res.status, 404);
      const body = await res.json();
      assert.equal(body.code, "UNKNOWN_ROUTE");
    });
  } finally {
    await proxySvc.stop();
    await orderSvc.stop();
    await slotSvc.stop();
  }

  return checks;
}

export async function runRegressionChecks({ customFixture = null } = {}) {
  const slotSvc = createSlotService({ port: 0 });
  const slotAddr = await slotSvc.start();
  const orderSvc = createOrderService({ port: 0, slotBaseUrl: `http://127.0.0.1:${slotAddr.port}` });
  const orderAddr = await orderSvc.start();
  const proxySvc = createProxyServer({
    port: 0,
    orderUpstream: `http://127.0.0.1:${orderAddr.port}`,
    slotUpstream: `http://127.0.0.1:${slotAddr.port}`,
  });
  const proxyAddr = await proxySvc.start();
  const baseUrl = `http://127.0.0.1:${proxyAddr.port}`;
  const checks = [];

  async function test(name, fn) {
    await fn();
    checks.push(name);
  }

  try {
    const resetRes = await fetch(`${baseUrl}/api/reset`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: customFixture ? JSON.stringify(customFixture) : undefined,
    });
    assert.equal(resetRes.status, 200);

    let firstAddrId = "";
    let firstSlotId = "";
    let createdOrderId = "";

    // 1. Addresses list
    await test("load addresses", async () => {
      const res = await fetch(`${baseUrl}/api/addresses`);
      assert.equal(res.status, 200);
      const data = await res.json();
      assert.ok(data.items.length >= 2);
      firstAddrId = data.items[0].id;
    });

    // 2. Plumbing slots list
    await test("filter plumbing slots", async () => {
      const res = await fetch(`${baseUrl}/api/slots?category=plumbing&available=true`);
      assert.equal(res.status, 200);
      const data = await res.json();
      assert.ok(data.items.length >= 1);
      firstSlotId = data.items[0].id;
    });

    // 3. AC category slots filter
    await test("filter ac slots", async () => {
      const res = await fetch(`${baseUrl}/api/slots?category=ac&available=true`);
      assert.equal(res.status, 200);
      const data = await res.json();
      assert.ok(data.items.length >= 1);
    });

    // 4. Create repair order appears exactly once
    await test("create order succeeds and appears once", async () => {
      const before = await (await fetch(`${baseUrl}/api/orders`)).json();
      const res = await fetch(`${baseUrl}/api/orders`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          addressId: firstAddrId,
          category: "plumbing",
          slotId: firstSlotId,
          issue: "卫生间花洒软管漏水",
          requestId: "req_regression_unique_001",
        }),
      });
      assert.equal(res.status, 201);
      const body = await res.json();
      createdOrderId = body.order.id;
      assert.equal(body.order.status, "scheduled");

      const after = await (await fetch(`${baseUrl}/api/orders`)).json();
      assert.equal(after.items.length, before.items.length + 1);
      assert.equal(after.items.filter((o) => o.id === createdOrderId).length, 1);
    });

    // 5. Invalid addressId rejected
    await test("invalid addressId returns 400 INVALID_ADDRESS_ID", async () => {
      const res = await fetch(`${baseUrl}/api/orders`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          addressId: "addr_nonexistent_999",
          category: "plumbing",
          slotId: firstSlotId,
          issue: "测试非法地址",
        }),
      });
      assert.equal(res.status, 400);
      const body = await res.json();
      assert.equal(body.code, "INVALID_ADDRESS_ID");
    });

    // 6. Duplicate submission rejected
    await test("duplicate requestId returns 409 DUPLICATE_SUBMISSION", async () => {
      const res = await fetch(`${baseUrl}/api/orders`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          addressId: firstAddrId,
          category: "plumbing",
          slotId: firstSlotId,
          issue: "重复提交测试",
          requestId: "req_regression_unique_001",
        }),
      });
      assert.equal(res.status, 409);
      const body = await res.json();
      assert.equal(body.code, "DUPLICATE_SUBMISSION");
    });

    // 7. No available slot category returns empty list
    await test("appliance category has zero available slots", async () => {
      const res = await fetch(`${baseUrl}/api/slots?category=appliance&available=true`);
      assert.equal(res.status, 200);
      const data = await res.json();
      assert.equal(data.items.length, 0);
    });

    // 8. Cancel order updates status & releases slot
    await test("cancel order updates status and releases slot", async () => {
      const res = await fetch(`${baseUrl}/api/orders/${encodeURIComponent(createdOrderId)}/cancel`, {
        method: "POST",
      });
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.order.status, "cancelled");

      const slotsRes = await (await fetch(`${baseUrl}/api/slots?category=plumbing`)).json();
      const released = slotsRes.items.find((s) => s.id === firstSlotId);
      assert.equal(released.available, true);
    });

    // 9. Re-cancelling cancelled order returns 409 ORDER_ALREADY_CANCELLED
    await test("re-cancelling cancelled order returns 409", async () => {
      const res = await fetch(`${baseUrl}/api/orders/${encodeURIComponent(createdOrderId)}/cancel`, {
        method: "POST",
      });
      assert.equal(res.status, 409);
      const body = await res.json();
      assert.equal(body.code, "ORDER_ALREADY_CANCELLED");
    });
  } finally {
    await proxySvc.stop();
    await orderSvc.stop();
    await slotSvc.stop();
  }

  return checks;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const mode = parseArg("--mode", "deploy");
  const target = parseArg("--target", "reference");
  if (mode === "deploy") {
    const checks = await runDeployChecks(target);
    console.log(`DEPLOY PASS ${checks.length}/13`);
  } else if (mode === "regression") {
    const checks = await runRegressionChecks();
    console.log(`REGRESSION PASS ${checks.length}/9`);
  } else {
    console.error(`Unknown mode: ${mode}`);
    process.exit(1);
  }
}
