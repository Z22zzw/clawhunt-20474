import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE_PATH = path.resolve(__dirname, "../data/fixtures.json");

function loadFixtures(overrideData = null) {
  if (overrideData) return structuredClone(overrideData);
  return JSON.parse(fs.readFileSync(FIXTURE_PATH, "utf8"));
}

export function createSlotService({ port = Number(process.env.SLOT_PORT || 8789), host = "127.0.0.1" } = {}) {
  let state = { slots: loadFixtures().slots };

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url || "/", `http://${host}:${port}`);
    res.setHeader("Content-Type", "application/json; charset=utf-8");

    if (req.method === "GET" && url.pathname === "/internal/health") {
      const availableCount = state.slots.filter((s) => s.available).length;
      res.writeHead(200);
      res.end(JSON.stringify({ ok: true, service: "slot-service", status: "up", availableCount }));
      return;
    }

    if (req.method === "GET" && url.pathname === "/slots") {
      const category = url.searchParams.get("category") || "";
      const date = url.searchParams.get("date") || "";
      const onlyAvailable = url.searchParams.get("available") === "true";
      const items = state.slots.filter((s) => {
        if (category && s.category !== category) return false;
        if (date && s.date !== date) return false;
        if (onlyAvailable && !s.available) return false;
        return true;
      });
      res.writeHead(200);
      res.end(JSON.stringify({ items, total: items.length }));
      return;
    }

    const reserveMatch = url.pathname.match(/^\/slots\/([^/]+)\/reserve$/);
    if (req.method === "POST" && reserveMatch) {
      const slot = state.slots.find((s) => s.id === reserveMatch[1]);
      if (!slot) {
        res.writeHead(404);
        res.end(JSON.stringify({ code: "SLOT_NOT_FOUND", message: "未找到对应师傅时段" }));
        return;
      }
      if (!slot.available) {
        res.writeHead(409);
        res.end(JSON.stringify({ code: "NO_AVAILABLE_SLOT", message: "该师傅时段已被预约，请重新选择" }));
        return;
      }
      slot.available = false;
      res.writeHead(200);
      res.end(JSON.stringify({ ok: true, slot }));
      return;
    }

    const releaseMatch = url.pathname.match(/^\/slots\/([^/]+)\/release$/);
    if (req.method === "POST" && releaseMatch) {
      const slot = state.slots.find((s) => s.id === releaseMatch[1]);
      if (slot) slot.available = true;
      res.writeHead(200);
      res.end(JSON.stringify({ ok: true, slot: slot || null }));
      return;
    }

    if (req.method === "POST" && url.pathname === "/internal/reset") {
      let body = "";
      for await (const chunk of req) body += chunk;
      const parsed = body ? JSON.parse(body) : null;
      state = { slots: parsed?.slots ? structuredClone(parsed.slots) : loadFixtures().slots };
      res.writeHead(200);
      res.end(JSON.stringify({ ok: true, count: state.slots.length }));
      return;
    }

    res.writeHead(404);
    res.end(JSON.stringify({ code: "UNKNOWN_ROUTE", message: `未知时段接口: ${url.pathname}` }));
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
  const svc = createSlotService();
  svc.start().then(({ host, port }) => {
    console.log(`[slot-service] listening on http://${host}:${port}`);
  });
}
