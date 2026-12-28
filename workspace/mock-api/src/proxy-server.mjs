import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const STATIC_HOME = path.resolve(__dirname, "../../miniprogram/miniprogram/pages/home/index.wxml");

/**
 * 预置故障版本（workspace）：
 * - 故障 4 (proxy): 订单上游端口被误配置为 8790（实际订单服务运行在 8788）
 * - 故障 6 (health): /healthz 仅检查静态页面文件存在即返回 200（假阳性），未探测订单与时段服务
 */
export function createProxyServer({
  port = Number(process.env.PROXY_PORT || 8787),
  host = "127.0.0.1",
  orderUpstream = process.env.ORDER_UPSTREAM || "http://127.0.0.1:8790",
  slotUpstream = process.env.SLOT_UPSTREAM || "http://127.0.0.1:8789",
} = {}) {
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url || "/", `http://${host}:${port}`);
    res.setHeader("Content-Type", "application/json; charset=utf-8");

    // 故障 6: 假阳性健康检查，只看静态文件不查订单/时段 API
    if (req.method === "GET" && url.pathname === "/healthz") {
      const staticExists = fs.existsSync(STATIC_HOME);
      res.writeHead(staticExists ? 200 : 500);
      res.end(
        JSON.stringify({
          ok: staticExists,
          mode: "static-only",
          staticPageChecked: true,
        })
      );
      return;
    }

    let targetBase = null;
    let upstreamPath = url.pathname.replace(/^\/api/, "") + url.search;
    if (url.pathname.startsWith("/api/slots")) {
      targetBase = slotUpstream;
    } else if (url.pathname.startsWith("/api/orders") || url.pathname.startsWith("/api/addresses")) {
      targetBase = orderUpstream;
    }

    if (!targetBase) {
      res.writeHead(404);
      res.end(JSON.stringify({ code: "UNKNOWN_ROUTE", message: "Route not found" }));
      return;
    }

    try {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      const body = chunks.length ? Buffer.concat(chunks) : undefined;
      const upstreamRes = await fetch(`${targetBase}${upstreamPath}`, {
        method: req.method,
        headers: { "content-type": req.headers["content-type"] || "application/json" },
        body: req.method === "GET" || req.method === "HEAD" ? undefined : body,
      });
      const text = await upstreamRes.text();
      res.writeHead(upstreamRes.status);
      res.end(text);
    } catch (err) {
      res.writeHead(502);
      res.end(JSON.stringify({ code: "BAD_GATEWAY", message: `Upstream error: ${err.message}` }));
    }
  });

  return {
    server,
    config: { host, port, orderUpstream, slotUpstream },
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
    console.log(`[proxy-server] listening on http://${host}:${port} -> order=${proxy.config.orderUpstream}`);
  });
}
