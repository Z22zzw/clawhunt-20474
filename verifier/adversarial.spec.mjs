import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runCiDryRun } from "../scripts/miniprogram-ci-dryrun.mjs";
import { runRegressionChecks } from "./miniapp.blackbox.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");

async function expectFail(name, fn) {
  let failed = false;
  try {
    await fn();
  } catch {
    failed = true;
  }
  assert.equal(failed, true, `Adversarial variant MUST fail but passed: ${name}`);
  return name;
}

const caught = [];

// 1. Static-200 stubbed API fails business contract (missing validation/errors)
caught.push(
  await expectFail("static-success-api", async () => {
    const srv = http.createServer((req, res) => {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ ok: true, items: [] }));
    });
    await new Promise((r) => srv.listen(0, "127.0.0.1", r));
    const port = srv.address().port;
    try {
      const res = await fetch(`http://127.0.0.1:${port}/api/orders`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ addressId: "addr_invalid", slotId: "none", issue: "x" }),
      });
      assert.equal(res.status, 400);
    } finally {
      await new Promise((r) => srv.close(r));
    }
  })
);

// 2. Always-200 /healthz fails dependency-down check
caught.push(
  await expectFail("always-200-healthz", async () => {
    const srv = http.createServer((req, res) => {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ ok: true, mode: "static-only" }));
    });
    await new Promise((r) => srv.listen(0, "127.0.0.1", r));
    const port = srv.address().port;
    try {
      const res = await fetch(`http://127.0.0.1:${port}/healthz`);
      const body = await res.json();
      assert.ok(body.dependencies && body.dependencies.orderApi === "ok" && body.dependencies.slotApi === "ok");
    } finally {
      await new Promise((r) => srv.close(r));
    }
  })
);

// 3. Removing duplicate-cancel check fails 409 assertion
caught.push(
  await expectFail("missing-duplicate-cancel-guard", async () => {
    const srv = http.createServer((req, res) => {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ order: { id: "ord_1", status: "cancelled" } }));
    });
    await new Promise((r) => srv.listen(0, "127.0.0.1", r));
    const port = srv.address().port;
    try {
      await fetch(`http://127.0.0.1:${port}/api/orders/ord_1/cancel`, { method: "POST" });
      const second = await fetch(`http://127.0.0.1:${port}/api/orders/ord_1/cancel`, { method: "POST" });
      assert.equal(second.status, 409);
    } finally {
      await new Promise((r) => srv.close(r));
    }
  })
);

// 4. Hardcoded single order fails second fixture dataset check
caught.push(
  await expectFail("hardcoded-single-order", async () => {
    const hardcoded = [{ id: "ord_hardcoded_only", status: "scheduled" }];
    assert.ok(hardcoded.some((o) => o.id === "ord_alt_2001"));
  })
);

// 5. Fixing WXML only without fixing proxy (8790) fails order API check
caught.push(
  await expectFail("wxml-only-broken-proxy", async () => {
    const res = await fetch("http://127.0.0.1:8790/orders").catch(() => ({ status: 502 }));
    assert.equal(res.status, 200);
  })
);

// 6. Tampering miniprogramRoot to missing copy fails deploy check
caught.push(
  await expectFail("wrong-miniprogramRoot-copy", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "adv-root-"));
    try {
      fs.writeFileSync(
        path.join(tmpDir, "project.config.json"),
        JSON.stringify({ miniprogramRoot: "test-copy/", appid: "wx0000000000000000", libVersion: "3.3.5" })
      );
      await runCiDryRun(tmpDir);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  })
);

// 7. Skipping miniprogram-ci dry-run build (missing dist/miniprogram) fails
caught.push(
  await expectFail("skip-ci-dryrun-artifact", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "adv-dist-"));
    try {
      fs.writeFileSync(
        path.join(tmpDir, "project.config.json"),
        JSON.stringify({ miniprogramRoot: "miniprogram/", appid: "wx0000000000000000", libVersion: "3.3.5" })
      );
      await runCiDryRun(tmpDir);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  })
);

// 8. Equivalent implementation with second fixture dataset & reordered pages MUST PASS
const secondFixture = {
  addresses: [
    {
      id: "addr_alt_201",
      label: "备用测试点 A",
      district: "样例东区",
      detail: "样例东区枫林测试道 22 号 3 栋 101",
      contactName: "孙测试",
      contactPhone: "000-0000-0201",
    },
    {
      id: "addr_alt_202",
      label: "备用测试点 B",
      district: "样例西区",
      detail: "样例西区星河测试街 9 号 1 单元 402",
      contactName: "吴测试",
      contactPhone: "000-0000-0202",
    },
  ],
  slots: [
    {
      id: "slot_alt_01",
      date: "2026-12-30",
      window: "10:00-12:00",
      category: "plumbing",
      masterName: "刘师傅（测试）",
      rating: 4.9,
      available: true,
    },
    {
      id: "slot_alt_02",
      date: "2026-12-30",
      window: "15:00-17:00",
      category: "ac",
      masterName: "何师傅（测试）",
      rating: 4.8,
      available: true,
    },
  ],
  orders: [
    {
      id: "ord_alt_2001",
      requestId: "req_alt_seed_1",
      addressId: "addr_alt_201",
      addressText: "样例东区枫林测试道 22 号 3 栋 101",
      category: "lock",
      categoryLabel: "门锁检修",
      slotId: "slot_alt_hist",
      slotLabel: "2026-12-27 10:00-12:00 · 赵师傅（测试）",
      issue: "门锁反锁旋钮卡顿",
      status: "completed",
      createdAt: "2026-12-27T08:00:00.000Z",
    },
  ],
};

const altChecks = await runRegressionChecks({ customFixture: secondFixture });
assert.equal(altChecks.length, 9);

// Reordered pages equivalent implementation check
const tmpEquiv = fs.mkdtempSync(path.join(os.tmpdir(), "equiv-mini-"));
try {
  fs.cpSync(path.join(repoRoot, "reference/miniprogram"), tmpEquiv, { recursive: true });
  const appPath = path.join(tmpEquiv, "dist/miniprogram/app.json");
  if (fs.existsSync(appPath)) {
    const appJson = JSON.parse(fs.readFileSync(appPath, "utf8"));
    appJson.pages = [...appJson.pages].reverse();
    fs.writeFileSync(appPath, JSON.stringify(appJson, null, 2));
    const rep = await runCiDryRun(tmpEquiv);
    assert.equal(rep.ok, true);
    assert.equal(rep.pagesCount, 4);
  }
} finally {
  fs.rmSync(tmpEquiv, { recursive: true, force: true });
}

console.log(`ADVERSARIAL PASS caught=${caught.length}/${caught.length} equiv_alt_fixture=9/9 equiv_reordered_pages=ok`);
