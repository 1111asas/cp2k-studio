![CP2K Studio · Graphical Interface for CP2K](docs/cover.png)

<p align="center">
  <a href="https://github.com/1111asas/cp2k-studio/releases/download/v2.2.2/CP2K-Studio-2.2.2-ui-cp2k-Setup.exe"><strong>Windows 安装包</strong></a>　·　
  <a href="https://github.com/1111asas/cp2k-studio/releases/download/v2.2.2/CP2K-Studio-2.2.2-ui-cp2k-Portable.zip">便携版</a>　·　
  <a href="https://github.com/1111asas/cp2k-studio/releases/download/v2.0.8/CP2K-Studio-SSH-GitHub-1080p.mp4">演示视频</a>　·　
  <a href="docs/start.md">使用文档</a>　·　
  <a href="docs/en.md">English</a>
</p>

**CP2K Studio 是面向 Windows 的开源 CP2K 图形界面，支持本机计算、SSH 远程计算和 MCP 接入。** 导入结构后，就能在面板里设置计算参数，生成完整的 `.inp` 文件。面板和输入原文可以对照查看，方便初学者熟悉 CP2K 的关键词和文件结构。

已经在集群上跑起来的计算也能直接接入。Studio 会把输入、日志、能量和轨迹关联起来，按计算步显示曲线和结构。Codex、Claude Code 和 Antigravity 可以通过 MCP 读取这份数据，在工作台里定位构型、选择原子和绘图。

<p align="center">
  <a href="docs/studio-cu111.png"><img src="docs/studio-cu111.png" width="100%" alt="在 Cu(111) 表面查看 CO₂ 和水分子，下方同步显示温度、势能和单步耗时"></a>
  <a href="docs/studio-input.png"><img src="docs/studio-input.png" width="49%" alt="在参数树中修改 NGRIDS，预览 CP2K 输入文件的变化"></a>
  <a href="docs/studio-trajectory.png"><img src="docs/studio-trajectory.png" width="49%" alt="从五个水分子的轨迹中定位 O7 和 O10 距离最短的一帧"></a>
</p>
<p align="center"><sub>Cu(111) 表面工程（演示数据）　·　输入文件修改对照　·　逐帧查看 O–O 距离</sub></p>

## 2.2 主要功能

| 模块 | 主要能力 |
| --- | --- |
| 交互建模与补氢 | 在三维画布点击放置原子、拖出新键、调整键级并平移或旋转选区，右键编辑原子属性；自动补氢结合手动键级与芳香环化合价并支持预览与撤销。支持分层选择、混合填充、缺陷与吸附候选、晶体学原胞/常规胞转换及结构预优化。 |
| 几何与晶胞优化 | 表单内置 `GEO_OPT` / `CELL_OPT` 参数设置与运行前检查，实时监控 SCF 与几何收敛状态。 |
| 工作流与服务器托管 | 流程图与步骤列表联动，支持批量执行、并发预算与结果对比；Slurm 托管作业支持 `GEO_OPT` 收敛后自动衔接单点能、能量与力或 MD。 |
| 任务检测与恢复中心 | 在任务页接回监控、从原生检查点续算或从当前帧重建草稿，按目录折叠管理本机辅助 CP2K 进程。 |
| 轨迹统计与分析 | 分栏显示参数、曲线与摘要，支持拖框缩放、样式调整与多格式导出，提供轨迹事件筛选、全程分块统计及变胞 `.cell` 匹配。 |
| 外观与面板布局 | 「设置 → 外观」支持独立主题弹窗（10 套深色 + 5 套浅色主题）与可视化 DIY 配色（色值及玻璃透明度/磨砂/光效调节）；卡片支持右键独立换色、面板拖拽缩放、折叠、分离窗口与布局记忆，最小化恢复保持流畅响应。 |
| 工程迁移 | 「打包工程与重新定位」可将草稿、建模历史、工作流定义与所选数据打包迁移并批量修复本地路径引用。 |

## 核心功能

### 输入编辑与计算设置

- 从结构文件、已有输入或轨迹中的一帧建立计算，设置晶胞、周期边界、泛函、基组、赝势和 SCF 求解方法。
- 完整参数树支持按关键词搜索、查看默认值和预览原文差异。不同版本的 CP2K 可导入对应的 XML 输入定义。

### 远程服务器与作业管理

- 通过 SSH 管理多台服务器，浏览远程目录、编辑输入，在 Slurm 集群或普通 Linux 服务器上提交后台计算。
- 「检测计算」能找到从终端或其他程序提交的作业，关联输入、日志和轨迹。关闭 Studio 后，远程作业继续运行。

### 结构、轨迹与数据分析

- 结构视图与曲线按 MD 步号关联。温度或能量出现异常时，可以查看对应的原子构型。
- 按元素、原子编号或自定义分组统计键长、键角、配位数和径向分布函数（RDF），导出 Excel 数据、矢量图和高清结构图。

### 建模、工作流与专业分析

- 内置建模工作区支持坐标编辑、晶胞与扩胞、切面、吸附、界面拼接及常见结构格式导入导出，工程同步保存建模版本历史。
- 支持多步骤工作流编排（中文参数表单、批量变量、条件与失败续跑）以及 DOS/PDOS、电荷、CUBE 等值面/差分、NEB 与自由能直方图等专业分析。

### MCP 与内置助手

- 内置助手接入 Pi Agent Core 与 Pi Coding Agent 工具，支持选定工作目录、切换推理等级、自然语言多步操作工作台与本地脚本协同，支持粘贴截图和附件；输入 `@` 仅用于快速调用内置本地预设。
- 外部 MCP 客户端通过结构化工具（含 30 个默认列出的工具，可通过 `studio_search_api`、`studio_describe` 和 `studio_call` 查找和调用其他操作）直接读取与操作工作台，并受只读、请求批准与会话完全访问三级权限控制。

## 快速开始

1. **安装**　Windows x64 安装包提供开始菜单入口。便携版完整解压后运行 `CP2K Studio.exe`。
2. **工程**　「打开 → 识别计算目录」载入已有结果。「新建计算」从结构或输入文件创建草稿。
3. **计算**　「设置 → 计算引擎」配置本机程序。左上角「本机 → 添加服务器」配置 SSH。「计算设置 → 准备运行」显示工作目录和并行参数。

编辑输入和分析结果可离线使用。内置 CP2K 2026.2 SSMP 通过 WSL2 运行。远程计算使用服务器上的 CP2K，本机无需安装 WSL2。

## 文档索引

| 模块 | 说明 | 文档 |
| --- | --- | --- |
| 安装与使用 | 运行环境、工程文件、计算提交与结果查看 | [通用流程](docs/start.md) |
| 计算设置 | 结构导入、参数面板、关键词检索、轨迹输出 | [输入文件](docs/input.md) |
| 远程计算 | SSH 认证、Slurm 资源、作业检测、断线重连 | [服务器配置](docs/ssh.md) |
| 数据分析 | 轨迹、原子分组、RDF、绘图与数据导出 | [分析工具](docs/analysis.md) |
| MCP 与助手 | 客户端连接、模型接口、工作台指令 | [接入说明](AGENT_GUIDE.md) |
| 故障排查 | 引擎、只读输入、远程任务与文件匹配 | [故障排查](docs/faq.md) |
| 开发 | 依赖、测试、Windows 构建与打包 | [构建说明](packaging/README.md) |

## 相关资源与许可

[版本与下载](https://github.com/1111asas/cp2k-studio/releases/latest) · [更新日志](CHANGELOG.md) · [官方算例来源](examples/README.md) · [视频说明](https://github.com/1111asas/cp2k-studio/releases/download/v2.0.8/CP2K-Studio-SSH-GitHub-Credits.txt) · [贡献指南](CONTRIBUTING.md) · [问题反馈](https://github.com/1111asas/cp2k-studio/issues)

CP2K Studio 是独立维护的社区项目，采用 [GPL-2.0-or-later](LICENSE) 许可。截图中的 [H₂O 输入](https://github.com/cp2k/cp2k/blob/v2026.2/tests/QS/regtest-ot-1/H2O.inp)和[五水分子构型](https://github.com/cp2k/cp2k/blob/v2026.2/tests/QMMM/QS/sample_xyz/5H2O_adaptive.xyz)来自 CP2K 官方测试集。CP2K 与其他依赖的许可见[第三方声明](THIRD_PARTY.md)。
