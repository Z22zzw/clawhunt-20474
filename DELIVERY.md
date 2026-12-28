# ClawHunt #20474 交付正文草稿（待公开推送与人工终审后提交平台）

## 1. 交付物与公开仓库信息

- **订单编号**：`#20474` — `[客户代发] B5 部署排障·微信小程序·中等·#11461`
- **公开 GitHub 仓库**：`https://github.com/Z22zzw/clawhunt-20474`（**推送状态：本地仓库已初始化并完成提交，当前容器无 GitHub 推送凭据，待 Muse/William 在具备 `Z22zzw` 推送权限的环境执行创建公开仓并 `git push -u origin main` 后即可匿名访问**）
- **题包主体 Commit**：`bcf11a710d76fefb300a4bd6cd3f08438f0a8816`（分支 `main`，含完整源码、参考解、黑盒/对抗验证器、`package-lock.json` 与 `evidence/` 真实留证）
- **验证环境版本**：
  - OS: `Linux`
  - Node.js: `v24.22.1`（`engines` 要求 `>=20.11.0`，`Dockerfile` 锁定 `node:20.11-bookworm-slim`）
  - npm: `10.9.4`
  - `miniprogram-ci`: `1.9.27`
  - `typescript`: `5.4.5`
  - 微信小程序基础库模拟版本: `3.3.5`

---

## 2. 逐条验收标准（AC1–AC5）对照与交付证据

### AC1｜题包完整（任务说明、初始 workspace、参考解、verifier 齐全）
- **交付路径**：
  - 任务说明：`docs/task.md`（初始目录、7 项五类预置故障、开发者工具模拟步骤、原有用户轨迹与验收规则）
  - 初始故障工作区：`workspace/miniprogram/`（4 个原生 WXML/WXSS/JS/JSON 页面 + `components/side-nav` 原生组件 + 预置 `miniprogramRoot` 错指 `src-legacy/`、`app.json` 残留 `pages/legacy/index`、`.env.example` 缺失 `SERVICE_BASE_URL`、构建输出 `dist/build-legacy` 错位、`package.json` peer 冲突）与 `workspace/mock-api/`（订单/时段服务 + 8787->8790 代理错配 + `/healthz` 静态假阳性）
  - 参考修复解：`reference/miniprogram/`、`reference/mock-api/`、`reference/SOLUTION.md`
  - 独立验证器：`verifier/types.ts`、`verifier/runtime-sim.mjs`、`verifier/miniapp.blackbox.mjs`、`verifier/interaction.spec.mjs`、`verifier/adversarial.spec.mjs`
  - 来源授权：`docs/source-and-license.md`
  - 依赖锁定：`package.json` + `package-lock.json`
- **验证命令与真实输出**（见 `evidence/verify-package.log`）：
  ```text
  $ npm run verify:package
  AC1 PACKAGE PASS task=1 miniapp=1 mock=1 reference=1 verifier=1 license=1
  ```

### AC2｜环境能独立启动并稳定复现
- **交付路径**：`scripts/reproduce-faults.mjs`、`scripts/verify-smoke.mjs`、`scripts/miniprogram-ci-dryrun.mjs`、`reference/mock-api/docker-compose.yml`、`reference/mock-api/scripts/reset-fixtures.mjs`
- **故障复现（修复前）真实输出**（见 `evidence/reproduce-faults.log`）：
  ```text
  $ npm run reproduce-faults
  FAULT DETAIL root=1 page=1 env=1 proxy=1 asset=1 health=1 peer=1 missingPages=pages/legacy/index
  FAULT REPRODUCED root=1 page=1 proxy=1 asset=1 health=1
  ```
- **独立启动连续三次 Smoke（修复后）真实输出**（见 `evidence/verify-smoke.log`）：
  ```text
  $ npm run verify:smoke
  [smoke run 1/3] baseUrl=http://127.0.0.1:8787 pages=4 addresses=3 slots=3 orders=2 health=ok
  [smoke run 2/3] baseUrl=http://127.0.0.1:8787 pages=4 addresses=3 slots=3 orders=2 health=ok
  [smoke run 3/3] baseUrl=http://127.0.0.1:8787 pages=4 addresses=3 slots=3 orders=2 health=ok
  MINIAPP SMOKE PASS run=3 pages=4 api=ok assets=ok health=ok
  ```
- **说明**：全程仅绑定 `127.0.0.1`，不依赖微信登录、真机、上架或真实 AppID。

### AC3｜独立 verifier 覆盖部署健康、功能回归与交互状态
- **交付路径**：`verifier/miniapp.blackbox.mjs`、`verifier/interaction.spec.mjs`、`verifier/runtime-sim.mjs`、`evidence/runtime-audit.json`、`evidence/01-tool-wide.png` ~ `evidence/08-narrow-drawer.png`
- **验证命令与真实输出**（见 `evidence/verify-all.log`、`evidence/verify-types.log`）：
  ```text
  $ npm run verify:all
  DEPLOY PASS 13/13
  REGRESSION PASS 9/9
  INTERACTION PASS 8/8
  ALL VERIFIERS PASS

  $ npm run verify:types
  (exit 0, zero TypeScript diagnostics)
  ```
- **交互与可访问性实测摘要**（见 `evidence/runtime-audit.json`）：
  - 覆盖加载中、空列表、接口错误、提交禁用（并发双击 & 无时段）、成功 toast、取消确认、网络重试恢复、左侧分组抽屉切换与 `reduced-motion`；
  - 320 / 768 / 1440 三档视口均通过；主色天蓝 `#9dd2ff` 配 `#111827` 对比度 `11.06:1`，文字链接 `#0b57d0` 在 `#ffffff` 上对比度 `6.39:1`，按钮最小触达高度 `44px`，控制台未处理异常 `0`。

### AC4｜不完整实现与规避测试不通过；不同正确实现均通过
- **交付路径**：`verifier/adversarial.spec.mjs`
- **验证命令与真实输出**（见 `evidence/verify-adversarial.log`）：
  ```text
  $ npm run verify:adversarial
  ADVERSARIAL PASS caught=7/7 equiv_alt_fixture=9/9 equiv_reordered_pages=ok
  ```
- **说明**：对静态 200 假接口、恒定 200 假健康检查、删除重复取消校验、硬编码单工单、只修 WXML 不修代理、篡改 `miniprogramRoot`、跳过 `miniprogram-ci` 构建产物共 7 类规避变体均稳定拦截失败；使用第二份脱敏订单 fixture 与重排页面顺序的等价实现全部 9/9 通过。

### AC5｜来源与授权说明及合规扫描
- **交付路径**：`docs/source-and-license.md`、`scripts/audit-source.mjs`
- **验证命令与真实输出**（见 `evidence/audit-source.log`）：
  ```text
  $ npm run audit:source
  SOURCE LICENSE AUDIT PASS files=all secrets=0 real_accounts=0 prod_hosts=0
  ```
- **授权与合规**：全仓代码、文档、虚构 fixture 与验证器均为原创脱敏工程，MIT 授权覆盖 AI 模型训练、评测与改写加工；零真实 AppID、手机号、住址、私钥、生产域名或本机绝对路径。

---

## 3. 验收自检与环境说明

- 交付前 11 条自检清单逐条核验记录见 `docs/acceptance-checklist-20474.md`。
- **透明披露**：当前验收宿主机未安装 Docker 引擎，故 `workspace/mock-api/docker-compose.yml` 与 `reference/mock-api/docker-compose.yml`（基于 `node:20.11-bookworm-slim`）已按相同三服务拓扑完整提供，实际全套自动化验证在本地 Node `v24.22.1` 环境直接运行并通过。
