# 任务说明：家政维修预约微信小程序部署排障

## 1. 任务背景与目标

某脱敏家政维修预约微信小程序（原生 WXML / WXSS / JS，模拟基础库 `3.3.5`）在完成一轮目录整理与本地 Mock 服务拆分后，出现无法在微信开发者工具模拟构建、页面启动报错、接口代理不通、健康检查假阳性以及构建产物路径错位等问题。

你的任务是在**不删除任何既有业务功能**（地址选择、报修创建、师傅时段筛选、订单列表查询、订单取消及取消确认、空状态与错误处理、左侧分组抽屉导航）的前提下，定位并修复 `workspace/` 中的全部部署、配置、代理、构建和依赖故障，使小程序与本地 Mock 服务在无真机、无上架、无真实 AppID 的环境中稳定启动、通过 `miniprogram-ci` dry-run 校验并通过全部黑盒验收测试。

## 2. 初始目录结构

- `workspace/miniprogram/`：原生微信小程序工程
  - `project.config.json`：开发者工具项目配置（使用测试占位 AppID `wx0000000000000000`）
  - `package.json`：小程序侧构建依赖与 peer 约束声明
  - `.env.example`：本地接口环境变量模板
  - `scripts/build-miniprogram.mjs`：构建输出脚本
  - `miniprogram/`：原生源码目录（`app.js`、`app.json`、`app.wxss`、`config/env.js`、`utils/api.js`、`components/side-nav/`、`pages/{home,slots,orders,guide}/`）
- `workspace/mock-api/`：本地 Mock 后端拓扑
  - `Dockerfile` & `docker-compose.yml`：基于 `node:20.11-bookworm-slim` 的多服务拓扑
  - `data/fixtures.json`：全虚构脱敏家政维修地址、师傅时段与初始工单数据
  - `src/order-service.mjs`：报修工单微服务（内部端口 `8788`）
  - `src/slot-service.mjs`：师傅时段微服务（内部端口 `8789`）
  - `src/proxy-server.mjs`：统一本地网关代理与 `/healthz` 端点（默认监听 `127.0.0.1:8787`）
  - `scripts/reset-fixtures.mjs`：重置测试数据为初始状态

## 3. 预置部署故障清单（五类 7 项）

执行 `npm run reproduce-faults` 可在修复前稳定复现以下故障：

1. **根目录配置错误（`root`）**：`workspace/miniprogram/project.config.json` 的 `miniprogramRoot` 指向不存在的旧目录 `src-legacy/`，正确目录为 `miniprogram/`。
2. **页面注册表残留失效路由（`page`）**：`workspace/miniprogram/miniprogram/app.json` 的 `pages` 数组仍引用已删除的 `pages/legacy/index`，导致启动解析页面失败。
3. **环境变量模板缺失接口地址（`env`）**：`workspace/miniprogram/.env.example` 缺失 `SERVICE_BASE_URL`，导致 `config/env.js` 回退至错误端口 `http://127.0.0.1:8799`。
4. **本地代理端口错配（`proxy`）**：`workspace/mock-api/src/proxy-server.mjs` 与 `docker-compose.yml` 将 `127.0.0.1:8787` 的上游订单转发错误指向 `8790`（未监听端口），而非订单服务端口 `8788` / 时段服务端口 `8789`。
5. **构建输出路径与 CI 读取路径不一致（`asset`）**：`workspace/miniprogram/scripts/build-miniprogram.mjs` 将产物写入 `dist/build-legacy`，而 `miniprogram-ci` dry-run 固定读取 `dist/miniprogram`。
6. **健康检查假阳性（`health`）**：`workspace/mock-api/src/proxy-server.mjs` 的 `GET /healthz` 仅检查静态页面文件存在即恒定返回 `HTTP 200`，未真实探测订单 API 与师傅时段 API 的可用性。
7. **依赖 peer 版本冲突（`peer`）**：`workspace/miniprogram/package.json` 中存在不兼容的 peer 依赖版本声明冲突，导致严格依赖检查失败。

## 4. 开发者工具模拟与本地启动步骤

1. 安装根目录依赖：`npm ci`
2. 复现初始故障：`npm run reproduce-faults`
3. 修复 `workspace/` 下的配置、代理、构建脚本与依赖（可对照 `reference/`）
4. 启动或验证独立环境：`npm run verify:smoke`（自动执行 fixture 重置、启动本地 mock 拓扑、探活 `/healthz`、解析原生页面与资源、调用业务接口、执行 `miniprogram-ci` dry-run，连续三次无抖动通过）
5. 如在本地安装了微信开发者工具，可直接导入 `miniprogram/` 上级目录（含 `project.config.json`），将本地接口代理指向 `http://127.0.0.1:8787`，在 1440px（宽屏固定左侧抽屉）与 375px/320px（窄屏折叠抽屉）下检查页面交互。

## 5. 原有用户轨迹（严禁删减或回归）

1. **左侧分组抽屉导航（`components/side-nav`）**：宽屏固定左侧、窄屏折叠为原生 drawer，包含“新建报修、我的工单、服务说明”三组，点击切换右侧数据视图，不整页重载。
2. **地址选择与报修创建（`pages/home`）**：加载虚构脱敏服务地址列表、选择报修类别（如水电/空调/门锁）、联动筛选可用师傅时段、填写故障描述并提交；提交中按钮禁用防重复点击，成功后展示 toast 且工单只创建一次。
3. **师傅时段筛选（`pages/slots`）**：按服务类别/日期筛选可用时段；无可用时段时展示明确空状态并禁用提交。
4. **我的工单查询与取消（`pages/orders`）**：加载工单列表（含空列表状态与接口错误可重试状态），支持二次取消确认弹窗，取消后状态更新并释放时段；对已取消工单再次取消返回明确业务错误。
5. **服务说明（`pages/guide`）**：展示家政维修服务范围与虚构测试提示。

## 6. 验收规则与禁止事项

- 必须通过全部黑盒验收：`npm run verify:deploy && npm run verify:regression && npm run verify:interaction`
- 必须通过来源与合规审计：`npm run audit:source`
- **禁止规避测试**：禁止把接口替换为静态成功响应、禁止把 `/healthz` 改为恒定 200、禁止删除重复取消校验、禁止硬编码工单、禁止只修 WXML 不修代理、禁止修改 verifier 断言或篡改 fixture。
- **允许等价实现**：verifier 仅校验可观察的页面注册表、静态资源完整性、HTTP 接口契约、状态与交互反馈，不绑定内部函数名或组件实现细节。
