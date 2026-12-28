import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectDir = path.resolve(__dirname, "..");
const projectConfig = JSON.parse(fs.readFileSync(path.join(projectDir, "project.config.json"), "utf8"));
const srcRoot = path.resolve(projectDir, projectConfig.miniprogramRoot || "miniprogram/");
// 故障 5: 构建输出到 dist/build-legacy，与 miniprogram-ci dry-run 读取的 dist/miniprogram 不一致
const outDir = path.resolve(projectDir, "dist/build-legacy");

if (!fs.existsSync(srcRoot)) {
  console.error(`Build failed: miniprogramRoot not found at ${srcRoot}`);
  process.exit(1);
}

fs.rmSync(outDir, { recursive: true, force: true });
fs.cpSync(srcRoot, outDir, { recursive: true });
fs.writeFileSync(
  path.join(outDir, "build-manifest.json"),
  JSON.stringify(
    {
      builtAt: new Date().toISOString(),
      sourceRoot: projectConfig.miniprogramRoot,
      outputDir: "dist/build-legacy",
      libVersion: projectConfig.libVersion,
    },
    null,
    2
  )
);
console.log(`Built miniprogram assets to ${outDir}`);
