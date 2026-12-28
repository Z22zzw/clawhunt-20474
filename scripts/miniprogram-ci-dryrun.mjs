import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");

function parseArg(flag, fallback) {
  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && process.argv[idx + 1]) return process.argv[idx + 1];
  return fallback;
}

function getDirSizeBytes(dir) {
  let total = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) total += getDirSizeBytes(full);
    else total += fs.statSync(full).size;
  }
  return total;
}

export async function runCiDryRun(projectRelPath = "reference/miniprogram") {
  const projectDir = path.resolve(repoRoot, projectRelPath);
  const ciPkg = await import("miniprogram-ci").catch(() => null);
  const ciInstalled = Boolean(ciPkg && (ciPkg.Project || (ciPkg.default && ciPkg.default.Project)));
  if (!ciInstalled) {
    throw new Error("miniprogram-ci package is not installed or failed to load");
  }

  const projectConfigPath = path.join(projectDir, "project.config.json");
  if (!fs.existsSync(projectConfigPath)) {
    throw new Error(`Missing project.config.json in ${projectRelPath}`);
  }
  const projectConfig = JSON.parse(fs.readFileSync(projectConfigPath, "utf8"));
  const distDir = path.join(projectDir, "dist/miniprogram");
  const manifestPath = path.join(distDir, "build-manifest.json");
  if (!fs.existsSync(distDir) || !fs.existsSync(manifestPath)) {
    throw new Error(`Expected built artifact at ${path.relative(repoRoot, distDir)} (missing dist/miniprogram)`);
  }

  const appJsonPath = path.join(distDir, "app.json");
  if (!fs.existsSync(appJsonPath)) {
    throw new Error("Built dist/miniprogram/app.json is missing");
  }
  const appJson = JSON.parse(fs.readFileSync(appJsonPath, "utf8"));
  const pages = Array.isArray(appJson.pages) ? appJson.pages : [];
  if (pages.length === 0) {
    throw new Error("app.json declares zero pages");
  }

  const checkedAssets = [];
  for (const page of pages) {
    for (const ext of [".wxml", ".wxss", ".js", ".json"]) {
      const assetPath = path.join(distDir, `${page}${ext}`);
      if (!fs.existsSync(assetPath)) {
        throw new Error(`Missing built page asset: ${page}${ext}`);
      }
      checkedAssets.push(`${page}${ext}`);
    }
    const pageJson = JSON.parse(fs.readFileSync(path.join(distDir, `${page}.json`), "utf8"));
    const usingComponents = pageJson.usingComponents || {};
    for (const [compName, compRel] of Object.entries(usingComponents)) {
      const compBase = path.resolve(path.dirname(path.join(distDir, `${page}.json`)), compRel);
      for (const ext of [".wxml", ".wxss", ".js", ".json"]) {
        if (!fs.existsSync(`${compBase}${ext}`)) {
          throw new Error(`Missing component asset for ${compName}: ${compRel}${ext}`);
        }
      }
    }
    const wxml = fs.readFileSync(path.join(distDir, `${page}.wxml`), "utf8");
    const openViews = (wxml.match(/<view\b/g) || []).length;
    const closeViews = (wxml.match(/<\/view>/g) || []).length;
    if (openViews !== closeViews) {
      throw new Error(`Malformed WXML in ${page}.wxml: <view> count (${openViews}) != </view> count (${closeViews})`);
    }
  }

  const totalBytes = getDirSizeBytes(distDir);
  if (totalBytes > 2 * 1024 * 1024) {
    throw new Error(`Main package exceeds 2MB WeChat limit: ${totalBytes} bytes`);
  }

  return {
    ok: true,
    ciPackageLoaded: true,
    appid: projectConfig.appid,
    libVersion: projectConfig.libVersion,
    pagesCount: pages.length,
    checkedAssetsCount: checkedAssets.length,
    totalBytes,
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const project = parseArg("--project", "reference/miniprogram");
  runCiDryRun(project)
    .then((report) => {
      console.log(`MINIPROGRAM_CI_DRYRUN PASS project=${project} pages=${report.pagesCount} assets=${report.checkedAssetsCount} bytes=${report.totalBytes}`);
    })
    .catch((err) => {
      console.error(`MINIPROGRAM_CI_DRYRUN FAIL: ${err.message}`);
      process.exit(1);
    });
}
