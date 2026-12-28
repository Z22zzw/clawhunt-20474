import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

/**
 * 参考修复版（reference）：
 * - 修复 4 (proxy): 订单上游指向 127.0.0.1:8788，时段上游指向 127.0.0.1:8789；拒绝重复 /api/api 前缀；支持 /api/reset 与超时 504
 * - 修复 6 (health): /healthz 并发真实探测订单 API 与时段 API，任一依赖异常返回 HTTP 503
 */
export function createProxyServer({
  port = Number(process.env.PROXY_PORT || 8787),
  host = "127.0.0.1",
  orderUpstream = process.env.ORDER_UPSTREAM || "http://127.0.0.1:8788",
  slotUpstream = process.env.SLOT_UPSTREAM || "http://127.0.0.1:8789",
  timeoutMs = Number(process.env.UPSTREAM_TIMEOUT_MS || 3000),
} = {}) {
  async function probe(baseUrl) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(`${baseUrl}/internal/health`, { signal: controller.signal });
      if (!res.ok) return { ok: false, status: res.status };
      const data = await res.json();
      return { ok: Boolean(data.ok), status: res.status, detail: data };
    } catch (err) {
      return { ok: false, error: err.name === "AbortError" ? "timeout" : err.message };
    } finally {
      clearTimeout(timer);
    }
  }

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url || "/", `http://${host}:${port}`);
    res.setHeader("Content-Type", "application/json; charset=utf-8");

    if (req.method === "GET" && url.pathname === "/healthz") {
      const [orderProbe, slotProbe] = await Promise.all([probe(orderUpstream), probe(slotUpstream)]);
      const healthy = orderProbe.ok && slotProbe.ok;
      res.writeHead(healthy ? 200 : 503);
      res.end(
        JSON.stringify({
          ok: healthy,
          status: healthy ? "ok" : "degraded",
          dependencies: {
            orderApi: orderProbe.ok ? "ok" : "down",
            slotApi: slotProbe.ok ? "ok" : "down",
          },
          checks: {
            orderApi: orderProbe,
            slotApi: slotProbe,
          },
        })
      );
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/reset") {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      const body = chunks.length ? Buffer.concat(chunks) : undefined;
      try {
        const [r1, r2] = await Promise.all([
          fetch(`${slotUpstream}/internal/reset`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body,
          }),
          fetch(`${orderUpstream}/internal/reset`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body,
          }),
        ]);
        if (!r1.ok || !r2.ok) {
          res.writeHead(502);
          res.end(JSON.stringify({ ok: false, code: "RESET_FAILED", message: "Fixture 重置失败" }));
          return;
        }
        res.writeHead(200);
        res.end(JSON.stringify({ ok: true, slotReset: await r1.json(), orderReset: await r2.json() }));
      } catch (err) {
        res.writeHead(502);
        res.end(JSON.stringify({ ok: false, code: "RESET_ERROR", message: err.message }));
      }
      return;
    }

    // 防止代理路径出现重复 /api/api 前缀
    if (url.pathname.startsWith("/api/api/")) {
      res.writeHead(404);
      res.end(JSON.stringify({ code: "DUPLICATE_API_PREFIX", message: "禁止重复的 /api 前缀路径" }));
      return;
    }

    let targetBase = null;
    const upstreamPath = url.pathname.replace(/^\/api/, "") + url.search;
    if (url.pathname === "/api/slots" || url.pathname.startsWith("/api/slots/")) {
      targetBase = slotUpstream;
    } else if (
      url.pathname === "/api/orders" ||
      url.pathname.startsWith("/api/orders/") ||
      url.pathname === "/api/addresses"
    ) {
      targetBase = orderUpstream;
    }

    if (!targetBase) {
      res.writeHead(404);
      res.end(JSON.stringify({ code: "UNKNOWN_ROUTE", message: `未知接口路径: ${url.pathname}` }));
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      const body = chunks.length ? Buffer.concat(chunks) : undefined;
      const upstreamRes = await fetch(`${targetBase}${upstreamPath}`, {
        method: req.method,
        headers: { "content-type": req.headers["content-type"] || "application/json" },
        body: req.method === "GET" || req.method === "HEAD" ? undefined : body,
        signal: controller.signal,
      });
      const text = await upstreamRes.text();
      res.writeHead(upstreamRes.status);
      res.end(text);
    } catch (err) {
      if (err.name === "AbortError") {
        res.writeHead(504);
        res.end(JSON.stringify({ code: "UPSTREAM_TIMEOUT", message: "后端服务响应超时，请稍后重试" }));
      } else {
        res.writeHead(502);
        res.end(JSON.stringify({ code: "BAD_GATEWAY", message: `后端服务连接失败: ${err.message}` }));
      }
    } finally {
      clearTimeout(timer);
    }
  });

  return {
    server,
    config: { host, port, orderUpstream, slotUpstream, timeoutMs },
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
  const proxy = createProxyServer();
  proxy.start().then(({ host, port }) => {
    console.log(
      `[proxy-server] listening on http://${host}:${port} -> order=${proxy.config.orderUpstream}, slot=${proxy.config.slotUpstream}`
    );
  });
}
