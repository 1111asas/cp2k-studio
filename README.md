<div align="center">

# CP2K Studio

**面向 Windows 的 CP2K 图形界面（GUI），从官方算例上手，支持 SSH 远程计算和 MCP 接入。**

[下载安装包](https://github.com/1111asas/cp2k-studio/releases/download/v2.0.8/CP2K-Studio-2.0.8-ui-cp2k-Setup.exe)　·　[便携版](https://github.com/1111asas/cp2k-studio/releases/download/v2.0.8/CP2K-Studio-2.0.8-ui-cp2k-Portable.zip)　·　[演示视频](https://github.com/1111asas/cp2k-studio/releases/download/v2.0.8/CP2K-Studio-2.0.6-SSH-1080p.mp4)　·　[English](docs/en.md)

</div>

CP2K Studio 把输入编辑、作业提交和轨迹分析放在同一个桌面窗口里。初次接触 CP2K，可以从自带的水分子算例入手，对照图形面板和 `.inp` 原文理解参数。已有的计算目录也能直接打开。计算可在本机运行，也可通过 SSH 提交到服务器。Codex、Claude Code 和 Antigravity 可通过 MCP 操作工作台。

![CP2K Studio 工程视图与结构预览](docs/workspace.png)

## 核心功能

### 图形化输入与计算设置

- 从结构文件、轨迹中的某一帧或已有 CP2K 输入建立计算，内置官方 H₂O 和 H₂O-32 算例。
- 在参数面板设置计算类型、泛函、基组、赝势、SCF 求解方法和分子动力学参数。
- 在完整参数树中查找关键词、预览输入差异，支持导入与计算程序版本匹配的 XML 定义。

### 远程计算与作业管理

- 通过 SSH 浏览服务器目录、编辑输入、上传和下载文件。可保存多个服务器配置，支持 OpenSSH 别名、私钥和密码。
- 使用 Slurm 提交集群作业，或在普通 Linux 服务器上通过 nohup 后台运行。关闭窗口后，重新连接即可继续监控。
- 检测当前账户的队列，识别自定义作业名和独立运行目录。日志匹配不明确时，可按 JobID 手动关联目录。

### MCP 与内置助手

- Codex、Claude Code 和 Antigravity 可通过本机 MCP 查询计算进度、切换轨迹帧、选择原子和调用分析工具。
- 右侧助手支持本地摘要、OpenAI 兼容接口、Anthropic、Ollama 和本机 Codex CLI。
- 工作台操作使用独立的 `@` 指令。普通对话不会切换页面，计算提交和停止由用户在 GUI 中确认。

### 轨迹与数据分析

- 联动显示三维结构、计算日志和曲线，查看 SCF 残差、温度、能量和步耗时。
- 按元素或自定义分组选择原子，分析距离、键角、配位数和径向分布函数（RDF），对比轨迹的不同时间段。
- 调整晶胞显示、模型材质和配色，导出高清结构图、科研曲线和 Excel 数据。

![结构、时间轴与计算曲线联动](docs/analysis.png)

## 快速开始

1. 从 [Releases](https://github.com/1111asas/cp2k-studio/releases/latest) 下载 Windows x64 安装包，或完整解压便携版并运行 `CP2K Studio.exe`。
2. 在「打开 → 识别计算目录」载入已有结果，或从「新建计算」选择官方算例。
3. 本机计算在「设置 → 计算引擎」检测环境。远程计算从左上角「本机 → 添加服务器」连接，再到「计算设置」提交。

查看结果和编辑输入可离线使用。内置 CP2K 2026.2 SSMP 通过 WSL2 运行，需要 x86-64 Linux 发行版。本机多进程计算可配置外部 MPI 版本。远程计算使用服务器上的 CP2K。

## 文档索引

| 模块 | 说明 | 链接 |
| --- | --- | --- |
| 安装与入门 | WSL2、并行设置、单水分子算例和结果核对 | [入门教程](docs/start.md) |
| 工程与参数 | 结构导入、输入原文、参数树和轨迹输出 | [计算设置](docs/input.md) |
| 服务器 | SSH 认证、Slurm 资源、作业检测与重连 | [远程计算](docs/ssh.md) |
| MCP 与助手 | 客户端连接、模型服务和指令示例 | [接入指南](AGENT_GUIDE.md) |
| 分析与导出 | 实时监控、原子分组、RDF 和绘图 | [分析教程](docs/analysis.md) |
| 故障排查 | 引擎、只读输入、日志与轨迹匹配 | [常见问题](docs/faq.md) |
| 开发 | 环境准备、测试、构建和打包 | [构建说明](packaging/README.md) |

## 相关资源与许可

[更新日志](CHANGELOG.md) · [官方算例来源](examples/README.md) · [水分子结果包](https://github.com/1111asas/cp2k-studio/releases/download/v2.0.8/SSH-H2O-Replay.zip) · [视频说明](https://github.com/1111asas/cp2k-studio/releases/download/v2.0.8/CP2K-Studio-2.0.6-Credits.txt) · [贡献指南](CONTRIBUTING.md) · [反馈问题](https://github.com/1111asas/cp2k-studio/issues)

CP2K Studio 是独立维护的社区项目，采用 [GPL-2.0-or-later](LICENSE) 许可。[CP2K](https://github.com/cp2k/cp2k) 和其他依赖保留各自的[许可证与署名](THIRD_PARTY.md)。发行页提供工作台源码、对应版本的 CP2K 源码和 SHA-256 校验值。
