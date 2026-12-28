import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectDir = path.resolve(__dirname, "..");
const projectConfig = JSON.parse(fs.readFileSync(path.join(projectDir, "project.config.json"), "utf8"));
const srcRoot = path.resolve(projectDir, projectConfig.miniprogramRoot || "miniprogram/");
// 修复 5: 统一输出至 dist/miniprogram，与 miniprogram-ci dry-run 读取路径一致
const outDir = path.resolve(projectDir, "dist/miniprogram");

if (!fs.existsSync(srcRoot)) {
  console.error(`Build failed: miniprogramRoot not found at ${srcRoot}`);
  process.exit(1);
}

const appJsonPath = path.join(srcRoot, "app.json");
if (!fs.existsSync(appJsonPath)) {
  console.error(`Build failed: app.json missing at ${appJsonPath}`);
  process.exit(1);
}

const appJson = JSON.parse(fs.readFileSync(appJsonPath, "utf8"));
for (const page of appJson.pages || []) {
  for (const ext of [".wxml", ".wxss", ".js", ".json"]) {
    const file = path.join(srcRoot, `${page}${ext}`);
    if (!fs.existsSync(file)) {
      console.error(`Build failed: missing page asset ${page}${ext}`);
      process.exit(1);
    }
  }
}

fs.rmSync(outDir, { recursive: true, force: true });
fs.cpSync(srcRoot, outDir, { recursive: true });
fs.writeFileSync(
  path.join(outDir, "build-manifest.json"),
  JSON.stringify(
    {
      builtAt: new Date().toISOString(),
      sourceRoot: projectConfig.miniprogramRoot,
      outputDir: "dist/miniprogram",
      libVersion: projectConfig.libVersion,
      pages: appJson.pages,
    },
    null,
    2
  )
);
console.log(`Built miniprogram assets to ${outDir}`);
