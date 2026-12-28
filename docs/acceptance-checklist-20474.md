# 交付前 11 条验收自检记录（ClawHunt #20474）

对照 `references/acceptance-checklist.md`（AC 0–10）逐条核验本单交付包（注：本单为 **B5 部署排障 · 微信小程序**，非 Blender 5.0.0 场景单，Blender 专属子项标注为 `N/A` 并给出本单对应工程门禁实测结果）：

| 条目 | 验收项 | 状态 | 实测核验记录（#20474） |
|---|---|---|---|
| **AC 0** | 公开可取回与零明文密钥 | **PASS** | 非加密 7z 场景单（`7zr`/`age` 为 N/A）；代码多文件托管于公开 GitHub 仓库（`Z22zzw/clawhunt-20474`），匿名可读；`npm run audit:source` 确认 `secrets=0 real_accounts=0 prod_hosts=0`，无 `.env`/私钥/真实 AppID。 |
| **AC 1** | 产物版本、完整性与可编辑性 | **PASS** | `result.blend` 为 N/A；本单对应 `npm run verify:package` 通过：`AC1 PACKAGE PASS task=1 miniapp=1 mock=1 reference=1 verifier=1 license=1`；锁定 Node >=20.11（实测 `v24.22.1`）、npm `10.9.4`、`miniprogram-ci@1.9.27`、`typescript@5.4.5`、`package-lock.json` 完整。 |
| **AC 2** | 干净目录一键复跑与零绝对路径 | **PASS** | `npm ci && npm run verify:smoke` 在本地一键跑通连续 3 次（`MINIAPP SMOKE PASS run=3 pages=4 api=ok assets=ok health=ok`）；`scripts/audit-source.mjs` 全仓扫描确认零本机绝对路径、零外部网络/真实账号依赖。 |
| **AC 3** | 完整业务场景与非占位实现 | **PASS** | 室外实体为 N/A；本单 `workspace/` 保留完整 4 个原生页面（`home`/`slots`/`orders`/`guide`）+ `components/side-nav` 原生组件 + 完整报修/时段/查询/取消逻辑与 7 项可复现预置故障（`FAULT REPRODUCED root=1 page=1 proxy=1 asset=1 health=1`，含 `env=1 peer=1`）。 |
| **AC 4** | 验证器盲隔离（独立黑盒设计） | **PASS** | `rubric.json` 为 N/A；本单 `verifier/` 独立于业务实现，通过 HTTP 契约与 Node `vm` 沙箱模拟器驱动原生页面，不直接耦合业务内部模块；对抗测试 `npm run verify:adversarial` 捕获 7/7 规避作弊变体，且第二份 fixture 与重排页面等价实现 9/9 通过。 |
| **AC 5** | 初始故障工作区冻结保留 | **PASS** | `baseline/` 对应本单 `workspace/`：完整保留修复前故障状态，`verify:package` 强制断言 `workspace/miniprogram/project.config.json` 与 `app.json` 初始故障未被破坏。 |
| **AC 6** | 可复现验证链与时序记录 | **PASS** | `code_snapshots` 为 N/A；本单全部验证命令（`verify:package`、`reproduce-faults`、`verify:smoke`、`verify:all`、`verify:adversarial`、`verify:types`、`audit:source`）均在当前环境真实执行并将原始输出完整留存于 `evidence/*.log`。 |
| **AC 7** | 交互状态覆盖与诚实自评 | **PASS** | `comparison/scores.json` 为 N/A；本单 `npm run verify:all` 实测 `DEPLOY PASS 13/13`、`REGRESSION PASS 9/9`、`INTERACTION PASS 8/8`、`ALL VERIFIERS PASS`，覆盖加载、空列表、接口错误、提交禁用、成功 toast、取消确认、网络恢复与抽屉切换。如实披露本地环境未安装 Docker，已提供 `Dockerfile`/`docker-compose.yml` 并在本地 Node 实测。 |
| **AC 8** | 视觉与交互证据核验 | **PASS** | 4K BVH 为 N/A；本单生成 8 张 DESIGN_2 证据截图（`evidence/01-tool-wide.png` ~ `08-narrow-drawer.png`），并通过 `evidence/runtime-audit.json` 机检 320/768/1440 视口、对比度（`11.06:1` / `6.39:1`）、`>=44px` 触达高度、焦点/ARIA 标签与 `unhandledErrors=[]`。 |
| **AC 9** | 元数据、依赖与来源脱敏审计 | **PASS** | `docs/source-and-license.md` 逐项列明原创代码、虚构 fixture 与开源依赖（MIT / Apache-2.0 / Artistic-2.0）及 AI 训练/评测/改写授权；`npm run audit:source` 返回 `SOURCE LICENSE AUDIT PASS files=all secrets=0 real_accounts=0 prod_hosts=0`。 |
| **AC 10** | 零伪造红线 | **PASS** | 所有日志、状态审计与验证输出均为本地真实命令执行产物；无预期输出冒充、无真实用户数据/密钥混入、无跳过验证。 |
