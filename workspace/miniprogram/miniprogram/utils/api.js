const { resolveServiceBaseUrl } = require("../config/env.js");

function request({ path, method = "GET", data, timeout = 3000 }) {
  const baseUrl = resolveServiceBaseUrl();
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return new Promise((resolve, reject) => {
    wx.request({
      url: `${baseUrl}${normalizedPath}`,
      method,
      data,
      timeout,
      header: { "content-type": "application/json" },
      success(res) {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          resolve(res.data);
          return;
        }
        const err = new Error((res.data && res.data.message) || `请求失败 (${res.statusCode})`);
        err.statusCode = res.statusCode;
        err.code = (res.data && res.data.code) || "HTTP_ERROR";
        err.payload = res.data;
        reject(err);
      },
      fail(err) {
        const e = new Error((err && err.errMsg) || "网络连接异常，请检查本地 Mock 服务");
        e.code = "NETWORK_ERROR";
        reject(e);
      },
    });
  });
}

module.exports = {
  getHealth: () => request({ path: "/healthz", method: "GET" }),
  listAddresses: () => request({ path: "/api/addresses", method: "GET" }),
  listSlots: ({ category = "", date = "", available = false } = {}) => {
    const params = [];
    if (category) params.push(`category=${encodeURIComponent(category)}`);
    if (date) params.push(`date=${encodeURIComponent(date)}`);
    if (available) params.push("available=true");
    const qs = params.length ? `?${params.join("&")}` : "";
    return request({ path: `/api/slots${qs}`, method: "GET" });
  },
  listOrders: ({ status = "" } = {}) => {
    const qs = status ? `?status=${encodeURIComponent(status)}` : "";
    return request({ path: `/api/orders${qs}`, method: "GET" });
  },
  createOrder: (payload) => request({ path: "/api/orders", method: "POST", data: payload }),
  cancelOrder: (orderId) =>
    request({ path: `/api/orders/${encodeURIComponent(orderId)}/cancel`, method: "POST" }),
};
