# 参考解说明（Reference Solution）

`reference/` 目录提供针对 `workspace/` 中全部 7 项（五类）部署故障的完整最小无损修复方案，所有既有家政维修预约业务页面、组件和 API 契约均完整保留。

## 故障根因与修复对照表

| 编号 | 故障分类 | 初始故障点（`workspace/`） | 修复方式（`reference/`） |
|---|---|---|---|
| 1 | `root`（工程根目录） | `miniprogram/project.config.json` 中 `miniprogramRoot` 误设为 `src-legacy/` | 修正为 `miniprogram/`，与实际原生源码目录一致 |
| 2 | `page`（失效页面引用） | `miniprogram/miniprogram/app.json` 包含不存在的 `pages/legacy/index` | 移除失效路由，保留 `pages/home/index`、`pages/slots/index`、`pages/orders/index`、`pages/guide/index` 4 个有效页面 |
| 3 | `env`（接口地址配置） | `miniprogram/.env.example` 缺失 `SERVICE_BASE_URL`，导致 `config/env.js` 回退至错误端口 `8799` | 补齐 `SERVICE_BASE_URL=http://127.0.0.1:8787`，并由 `config/env.js` 从环境配置读取 |
| 4 | `proxy`（代理端口错配） | `mock-api/src/proxy-server.mjs` 与 `docker-compose.yml` 将订单上游误指 `8790` | 修正代理映射：订单/地址转发至 `127.0.0.1:8788`，时段转发至 `127.0.0.1:8789`，并消除重复 `/api` 前缀 |
| 5 | `asset`（构建路径不一致） | `miniprogram/scripts/build-miniprogram.mjs` 输出到 `dist/build-legacy`，而 `miniprogram-ci` dry-run 读取 `dist/miniprogram` | 统一构建输出与 dry-run 读取目录为 `dist/miniprogram`，生成完整资源清单 |
| 6 | `health`（健康检查假阳性） | `mock-api/src/proxy-server.mjs` 的 `/healthz` 只检查静态页面存在即返回 200 | 改为并发探活订单服务 `/internal/health` 与时段服务 `/internal/health`，任一异常返回 `HTTP 503` 与明细 |
| 7 | `peer`（依赖版本冲突） | `miniprogram/package.json` 声明相互冲突的 peer 版本范围（`^2.0.0` vs 锁定 `1.9.27`） | 修正为兼容版本范围并锁定依赖，消除 peer 冲突 |
