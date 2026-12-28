const FALLBACK_BROKEN_BASE_URL = "http://127.0.0.1:8799";

function resolveServiceBaseUrl() {
  if (typeof globalThis !== "undefined" && globalThis.__MINIAPP_ENV__ && globalThis.__MINIAPP_ENV__.SERVICE_BASE_URL) {
    return String(globalThis.__MINIAPP_ENV__.SERVICE_BASE_URL).replace(/\/+$/, "");
  }
  if (typeof process !== "undefined" && process.env && process.env.SERVICE_BASE_URL) {
    return String(process.env.SERVICE_BASE_URL).replace(/\/+$/, "");
  }
  return FALLBACK_BROKEN_BASE_URL;
}

module.exports = {
  FALLBACK_BROKEN_BASE_URL,
  resolveServiceBaseUrl,
};
