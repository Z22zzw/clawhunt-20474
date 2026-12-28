# ClawHunt #20474 — 微信小程序部署排障基准题包（家政维修预约）

本仓库为 **B5 部署排障 · 微信小程序 · 中等** 完整可复现题包：包含预置 7 项（五类）部署与启动故障的原生微信小程序初始工作区、本地 Node Mock 服务、完整参考修复解、工程师独立设计的黑盒与对抗验证套件，以及来源与授权审计脚本。

## 目录结构

```text
.
├── docs/
│   ├── task.md                       # 完整题面：故障清单、模拟步骤、原有用户轨迹、验收标准
│   ├── source-and-license.md         # 原创声明、虚构 fixture 边界、开源依赖与许可证台账
│   └── acceptance-checklist-20474.md # 交付前自检记录
├── workspace/                        # 初始故障工作区（含完整业务页面 + 7 项预置部署故障）
│   ├── miniprogram/                  # 原生 WXML/WXSS/JS 小程序 + 故障构建脚本与依赖清单
│   └── mock-api/                     # 订单/师傅时段微服务 + 故障代理与假阳性健康检查
├── reference/                        # 参考修复解（保留全部原有业务逻辑，修复全部 7 项故障）
│   ├── miniprogram/
│   ├── mock-api/
│   └── SOLUTION.md
├── verifier/                         # 工程师独立黑盒验收套件（零业务源码耦合）
│   ├── types.ts / tsconfig.json      # TypeScript 5.4 契约类型
│   ├── runtime-sim.mjs               # 原生基础库 3.3.5 模拟运行时与可访问性/视口机检
│   ├── miniapp.blackbox.mjs          # 部署健康 (13/13) + 功能回归 (9/9)
│   ├── interaction.spec.mjs          # 交互状态与异常边界 (8/8)
│   └── adversarial.spec.mjs          # 9 种规避作弊对抗测试 + 等价实现测试
├── scripts/                          # 题包核验、故障复现、三连 smoke、CI dry-run、来源审计
└── evidence/                         # 真实运行原始日志与 8 张模拟视图截图
```

## 快速验收（零真机 / 零真实 AppID / 零外部账号）

```bash
npm ci
npm run verify:package
npm run reproduce-faults
npm run verify:smoke
npm run verify:all
npm run verify:adversarial
npm run verify:types
npm run audit:source
```

默认所有本地服务仅监听 `127.0.0.1`（主代理 `127.0.0.1:8787`），无任何真实手机号、住址、生产域名或有效微信 AppID。
