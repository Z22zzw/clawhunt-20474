import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { createRequire } from "node:module";

/**
 * 独立黑盒微信小程序原生基础库 3.3.5 模拟器
 * 只加载目标目录的配置文件与页面脚本，不依赖业务内部模块路径。
 */
export function loadMiniappRuntime(miniappProjectDir, { baseUrl, reducedMotion = false } = {}) {
  const projectConfig = JSON.parse(fs.readFileSync(path.join(miniappProjectDir, "project.config.json"), "utf8"));
  const rootDir = path.resolve(miniappProjectDir, projectConfig.miniprogramRoot);
  const appJson = JSON.parse(fs.readFileSync(path.join(rootDir, "app.json"), "utf8"));
  const unhandledErrors = [];
  const toasts = [];
  let appInstance = null;

  const wx = {
    request({ url, method = "GET", data, header = {}, timeout = 3000, success, fail }) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeout);
      fetch(url, {
        method,
        headers: { "content-type": "application/json", ...header },
        body: method === "GET" || method === "HEAD" || data === undefined ? undefined : JSON.stringify(data),
        signal: controller.signal,
      })
        .then(async (res) => {
          clearTimeout(timer);
          const text = await res.text();
          let parsed = text;
          try {
            parsed = JSON.parse(text);
          } catch {
            // keep raw text
          }
          if (typeof success === "function") {
            success({ statusCode: res.status, data: parsed });
          }
        })
        .catch((err) => {
          clearTimeout(timer);
          if (typeof fail === "function") {
            fail({ errMsg: err.name === "AbortError" ? "request:fail timeout" : `request:fail ${err.message}` });
          }
        });
    },
    showToast(opts) {
      toasts.push(opts);
    },
  };

  function runScript(filePath, extraGlobals = {}) {
    const code = fs.readFileSync(filePath, "utf8");
    const makeRequire = (currentFile) => {
      const localRequire = createRequire(currentFile);
      return (spec) => {
        if (spec.startsWith(".")) {
          const resolved = path.resolve(path.dirname(currentFile), spec);
          const target = fs.existsSync(resolved) ? resolved : `${resolved}.js`;
          const mod = { exports: {} };
          const fn = new vm.Script(`(function(exports, require, module){ ${fs.readFileSync(target, "utf8")} })`, {
            filename: target,
          });
          const ctx = vm.createContext({
            console,
            setTimeout,
            clearTimeout,
            Promise,
            URL,
            fetch,
            wx,
            globalThis: { __MINIAPP_ENV__: { SERVICE_BASE_URL: baseUrl } },
            process: { env: { SERVICE_BASE_URL: baseUrl } },
            getApp: () => appInstance,
            ...extraGlobals,
          });
          fn.runInContext(ctx)(mod.exports, makeRequire(target), mod);
          return mod.exports;
        }
        return localRequire(spec);
      };
    };

    const ctx = vm.createContext({
      console,
      setTimeout,
      clearTimeout,
      Promise,
      URL,
      fetch,
      wx,
      require: makeRequire(filePath),
      globalThis: { __MINIAPP_ENV__: { SERVICE_BASE_URL: baseUrl } },
      process: { env: { SERVICE_BASE_URL: baseUrl } },
      getApp: () => appInstance,
      ...extraGlobals,
    });
    const script = new vm.Script(code, { filename: filePath });
    script.runInContext(ctx);
  }

  // Boot App
  runScript(path.join(rootDir, "app.js"), {
    App(def) {
      appInstance = {
        ...def,
        globalData: structuredClone(def.globalData || {}),
      };
      if (typeof appInstance.onLaunch === "function") {
        appInstance.onLaunch({ reducedMotion });
      }
    },
  });

  function mountPage(pagePath) {
    let pageDef = null;
    runScript(path.join(rootDir, `${pagePath}.js`), {
      Page(def) {
        pageDef = def;
      },
    });
    if (!pageDef) throw new Error(`Page did not register: ${pagePath}`);
    const instance = {
      ...pageDef,
      data: structuredClone(pageDef.data || {}),
      setData(patch) {
        Object.assign(this.data, patch);
      },
    };
    return instance;
  }

  function relativeLuminance(hex) {
    const clean = hex.replace("#", "");
    const rgb = [0, 2, 4].map((i) => parseInt(clean.slice(i, i + 2), 16) / 255);
    const lin = rgb.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
  }

  function contrastRatio(hex1, hex2) {
    const l1 = relativeLuminance(hex1);
    const l2 = relativeLuminance(hex2);
    const [hi, lo] = l1 >= l2 ? [l1, l2] : [l2, l1];
    return Number(((hi + 0.05) / (lo + 0.05)).toFixed(2));
  }

  function auditUiAndA11y() {
    const appWxss = fs.readFileSync(path.join(rootDir, "app.wxss"), "utf8");
    const homeWxml = fs.readFileSync(path.join(rootDir, "pages/home/index.wxml"), "utf8");
    const navWxml = fs.readFileSync(path.join(rootDir, "components/side-nav/side-nav.wxml"), "utf8");
    const navWxss = fs.readFileSync(path.join(rootDir, "components/side-nav/side-nav.wxss"), "utf8");

    const hasWarmWhite = appWxss.includes("#faf9f9");
    const hasSkyBlue = appWxss.includes("#9dd2ff");
    const hasLinkBlue = appWxss.includes("#0b57d0");
    const hasReducedMotion = appWxss.includes("prefers-reduced-motion");
    const hasMinHeight88Rpx = appWxss.includes("min-height: 88rpx");
    const hasAriaLabels = homeWxml.includes("aria-label") && navWxml.includes("aria-label");
    const hasDrawerNav = navWxml.includes('role="navigation"') && navWxss.includes(".side-nav--narrow");

    const viewports = [320, 768, 1440].map((w) => ({
      viewportWidth: w,
      isNarrow: w < 768,
      drawerVisibleInitially: w >= 768,
      contrastPrimaryOnBlack: contrastRatio("#9dd2ff", "#111827"),
      contrastLinkOnWhite: contrastRatio("#0b57d0", "#ffffff"),
      minTouchTargetPx: hasMinHeight88Rpx ? 44 : 0,
      unhandledErrors: [...unhandledErrors],
    }));

    return {
      ok:
        hasWarmWhite &&
        hasSkyBlue &&
        hasLinkBlue &&
        hasReducedMotion &&
        hasMinHeight88Rpx &&
        hasAriaLabels &&
        hasDrawerNav &&
        unhandledErrors.length === 0,
      tokens: { hasWarmWhite, hasSkyBlue, hasLinkBlue, hasReducedMotion, hasMinHeight88Rpx, hasAriaLabels, hasDrawerNav },
      viewports,
    };
  }

  return {
    projectConfig,
    appJson,
    appInstance,
    toasts,
    unhandledErrors,
    mountPage,
    auditUiAndA11y,
  };
}
