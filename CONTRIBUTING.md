# 参与 CP2K Studio

[提出问题或建议](https://github.com/1111asas/cp2k-studio/issues)时，请写出你的目标、软件版本、运行环境、最短操作步骤和实际结果。界面问题可附小范围截图。尽量用官方 H₂O 或合成数据复现，去掉个人路径、账户、密钥、集群地址和未公开的计算内容。

## 提交代码

1. Fork 项目，从 `main` 创建分支。把修复限制在一个可独立验证的问题上。
2. 按[构建说明](packaging/README.md)准备 Node.js 22 和 WSL 环境，执行 `npm ci --prefix agent-sdk`、`node agent-sdk/bundle.cjs` 和 `npm test`。
3. 改动解析、单位换算或分析时，请说明数据来源、单位、边界条件和预期数值。改动界面时，请附复现步骤或前后截图。远程功能请使用测试环境，避免依赖特定主机、分区或个人目录。
4. 发起 Pull Request，说明解决的问题和验证结果。用户可见的变化请更新 [CHANGELOG.md](CHANGELOG.md) 及相关教程。

## 代码位置

| 内容 | 路径 |
| --- | --- |
| 窗口、菜单、参数、曲线和工作台操作 | `app/` |
| 输入解析、计算定义和分析逻辑 | `domain/` |
| 结构显示与示例坐标 | `viewer/` |
| 桌面进程、预检和作业管理 | `main.cjs`、`preflight.cjs`、`engine.cjs` |
| SSH、文件和调度 | `ssh-connection.cjs`、`remote*.cjs` |
| 本机 MCP 与助手 | `agents.cjs`、`mcp-stdio.cjs`、`agent-sdk/` |
| 打包、测试和示例 | `packaging/`、`tests/`、`examples/` |

提交前检查变更清单。构建缓存、安装包和实际计算目录无需提交。新增依赖或素材时请保留来源和许可。
