import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");

const IGNORE_DIRS = new Set(["node_modules", ".git", "dist"]);
const TEXT_EXTS = new Set([
  ".js",
  ".mjs",
  ".ts",
  ".json",
  ".wxml",
  ".wxss",
  ".md",
  ".yml",
  ".yaml",
  ".example",
  ".txt",
  ".log",
  ".py",
]);

function walk(dir, results = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (IGNORE_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full, results);
    } else {
      results.push(full);
    }
  }
  return results;
}

const files = walk(repoRoot);
const findings = {
  secrets: [],
  real_accounts: [],
  prod_hosts: [],
  abs_paths: [],
  license_issues: [],
};

// Build patterns dynamically so this script does not false-positive on itself
const secretRegexes = [
  new RegExp("BEGIN" + " (RSA |EC |OPENSSH )?PRIVATE KEY"),
  new RegExp("\\bgh" + "p_[A-Za-z0-9]{20,}"),
  new RegExp("\\bsk" + "-[A-Za-z0-9]{20,}"),
  new RegExp("\\bcph" + "_[A-Za-z0-9]{16,}"),
  new RegExp("\\bAK" + "IA[0-9A-Z]{16}"),
  new RegExp("Bearer\\s+eyJ[A-Za-z0-9_\\-\\.]{16,}"),
];

const realPhoneRegex = /(?<!\d)1[3-9]\d{9}(?!\d)/g;
const wxAppIdRegex = /\bwx[0-9a-f]{16}\b/gi;
const allowedPlaceholderAppIds = new Set(["wx0000000000000000"]);
const prodHostRegex = /\b(api\.weixin\.qq\.com|pay\.weixin\.qq\.com|mch\.weixin\.qq\.com|prod\.[a-z0-9-]+\.[a-z]{2,})\b/gi;
const absPathRegex = new RegExp("(?<![A-Za-z0-9_.-])(\\/" + "home\\/|\\/" + "Users\\/)|[A-Z]:\\\\Users\\\\");

for (const file of files) {
  const rel = path.relative(repoRoot, file).replace(/\\/g, "/");
  const base = path.basename(file);
  if (base === ".env" || base.endsWith(".key") || base.endsWith(".pem") || base.endsWith(".p12")) {
    findings.secrets.push(`Forbidden secret file: ${rel}`);
    continue;
  }

  const ext = path.extname(file);
  if (!TEXT_EXTS.has(ext) && base !== "Dockerfile") continue;
  const content = fs.readFileSync(file, "utf8");

  for (const rx of secretRegexes) {
    if (rx.test(content)) {
      findings.secrets.push(`Secret pattern matched in ${rel}`);
    }
  }

  const phones = content.match(realPhoneRegex) || [];
  if (phones.length > 0) {
    findings.real_accounts.push(`Potential real phone number in ${rel}: ${phones[0]}`);
  }

  const appIds = content.match(wxAppIdRegex) || [];
  for (const id of appIds) {
    if (!allowedPlaceholderAppIds.has(id.toLowerCase())) {
      findings.real_accounts.push(`Non-placeholder WeChat AppID in ${rel}: ${id}`);
    }
  }

  const prodMatches = content.match(prodHostRegex) || [];
  if (prodMatches.length > 0 && rel !== "docs/source-and-license.md" && rel !== "scripts/audit-source.mjs") {
    findings.prod_hosts.push(`Production host reference in ${rel}: ${prodMatches[0]}`);
  }

  if (absPathRegex.test(content) && rel !== "scripts/audit-source.mjs") {
    findings.abs_paths.push(`Absolute local path in ${rel}`);
  }
}

// Verify license documentation completeness
const licenseDocPath = path.join(repoRoot, "docs/source-and-license.md");
if (!fs.existsSync(licenseDocPath)) {
  findings.license_issues.push("Missing docs/source-and-license.md");
} else {
  const doc = fs.readFileSync(licenseDocPath, "utf8");
  for (const requiredToken of ["MIT", "Apache-2.0", "miniprogram-ci", "typescript", "AI 模型训练"]) {
    if (!doc.includes(requiredToken)) {
      findings.license_issues.push(`docs/source-and-license.md missing required token: ${requiredToken}`);
    }
  }
}

const totalIssues =
  findings.secrets.length +
  findings.real_accounts.length +
  findings.prod_hosts.length +
  findings.abs_paths.length +
  findings.license_issues.length;

if (totalIssues > 0) {
  console.error("SOURCE LICENSE AUDIT FAIL:", JSON.stringify(findings, null, 2));
  process.exit(1);
}

console.log(
  `SOURCE LICENSE AUDIT PASS files=all secrets=${findings.secrets.length} real_accounts=${findings.real_accounts.length} prod_hosts=${findings.prod_hosts.length}`
);
