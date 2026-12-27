[项目首页](README.md) / MCP 与内置助手

# MCP 与内置助手

## 内置助手（Pi Agent Core）

通过标题栏的「AI 助手」展开或收起右侧边栏。配置模型服务后，可以直接用自然语言连续对话。模型可以在同一轮中按需调用工作台工具、回读结果。生成时可补充要求（steer）或点击停止。支持粘贴截图（`Ctrl + V`）、拖入图片或文本文件、附件预览与历史会话恢复。

只有当你在输入区主动输入 `@` 选择内置快捷预设时（例如 `@计算`、`@进度`、`@第10帧`、`@温度`、`@RDF对比 Si O 100`），工作台才直接执行对应本地快捷指令，无需经过在线模型；普通对话中提到“轨迹”“计算”等字样不会误触发本地预设。

| 接口协议 | 配置说明 |
| --- | --- |
| 离线 · 本地摘要 | 无需配置模型和网络，直接读取当前工作台计算摘要与告警 |
| OpenAI 兼容 / Responses | 填写服务地址、模型 ID 与 API Key |
| Anthropic · Messages | 填写接口地址、模型 ID 与 API Key |
| Ollama · Chat | 默认 `http://localhost:11434`，模型 ID 填本机已拉取模型 |
| Codex CLI · 本机登录 | 沿用已登录的 Windows 客户端，支持纯文本只读分析。图片与工作台操作使用模型服务档案 |

内置助手和外部 MCP 分别设置权限。

- **仅查看**　可查询工作台和终端记录。内置文件工具只读当前本地工作目录中的内容。
- **请求批准（默认）**　可直接修改模型、草稿和界面。跨目录读取、写入文件、执行命令、运行工作流、修改计算环境及提交或停止作业时，Studio 弹窗确认。
- **完全访问**　本次打开 Studio 期间免逐次批准。脚本和终端可使用当前系统账户的权限，关闭应用后恢复请求批准。

未选定本地工作目录时，助手仍可操作工作台。选定目录后才会启用本地文件与命令工具。切换目录后，旧对话保留在原目录下。

## 外部 MCP 客户端（Codex、Claude Code、Antigravity）

1. 在 Windows 桌面版打开“设置 → 智能体 · MCP”，选择客户端并点击“连接”。Studio 会写入当前用户的本地配置并启用连接。
2. 点击“测试连接”验证本机通讯，随后在客户端刷新 MCP 列表或重启客户端。
3. 外部 MCP 通过**结构化工具**直接读取与操作整个工作台，无需传入 `@` 或 `studio_command` 文本。首次接入可调用 `studio_windows` 查看打开的窗口和 `workspaceId`，用 `studio_inspect` 查看当前状态。`tools/list` 默认提供 30 个常用核心工具，全部 72 项能力（涵盖结构建模、坐标与晶胞编辑、CP2K XML 关键词检索与改写、工作流编排、专业分析、科研绘图、终端记录与作业状态）均可通过 `studio_search_api` / `studio_describe` / `studio_call` 按需检索与调用。
4. 在 Studio 中单独配置“外部 MCP 权限”。客户端自行运行的脚本和命令由客户端的权限设置管理。


![MCP 连接状态与 Codex、Claude Code、Antigravity 配置入口](docs/mcp.png)

## 2.2.0 桌面版操作

工具可直接调用，也可将名称和参数传给 `studio_call`。在多个窗口中操作时，先用 `studio_windows` 获取 `workspaceId`，将它放在最外层参数中。

| 操作 | 调用方法 |
| --- | --- |
| 选择算例与保存 | `studio_identify_folder` 返回多个算例时，用原目录和对应的 `candidateId` 再次调用。用 `studio_import` 或 `studio_project_save` 时，指定 `target` 为 `local` 或 `remote`。用 `studio_package` 的 `pack` 或 `relink` 打包或修复本机引用。 |
| 建模 | 用 `studio_structure_rules` 查询选区或逐帧统计，用 `studio_structure_fill` 混合填充。对 `studio_structure_candidates` 先执行 `generate`，再用 `batch` 把选中的候选送入工作流。候选编号从 1 开始，只在当前模型版本有效。 |
| 预优化与晶体学 | `studio_structure_optimize` 和 `studio_structure_crystal` 先用 `action=detect` 检测本机或 WSL Python 组件。核对预览后，用返回的 `token` 执行 `accept`。 |
| 检查与恢复 | 用 `studio_preflight` 检查草稿。回执不明时先用 `studio_recovery` 的 `pending` 查找，再用 `reconcile` 核对 `requestId`，用 `attach` 接回作业。建立原生续算草稿时，先 `scan`，再向 `draft` 传入 `options`，包括 `scanId`、从 0 开始的 `index` 和 `steps`。 |
| 工作流 | `studio_workflow` 的 `check` 预估任务数与并发占用，`results` 读取结果。用 `restore` 和 `runId` 载入断点，核对后调用 `studio_workflow_run` 并设置 `resume=true`。停止工作流保留已提交的计算。 |
| Slurm 托管 | `studio_hosted` 先执行 `preview`，核对空目录和资源后，提交时带上返回的 `revision`。支持 `GEO_OPT` 收敛后接 `ENERGY`、`ENERGY_FORCE` 或 `MD` 两阶段作业。 |

### 读取全程数据与定位事件

- `studio_data` 的 `series` 和 `log` 默认读取原文件全程。用 `scope=visible` 读可见范围，或用 `scope=range` 加 `first` 和 `last` 指定含首尾的横轴范围或日志行号。行号从 1 开始。用 `saveTo` 写出完整选区，分页只影响返回预览。
- `studio_extreme` 默认按 `matched` 定位有唯一对应轨迹帧的 MD 极值。查询全程最高温时，给 `studio_call` 传入下面的参数。结果含步号和来源，缺少对应帧时仍会返回实测值。

```json
{"name":"studio_extreme","args":{"metric":"temperature","maximum":true,"scope":"all"}}
```

- 将下面的参数传给 `studio_trajectory`，筛选原子 1 和 3 的距离连续至少两个采样帧小于 3 Å 的片段。用 `locateFrame` 指定事件起始帧进行复核。RDF 可另设 `blocks`，变胞数据可通过 `cellText` 提供 CP2K `.cell` 原文。

```json
{"mode":"events","rules":[{"type":"distance","i":1,"j":3,"op":"lt","cutoff":3}],"minFrames":2}
```

## 工作目录、推理等级与工具分工

- **工作目录与历史隔离**：内置助手输入栏支持查看和选择当前工作目录（默认跟随工程/输入所在目录，也可手动固定本地文件夹），历史对话抽屉支持“当前目录 / 全部对话”过滤。
- **推理等级（Reasoning Effort）**：可在“设置 → AI 服务”或发送栏下拉框选择模型推理强度（默认 / low / medium / high / xhigh），针对 OpenAI Responses、Chat Completions 与 Anthropic Thinking 自动映射协议字段，遇不支持的参数自动回退重试。
- **工作台工具与文件系统工具协同**：内置助手同时具备 Studio 工作台工具与 Pi Coding Agent 本地工具（`read`、`ls`、`find`、`grep`、`edit`、`write`、`powershell`、`bash`，均受当前权限档位约束）。界面/3D 视图/草稿/关键词/远程作业状态通过 Studio 工具读取与操作；大文件解析、批量脚本计算与自定义后处理可直接在工作目录中读写和执行命令。
- **大文件**　`studio_data` 与 `studio_trajectory` 默认返回摘要。用 `limit` 和 `offset` 调整预览，用 `saveTo` 导出数据。

### 客户端配置文件

| 客户端 | Windows 默认位置 | 服务条目 |
| --- | --- | --- |
| Codex | `%USERPROFILE%\.codex\config.toml`（支持 `CODEX_HOME`） | `[mcp_servers.cp2k_studio]` |
| Claude Code | `%USERPROFILE%\.claude.json`（支持 `CLAUDE_CONFIG_DIR`） | `mcpServers` 下的 `cp2k-studio` |
| Antigravity | `%USERPROFILE%\.gemini\config\mcp_config.json`（兼容旧版 `.gemini\antigravity\mcp_config.json`） | `mcpServers` 下的 `cp2k-studio` |

点击“复制配置”可获取本机对应的 TOML 或 JSON 片段供手动合并。修改已有文件前会在同目录保留 `.cp2k-backup` 备份。便携版移动目录后请重新点击“连接”。

![OpenAI 兼容服务的地址、模型名与 API Key 设置](docs/api.png)

## 工作台 `@` 快捷预设（仅内置助手快捷菜单）

输入 `@` 查看候选；以下尖括号为必填参数，方括号为可省略参数：

| 指令 | 用途 |
| --- | --- |
| `@可用参数`、`@可用分组`、`@可用指标` | 列出当前工程的元素、分组、帧间指标与可绘曲线 |
| `@计算`、`@接入 2`、`@目录` | 检测后台任务、接入列表第 2 项或打开目录选择器 |
| `@进度`、`@计算设置`、`@日志`、`@轨迹`、`@第10帧` | 查看摘要、输入快照、输出日志或跳转指定帧 |
| `@温度`、`@残差`、`@能量`、`@绘图 温度 势能` | 打开或叠加曲线 |
| `@最高 <指标>`、`@最低 <指标>` | 在有唯一对应轨迹帧的 MD 步中定位极值构型 |
| `@选中 3 5`、`@只看选中`、`@显示全部` | 选择或过滤三维视图原子 |
| `@建组 <名称> <编号>`、`@突出 <组名>`、`@样式 <组名> <颜色> [不透明度]` | 原子分组与着色 |
| `@RDF <组一> <组二>`、`@RDF对比 <组一> <组二> [每段帧数]` | 径向分布与首尾分段配位对比 |
| `@论文图 [白底或透明或当前背景] [宽度]` | 预览高分辨率结构图并保存为 PNG |

## 连接范围与远程模式

MCP 仅通过本机 [MCP stdio](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports) 与命名管道连接当前电脑上的 Studio，不监听网络端口。切换到远程 SSH 服务器后，工作台工具和 `@计算` 会针对当前活跃服务器查询状态、日志与队列；SSH 认证与计算提交确认仍在桌面窗口安全边界内完成。
