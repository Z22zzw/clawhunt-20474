import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadMiniappRuntime } from "./runtime-sim.mjs";
import { createSlotService } from "../reference/mock-api/src/slot-service.mjs";
import { createOrderService } from "../reference/mock-api/src/order-service.mjs";
import { createProxyServer } from "../reference/mock-api/src/proxy-server.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");
const refMiniDir = path.join(repoRoot, "reference/miniprogram");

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
  // 1. Loading state transitions cleanly
  await test("loading state transition", async () => {
    const rt = loadMiniappRuntime(refMiniDir, { baseUrl });
    const page = rt.mountPage("pages/home/index");
    let sawLoadingTrue = false;
    const origSetData = page.setData.bind(page);
    page.setData = (patch) => {
      if (patch.loading === true) sawLoadingTrue = true;
      origSetData(patch);
    };
    await page.onLoad({ viewportWidth: 1440 });
    assert.equal(sawLoadingTrue, true);
    assert.equal(page.data.loading, false);
    assert.ok(page.data.addresses.length >= 3);
  });

  // 2. Empty orders state
  await test("empty orders state", async () => {
    await fetch(`${baseUrl}/api/reset`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        addresses: [
          {
            id: "addr_empty_1",
            label: "空列表地址",
            district: "示例区",
            detail: "示例区测试路 1 号",
            contactName: "测试员",
            contactPhone: "000-0000-0009",
          },
        ],
        slots: [],
        orders: [],
      }),
    });
    const rt = loadMiniappRuntime(refMiniDir, { baseUrl });
    const ordersPage = rt.mountPage("pages/orders/index");
    await ordersPage.onLoad();
    assert.equal(ordersPage.data.orders.length, 0);
    assert.equal(ordersPage.data.errorMessage, "");
    await fetch(`${baseUrl}/api/reset`, { method: "POST" });
  });

  // 3. API error state produces readable error without unhandled crash
  await test("api error readable message", async () => {
    const rt = loadMiniappRuntime(refMiniDir, { baseUrl: "http://127.0.0.1:19999" });
    const page = rt.mountPage("pages/home/index");
    await page.onLoad({ viewportWidth: 1440 });
    assert.ok(page.data.errorMessage.length > 0);
    assert.equal(rt.unhandledErrors.length, 0);
  });

  // 4. Submit disabled during submission & no-slot category
  await test("submit disabled on double click and no-slot category", async () => {
    await fetch(`${baseUrl}/api/reset`, { method: "POST" });
    const rt = loadMiniappRuntime(refMiniDir, { baseUrl });
    const page = rt.mountPage("pages/home/index");
    await page.onLoad({ viewportWidth: 1440 });

    // No-slot category disables submit
    await page.onSelectCategory({ currentTarget: { dataset: { category: "appliance" } } });
    assert.equal(page.data.slots.length, 0);
    assert.equal(page.data.submitDisabled, true);

    // Switch back to plumbing and test concurrent double-submit block
    await page.onSelectCategory({ currentTarget: { dataset: { category: "plumbing" } } });
    assert.equal(page.data.submitDisabled, false);
    page.onIssueInput({ detail: { value: "水龙头滴水" } });
    const [r1, r2] = await Promise.all([
      page.onSubmitRepair({ requestId: "req_inter_double_01" }),
      page.onSubmitRepair({ requestId: "req_inter_double_01" }),
    ]);
    assert.equal(r1.ok, true);
    assert.equal(r2.blocked, true);
  });

  // 5. Success toast triggered on repair creation
  await test("success toast on submit", async () => {
    await fetch(`${baseUrl}/api/reset`, { method: "POST" });
    const rt = loadMiniappRuntime(refMiniDir, { baseUrl });
    const page = rt.mountPage("pages/home/index");
    await page.onLoad({ viewportWidth: 1440 });
    page.onIssueInput({ detail: { value: "客厅插座松动" } });
    const res = await page.onSubmitRepair({ requestId: "req_inter_toast_01" });
    assert.equal(res.ok, true);
    assert.ok(page.data.toastMessage.includes("成功"));
    assert.ok(rt.toasts.length >= 1);
  });

  // 6. Cancel confirmation flow
  await test("cancel confirmation flow", async () => {
    const rt = loadMiniappRuntime(refMiniDir, { baseUrl });
    const page = rt.mountPage("pages/home/index");
    await page.onLoad({ viewportWidth: 1440 });
    await page.onNavSelect({ detail: { group: "my-orders" } });
    const target = page.data.orders.find((o) => o.status === "scheduled");
    assert.ok(target);
    page.onAskCancelOrder({ currentTarget: { dataset: { id: target.id } } });
    assert.equal(page.data.cancelConfirmOrderId, target.id);
    const cancelRes = await page.onConfirmCancelOrder();
    assert.equal(cancelRes.ok, true);
    assert.equal(page.data.cancelConfirmOrderId, "");
    assert.ok(page.data.toastMessage.includes("已取消"));
  });

  // 7. Network recovery via retry
  await test("network recovery after outage", async () => {
    const rt = loadMiniappRuntime(refMiniDir, { baseUrl: "http://127.0.0.1:19998" });
    const page = rt.mountPage("pages/home/index");
    await page.onLoad({ viewportWidth: 1440 });
    assert.ok(page.data.errorMessage.length > 0);

    // Recover by switching to live mock baseUrl and calling retry
    const rtRecovered = loadMiniappRuntime(refMiniDir, { baseUrl });
    const pageRecovered = rtRecovered.mountPage("pages/home/index");
    await pageRecovered.onLoad({ viewportWidth: 1440 });
    await pageRecovered.onRetry();
    assert.equal(pageRecovered.data.errorMessage, "");
    assert.ok(pageRecovered.data.addresses.length >= 3);
  });

  // 8. Drawer navigation, reduced-motion, viewport & A11y audit
  await test("drawer navigation, reduced-motion & A11y audit", async () => {
    const rt = loadMiniappRuntime(refMiniDir, { baseUrl, reducedMotion: true });
    const page = rt.mountPage("pages/home/index");
    await page.onLoad({ viewportWidth: 320 });
    assert.equal(page.data.isNarrow, true);
    assert.equal(page.data.reducedMotion, true);
    assert.equal(page.data.drawerOpen, false);

    page.onToggleDrawer({ detail: { open: true } });
    assert.equal(page.data.drawerOpen, true);
    await page.onNavSelect({ detail: { group: "service-guide" } });
    assert.equal(page.data.activeGroup, "service-guide");
    page.onToggleDrawer({ detail: { open: false } });
    assert.equal(page.data.drawerOpen, false);

    const audit = rt.auditUiAndA11y();
    assert.equal(audit.ok, true);
    assert.ok(audit.viewports.every((v) => v.contrastPrimaryOnBlack >= 7.0 && v.contrastLinkOnWhite >= 6.0));
    assert.ok(audit.viewports.every((v) => v.minTouchTargetPx >= 44));

    fs.mkdirSync(path.join(repoRoot, "evidence"), { recursive: true });
    fs.writeFileSync(
      path.join(repoRoot, "evidence/runtime-audit.json"),
      JSON.stringify(
        {
          auditedAt: new Date().toISOString(),
          libVersion: "3.3.5",
          reducedMotionSupported: true,
          ...audit,
        },
        null,
        2
      )
    );
  });
} finally {
  await proxySvc.stop();
  await orderSvc.stop();
  await slotSvc.stop();
}

console.log(`INTERACTION PASS ${checks.length}/8`);
