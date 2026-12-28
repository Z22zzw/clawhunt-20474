import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE_PATH = path.resolve(__dirname, "../data/fixtures.json");

const CATEGORY_LABELS = {
  plumbing: "水电维修",
  ac: "空调清洗",
  lock: "门锁检修",
  appliance: "家电排查",
};

function loadFixtures(overrideData = null) {
  if (overrideData) return structuredClone(overrideData);
  return JSON.parse(fs.readFileSync(FIXTURE_PATH, "utf8"));
}

async function readJsonBody(req) {
  let raw = "";
  for await (const chunk of req) raw += chunk;
  if (!raw.trim()) return {};
  return JSON.parse(raw);
}

export function createOrderService({
  port = Number(process.env.ORDER_PORT || 8788),
  host = "127.0.0.1",
  slotBaseUrl = process.env.SLOT_UPSTREAM || "http://127.0.0.1:8789",
} = {}) {
  let state = loadFixtures();
  let seq = 1003;

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url || "/", `http://${host}:${port}`);
    res.setHeader("Content-Type", "application/json; charset=utf-8");

    if (req.method === "GET" && url.pathname === "/internal/health") {
      res.writeHead(200);
      res.end(
        JSON.stringify({
          ok: true,
          service: "order-service",
          status: "up",
          orderCount: state.orders.length,
        })
      );
      return;
    }

    if (req.method === "GET" && url.pathname === "/addresses") {
      res.writeHead(200);
      res.end(JSON.stringify({ items: state.addresses, total: state.addresses.length }));
      return;
    }

    if (req.method === "GET" && url.pathname === "/orders") {
      const status = url.searchParams.get("status") || "";
      const items = status ? state.orders.filter((o) => o.status === status) : state.orders;
      res.writeHead(200);
      res.end(JSON.stringify({ items, total: items.length }));
      return;
    }

    if (req.method === "POST" && url.pathname === "/orders") {
      let body;
      try {
        body = await readJsonBody(req);
      } catch {
        res.writeHead(400);
        res.end(JSON.stringify({ code: "INVALID_JSON", message: "请求体格式错误" }));
        return;
      }

      const { addressId, category, slotId, issue, requestId } = body;
      if (!addressId || typeof addressId !== "string") {
        res.writeHead(400);
        res.end(JSON.stringify({ code: "EMPTY_ADDRESS", message: "请选择服务地址" }));
        return;
      }
      const address = state.addresses.find((a) => a.id === addressId);
      if (!address) {
        res.writeHead(400);
        res.end(JSON.stringify({ code: "INVALID_ADDRESS_ID", message: `地址 ID 无效: ${addressId}` }));
        return;
      }
      if (!slotId || typeof slotId !== "string") {
        res.writeHead(400);
        res.end(JSON.stringify({ code: "NO_AVAILABLE_SLOT", message: "请选择可用的师傅上门时段" }));
        return;
      }
      if (!issue || !String(issue).trim()) {
        res.writeHead(400);
        res.end(JSON.stringify({ code: "EMPTY_ISSUE", message: "请填写报修问题描述" }));
        return;
      }
      if (requestId && state.orders.some((o) => o.requestId === requestId)) {
        res.writeHead(409);
        res.end(JSON.stringify({ code: "DUPLICATE_SUBMISSION", message: "请勿重复提交同一报修单" }));
        return;
      }

      let slotRes;
      try {
        slotRes = await fetch(`${slotBaseUrl}/slots/${encodeURIComponent(slotId)}/reserve`, {
          method: "POST",
        });
      } catch {
        res.writeHead(503);
        res.end(JSON.stringify({ code: "SLOT_SERVICE_UNAVAILABLE", message: "师傅时段服务暂不可用" }));
        return;
      }
      const slotPayload = await slotRes.json();
      if (!slotRes.ok) {
        res.writeHead(slotRes.status);
        res.end(JSON.stringify(slotPayload));
        return;
      }

      const slot = slotPayload.slot;
      const order = {
        id: `ord_${seq++}`,
        requestId: requestId || `req_${Date.now()}_${seq}`,
        addressId: address.id,
        addressText: address.detail,
        category: category || slot.category,
        categoryLabel: CATEGORY_LABELS[category || slot.category] || "综合维修",
        slotId: slot.id,
        slotLabel: `${slot.date} ${slot.window} · ${slot.masterName}`,
        issue: String(issue).trim(),
        status: "scheduled",
        createdAt: new Date().toISOString(),
      };
      state.orders.unshift(order);
      res.writeHead(201);
      res.end(JSON.stringify({ order, message: "报修工单创建成功" }));
      return;
    }

    const cancelMatch = url.pathname.match(/^\/orders\/([^/]+)\/cancel$/);
    if (req.method === "POST" && cancelMatch) {
      const order = state.orders.find((o) => o.id === cancelMatch[1]);
      if (!order) {
        res.writeHead(404);
        res.end(JSON.stringify({ code: "ORDER_NOT_FOUND", message: "未找到对应报修工单" }));
        return;
      }
      if (order.status === "cancelled") {
        res.writeHead(409);
        res.end(JSON.stringify({ code: "ORDER_ALREADY_CANCELLED", message: "该工单已取消，请勿重复操作" }));
        return;
      }
      order.status = "cancelled";
      order.cancelledAt = new Date().toISOString();
      try {
        await fetch(`${slotBaseUrl}/slots/${encodeURIComponent(order.slotId)}/release`, {
          method: "POST",
        });
      } catch {
        // best-effort release
      }
      res.writeHead(200);
      res.end(JSON.stringify({ order, message: "工单已取消" }));
      return;
    }

    if (req.method === "POST" && url.pathname === "/internal/reset") {
      const parsed = await readJsonBody(req).catch(() => null);
      state = parsed && parsed.addresses ? loadFixtures(parsed) : loadFixtures();
      seq = 1003;
      res.writeHead(200);
      res.end(JSON.stringify({ ok: true, orderCount: state.orders.length }));
      return;
    }

    res.writeHead(404);
    res.end(JSON.stringify({ code: "UNKNOWN_ROUTE", message: `未知订单接口: ${url.pathname}` }));
  });

  return {
    server,
    start: () =>
      new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(port, host, () => resolve({ host, port: server.address().port }));
      }),
    stop: () =>
      new Promise((resolve) => {
        server.closeAllConnections?.();
        server.close(() => resolve());
      }),
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const svc = createOrderService();
  svc.start().then(({ host, port }) => {
    console.log(`[order-service] listening on http://${host}:${port}`);
  });
}
