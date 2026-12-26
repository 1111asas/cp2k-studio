<div align="center">

<a href="docs/cover.png">
  <img src="docs/cover.png" width="100%" alt="CP2K Studio · Graphical Interface for CP2K">
</a>

<br/>

<h3>面向 Windows 的开源 CP2K 图形工作台</h3>
<p>交互建模 · 参数树对照 · 本机 / Slurm 托管 · 轨迹分析 · 内置 AI 助手与 MCP</p>

<p>
  <a href="https://github.com/1111asas/cp2k-studio/releases/latest">
    <img src="https://img.shields.io/github/v/release/1111asas/cp2k-studio?style=flat-square&label=Release&color=0EA5E9" alt="Release">
  </a>
  <img src="https://img.shields.io/badge/Platform-Windows%20x64-1D4ED8?style=flat-square" alt="Windows x64">
  <img src="https://img.shields.io/badge/CP2K-2026.2-6366F1?style=flat-square" alt="CP2K 2026.2">
  <img src="https://img.shields.io/badge/MCP-Ready-14B8A6?style=flat-square" alt="MCP Ready">
  <a href="LICENSE">
    <img src="https://img.shields.io/badge/License-GPL--2.0-475569?style=flat-square" alt="GPL-2.0 License">
  </a>
  <a href="https://github.com/1111asas/cp2k-studio/stargazers">
    <img src="https://img.shields.io/github/stars/1111asas/cp2k-studio?style=flat-square&color=F59E0B" alt="GitHub Stars">
  </a>
  <a href="https://github.com/1111asas/cp2k-studio/releases">
    <img src="https://img.shields.io/github/downloads/1111asas/cp2k-studio/total?style=flat-square&label=Downloads&color=10B981" alt="Downloads">
  </a>
</p>

<p>
  <a href="https://github.com/1111asas/cp2k-studio/releases/download/v2.3.1/CP2K-Studio-2.3.1-ui-cp2k-Setup.exe">
    <img src="https://img.shields.io/badge/Windows_%E5%AE%89%E8%A3%85%E5%8C%85-v2.3.1-0284C7?style=for-the-badge&logo=windows&logoColor=white" alt="Windows 安装包">
  </a>
  <a href="https://github.com/1111asas/cp2k-studio/releases/download/v2.3.1/CP2K-Studio-2.3.1-ui-cp2k-Portable.zip">
    <img src="https://img.shields.io/badge/%E4%BE%BF%E6%90%BA%E7%89%88-ZIP-1E293B?style=for-the-badge&logo=files&logoColor=white" alt="便携版 ZIP">
  </a>
  <a href="https://github.com/1111asas/cp2k-studio/releases/download/v2.0.8/CP2K-Studio-SSH-GitHub-1080p.mp4">
    <img src="https://img.shields.io/badge/%E6%BC%94%E7%A4%BA%E8%A7%86%E9%A2%91-1080p-6366F1?style=for-the-badge&logo=youtube&logoColor=white" alt="演示视频">
  </a>
  <a href="docs/start.md">
    <img src="https://img.shields.io/badge/%E4%BD%BF%E7%94%A8%E6%96%87%E6%A1%A3-Docs-0D9488?style=for-the-badge&logo=bookstack&logoColor=white" alt="使用文档">
  </a>
  <a href="docs/en.md">
    <img src="https://img.shields.io/badge/English-Docs-334155?style=for-the-badge" alt="English">
  </a>
</p>

</div>

**CP2K Studio 将建模、输入编辑、本机与集群作业管理、多步工作流、轨迹分析以及 AI 协同整合进同一个原生玻璃桌面工作台。** 导入结构即可生成并实时对照 `.inp` 文件，快速上手 CP2K 关键词；集群上正在运行或已完成的目录也能直接接回，关联日志、能量与轨迹并支持 MCP 客户端协同操作。

<p align="center">
  <a href="docs/studio-cu111.png">
    <img src="docs/studio-cu111.png" width="100%" alt="Cu(111) 表面 CO₂ 与水分子三维视图，底部同步呈现温度、势能与单步耗时玻璃卡片">
  </a>
  <sub>Cu(111) 表面催化体系（演示数据）—— 三维交互画布与实时热力学监测卡片同步联动</sub>
</p>

<p align="center">
  <img src="docs/divider.svg" width="100%" alt="">
</p>

## 架构全景

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/arch-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="docs/arch-light.svg">
    <img src="docs/arch-dark.svg" width="100%" alt="CP2K Studio 架构全景：交互建模 → 参数与计算 → 多步工作流 → 轨迹与分析，由内置 Pi Agent 与外部 MCP 生态双向协同">
  </picture>
</p>

<p align="center">
  <img src="docs/divider.svg" width="100%" alt="">
</p>

## 核心能力

### 同时看本机和多台服务器

[下载 v2.3.1](https://github.com/1111asas/cp2k-studio/releases/tag/v2.3.1) · [查看更新记录](CHANGELOG.md)

打开顶部的「监控台」。第一次看到的四张卡是内置示例。可点右上角的眼睛隐藏全部示例，再从「添加视图」开始。

1. 已用顶部「检测计算」找到任务时，直接在「已识别计算」勾选。也可以在监控台点「检测计算」，选择本机或已保存的服务器再开始检测。检测结果在本次会话内按机器保留，打开列表不会重新扫描。
2. 手动选择时打开「文件或目录」，选择「本机」，用「选择日志」打开输出文件，把「显示内容」设为「日志」。
3. 再添加一个视图，点「文件或目录」，选择已保存的 SSH 服务器，点「连接并浏览」，选中任务的输出文件。选「曲线」和一个指标，例如温度。需要第三台机器时重复这一步。新服务器先在顶部计算位置保存 SSH 配置。
4. 选「双栏」「四格」或「六格」并排看。拖动卡片标题换位置，拖右下角调大小。右键可以改玻璃配色、复制或隐藏卡片。隐藏后在「管理」里找回。
5. 点卡片标题栏的「弹出独立窗口」，可以置顶，主窗口切到其他模块后仍能跟踪更新。需要合回时选择停靠。

每张卡可单独设刷新间隔。监控只读取数据，关闭窗口、隐藏或移除视图都会保留原任务。布局保存在本机，重新启动后，服务器需要重新连接，识别列表需要重新检测。


<table width="100%">
  <tr>
    <td width="50%" valign="top">
      <h4>🧪 交互建模与智能补氢</h4>
      <p>在三维画布点击放置原子、拖出新键、调整键级并平移或旋转选区，右键编辑原子属性。自动补氢结合手动键级与芳香环化合价并支持预览与撤销；内置分层选择、混合填充、缺陷与吸附候选、原胞/常规胞转换与结构预优化。</p>
    </td>
    <td width="50%" valign="top">
      <h4>⚙️ 输入参数树与结构优化</h4>
      <p>覆盖晶胞、周期边界、泛函、基组、赝势与 SCF 方法，参数面板与 <code>.inp</code> 原文差异实时对照。内置 <code>GEO_OPT</code> / <code>CELL_OPT</code> 表单与运行前检查，支持不同 CP2K 版本的 XML 参数定义与逐帧重建草稿。</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h4>🔄 多步工作流与 Slurm 托管</h4>
      <p>流程图与步骤列表双向联动，支持批量变量、并发预算与跨步骤结果对比。可通过 SSH 管理多台 Linux 服务器，提交 Slurm 托管衔接任务（如 <code>GEO_OPT</code> 收敛后自动衔接单点能、能量与力或 MD），并在任务检测与恢复中心接回监控或断点续算。</p>
    </td>
    <td width="50%" valign="top">
      <h4>📊 轨迹统计与专业分析</h4>
      <p>结构视图与能量/温度曲线按 MD 步号实时联动；支持按元素、编号或原子组计算键长、键角、配位数与三维径向分布函数（RDF），提供事件筛选、全长分块统计及变胞 <code>.cell</code> 匹配，集成 DOS/PDOS、电荷、CUBE 等值面/差分、NEB 与自由能分析。</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h4>🤖 内置 AI 助手与 MCP 生态</h4>
      <p>内置助手接入 Pi Agent Core 与 Pi Coding Agent，支持选定工作目录、切换推理等级、看图理解、粘贴截图附件以及自然语言多步协同本地脚本。外部 Codex、Claude Code 与 Antigravity 可通过 30 个核心 MCP 工具及动态发现接口直连工作台，配有三档独立权限。</p>
    </td>
    <td width="50%" valign="top">
      <h4>🎨 玻璃质感与灵活工作台</h4>
      <p>「设置 → 外观」配备独立主题弹窗（10 套深色 + 5 套浅色预设）与可视化 DIY 配色（色值、玻璃透明度、磨砂与光效滑块）。支持卡片右键独立换色、面板拖拽缩放、折叠、分离窗口、布局记忆以及「打包工程与重新定位」。</p>
    </td>
  </tr>
</table>

<p align="center">
  <img src="docs/divider.svg" width="100%" alt="">
</p>

## 界面一览

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/showcase-workflow-dark.png">
    <source media="(prefers-color-scheme: light)" srcset="docs/showcase-workflow-light.png">
    <img src="docs/showcase-workflow-dark.png" width="100%" alt="CP2K Studio v2.2.2 玻璃工作流界面：自适应 GitHub 深浅色外观">
  </picture>
  <sub>多步工作流编排与玻璃态状态概览（随 GitHub 深/浅色模式自动切换预览）</sub>
</p>

<table width="100%">
  <tr>
    <td width="50%" align="center" valign="top">
      <a href="docs/showcase-modeling.png">
        <img src="docs/showcase-modeling.png" width="100%" alt="三维交互建模画布：原子绘制、键级编辑与结构操作">
      </a>
      <br/>
      <sub><strong>交互建模</strong> · 三维成键、补氢、晶胞与表面构建</sub>
    </td>
    <td width="50%" align="center" valign="top">
      <a href="docs/studio-input.png">
        <img src="docs/studio-input.png" width="100%" alt="参数树检索与 .inp 输入原文差异实时对照">
      </a>
      <br/>
      <sub><strong>参数对照</strong> · 检索关键词并即时预览输入差异</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center" valign="top">
      <a href="docs/showcase-analysis.png">
        <img src="docs/showcase-analysis.png" width="100%" alt="统一数据分析台与径向分布函数 RDF">
      </a>
      <br/>
      <sub><strong>轨迹统计</strong> · RDF、配位数与分块摘要交互绘图</sub>
    </td>
    <td width="50%" align="center" valign="top">
      <a href="docs/studio-trajectory.png">
        <img src="docs/studio-trajectory.png" width="100%" alt="五水分子轨迹逐帧定位 O7-O10 最短距离">
      </a>
      <br/>
      <sub><strong>步号联动</strong> · 从曲线或几何指标快速定位关键构型</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center" valign="top">
      <a href="docs/showcase-themes.png">
        <img src="docs/showcase-themes.png" width="100%" alt="独立主题弹窗：10 套深色与 5 套浅色主题预设">
      </a>
      <br/>
      <sub><strong>主题商店</strong> · 15 套深/浅预设与卡片独立换色</sub>
    </td>
    <td width="50%" align="center" valign="top">
      <a href="docs/showcase-diy.png">
        <img src="docs/showcase-diy.png" width="100%" alt="可视化 DIY 配色与玻璃透明度磨砂光效调节">
      </a>
      <br/>
      <sub><strong>DIY 外观</strong> · 自定义色板与玻璃磨砂质感参数</sub>
    </td>
  </tr>
</table>

<details>
  <summary>展开查看更多界面（浅色玻璃工作流 · MCP 客户端接入配置）</summary>
  <br/>
  <table width="100%">
    <tr>
      <td width="50%" align="center" valign="top">
        <a href="docs/showcase-workflow-light.png">
          <img src="docs/showcase-workflow-light.png" width="100%" alt="CP2K Studio 浅色玻璃态工作流界面">
        </a>
        <br/>
        <sub><strong>浅色玻璃主题</strong> · 清透磨砂质感与步骤参数面板</sub>
      </td>
      <td width="50%" align="center" valign="top">
        <a href="docs/mcp.png">
          <img src="docs/mcp.png" width="100%" alt="MCP 客户端接入配置与内置助手">
        </a>
        <br/>
        <sub><strong>MCP 接入中心</strong> · 一键写入 Codex / Claude Code / Antigravity 配置</sub>
      </td>
    </tr>
  </table>
</details>

<p align="center">
  <img src="docs/divider.svg" width="100%" alt="">
</p>

<a id="install"></a>

## 安装与环境指南

### 快速安装

| 项目 | 要求与说明 |
| --- | --- |
| **操作系统与架构** | Windows 10 / 11 64 位（x64 / x86-64） |
| **磁盘空间** | 程序本体约需 1 GB（解压后约 854 MB）；启用 WSL2 本机计算建议额外预留 2–4 GB 及算例空间 |
| **内存建议** | 仅编辑输入、建模与结果分析 4 GB 即可；WSL2 本机跑计算建议 8 GB 以上（常见 DFT / MD 建议 16 GB+） |
| **下载入口** | [最新版本发布页](https://github.com/1111asas/cp2k-studio/releases/latest)（请选择 Windows 安装包或便携版，不要下载 `Source.zip` 或 GitHub 自动生成的 Source code） |

| 发行版本 | 体积 | 适合场景与启动方式 |
| --- | --- | --- |
| **安装包（`Setup.exe`）** | 约 333 MB | 默认安装至 `%LOCALAPPDATA%\Programs\CP2K Studio`（当前用户权限即可安装，无需管理员权限），自动创建开始菜单与桌面快捷方式，卸载时保留个人工程与设置。 |
| **便携版（`Portable.zip`）** | 约 361 MB（解压约 854 MB） | 完整解压到可写目录后双击 `CP2K Studio.exe`，须保留同级 `resources` 文件夹；移动目录后若已接入 MCP，请在「设置 → 智能体 · MCP」重新点击「连接」。 |

> 发行包当前未做商业代码签名。如 Windows SmartScreen 弹出提示，点击「更多信息 → 仍要运行」。文件校验值见同页 `SHA256SUMS-2.3.1.txt`。

1. **下载并启动**：从 [Releases 最新页](https://github.com/1111asas/cp2k-studio/releases/latest)获取 `Setup.exe` 或 `Portable.zip`，安装或完整解压后运行 `CP2K Studio.exe`。
2. **载入或新建工程**：点击「打开 → 识别计算目录」接管已有算例，或通过「新建计算」从结构文件、已有输入或轨迹帧创建草稿。
3. **选择计算位置**：仅建模、改输入和看结果可离线直接使用；本机跑内置 CP2K 需按下方准备 WSL2；远程集群用户在左上角「本机 → 添加服务器」配置 SSH 即可。

### 环境准备：内置组件与按需依赖

**软件已内置（普通用户无需另装）：**

- **Electron 45.7.0 桌面运行时**（内置 Chromium 与 Node.js，普通用户**无需安装 Node.js**）。
- **官方 CP2K 2026.2 Linux x86-64 SSMP 程序**、完整基组与赝势库（`BASIS_MOLOPT`、`GTH_POTENTIALS` 等）以及同版 XML 输入定义。
- **内置 SSH 客户端（`ssh2`）与终端组件**（`xterm.js` / `node-pty`）。
- **内置 Pi Agent Core 运行时与本机 MCP stdio 桥接**。

| 使用场景 | 是否需要额外环境 | 说明 |
| --- | --- | --- |
| **看结构、鼠标建模、成键补氢、扩胞切面吸附、编辑 `.inp`、轨迹与专业分析** | 否 | 仅需 Windows x64，可完全离线使用；无需 WSL、Python、Node.js 或 CP2K。 |
| **本机内置 CP2K 2026.2 计算** | **WSL2 + x86-64 Linux** | 只需安装并完成初始化的 WSL2 发行版（如 Ubuntu）；无需在 Linux 内自行编译或安装 CP2K。 |
| **远程 SSH / Slurm 集群计算** | 远程服务器侧 CP2K | 仅需 SSH 账号与服务器上的 CP2K；**本机 Windows 无需安装 WSL2 或 CP2K**。退出 Studio 后作业仍在后台运行。 |
| **建模「预优化」与「晶体学转换」（可选）** | Python + 对应科学库 | 调用本机 `python.exe` 或 WSL `python3`：`MMFF94`/`UFF` 分子力场预优化需 `rdkit`；金属 `EMT` 预优化与有序 CIF 展开需 `ase` + `numpy`；空间群识别与原胞/常规胞转换需 `spglib` + `numpy`。 |
| **本机多进程 MPI 计算（可选）** | 外部 MPI 版 CP2K | 内置 SSMP 固定 `MPI=1`（按 OMP 线程并行）；多进程需在 WSL 或 Windows 另装支持 MPI 的 CP2K 与启动器（`mpirun.openmpi` / `mpiexec.exe`）。 |
| **内置 AI 助手 / 外部 MCP** | 按模式按需配置 | 离线「本地摘要」零依赖；在线模型只需 API 地址与 Key；本地 Ollama 需自装 Ollama；外部 MCP 需安装 Codex / Claude Code / Antigravity 客户端（无需另装 Node.js）；内置助手中的旧版 Codex CLI 只读档案需本机已装 Codex 并执行 `codex login`。 |

<details>
  <summary><strong>展开查看：WSL2 安装、初始化与可选 Python 组件命令</strong>（仅本机跑内置 CP2K 或力场预优化时需要）</summary>
  <br/>

  **1. 安装并初始化 WSL2 Ubuntu（仅本机运行内置 CP2K 时执行）**

  以管理员身份打开 PowerShell，运行：

  ```powershell
  wsl.exe --install -d Ubuntu
  ```

  按提示重启电脑后，从开始菜单打开一次 `Ubuntu`，设置 Linux 用户名和密码，完成首次初始化。

  **2. 检查 WSL2 状态**

  ```powershell
  wsl.exe --list --verbose
  ```

  确认对应发行版的 `VERSION` 为 `2`（内置引擎要求 WSL2）。若显示为 `1`，可执行：

  ```powershell
  wsl.exe --set-version Ubuntu 2
  ```

  **3. 可选：为建模「预优化」与「晶体学转换」安装 Python 包**

  不需要力场预优化或空间群转换的普通用户可以跳过这一步。若需要，可在准备使用的本机 Python 或 WSL `python3` 环境中按需安装：

  ```bash
  # 分子力场预优化（MMFF94 / UFF）
  pip install rdkit

  # 金属 EMT 预优化、有序 CIF 展开与晶体学原胞/常规胞转换
  pip install ase spglib numpy
  ```

  **4. 开发者编译源码环境（普通用户无需安装）**

  仅在从源码自行构建安装包或运行测试时需要 WSL2 Ubuntu x86-64、Node.js ≥ 22.19.0、npm、Python 3、`curl`/`tar`/`bzip2`/`dpkg` 与 Windows PowerShell 7。具体步骤见 [构建说明](packaging/README.md)。
</details>

<details>
  <summary><strong>展开查看：首次启动与环境确认步骤</strong></summary>
  <br/>

  1. 启动 `CP2K Studio.exe` 后，中央会显示自带的五水分子演示模型。
  2. 点击右上角齿轮进入「设置 → 计算引擎」，默认选中内置 CP2K 2026.2 SSMP。「WSL 发行版」留空时自动使用默认发行版（也可手动指定，如 `Ubuntu`）。
  3. 点击「检测运行环境」。返回 `已找到内核 · x86_64 · N CPUs` 即表示本机计算就绪；如暂时只做建模、改输入或连远程服务器，可跳过检测。
  4. 如需使用力场预优化或空间群转换，进入「建模 → 预优化」或「晶体学」，选择本机 Python 或 WSL 后点击「检测组件」，确认所需包已勾选。
  5. 如需更换主题与玻璃质感，打开「设置 → 外观 → 浏览主题」选择 10 套深色或 5 套浅色预设。
</details>

<details>
  <summary><strong>展开查看：常见安装与环境问题排查</strong></summary>
  <br/>

  | 现象 | 原因与解决方法 |
  | --- | --- |
  | 解压后找不到 `CP2K Studio.exe` | 误下载了 `Source.zip` 或 GitHub 自动生成的 Source code。请回到 [Releases 最新页](https://github.com/1111asas/cp2k-studio/releases/latest)下载 `Setup.exe` 或 `Portable.zip`。 |
  | 提示「Windows 已保护你的电脑」 | 发行包未进行商业代码签名。核对来自本仓库 Release 且 `SHA256SUMS-2.3.1.txt` 一致后，点击「更多信息 → 仍要运行」。 |
  | 便携版双击无法启动或报错 | 未完整解压压缩包，或单独移动了 `.exe`。请将 `Portable.zip` 完整解压到可写目录并保留 `resources` 等同级文件夹。 |
  | 「检测运行环境」提示找不到内置引擎 | 通常是尚未安装 WSL2、发行版仍为 WSL1，或 Ubuntu 还未完成首次启动初始化。按上方命令运行 `wsl.exe --list --verbose` 核对并重启检测。 |
  | 调大「MPI 进程数」后预检失败 | 内置 CP2K 为单进程多线程（SSMP），`MPI 进程数` 固定为 `1`，请通过「每进程 OMP 线程」并行。多进程需切换为外部 MPI 版 CP2K 并配置启动器。 |
  | 预优化提示缺少 `rdkit` / `ase` / `spglib` | 这些是可选 Python 组件。在对应 Python 环境中按需安装，或直接在「建模」页点击「导入」查看教程提供的对照结构。 |
  | 便携版移动目录后 MCP 工具消失 | 配置文件仍指向旧路径。在新位置启动 Studio 后进入「设置 → 智能体 · MCP」重新点击「连接」并刷新客户端。 |

  更多运行、SSH、Slurm 与数据分析问题见 [完整故障排查](docs/faq.md)。
</details>

<p align="center">
  <img src="docs/divider.svg" width="100%" alt="">
</p>

<a id="tutorials"></a>

## 系列实机教程

全系列共十期。第 00–07 期使用 **CP2K Studio 2.2.2**，第 08–09 期使用 **2.3.1**。第 01–09 期均附独立跟练包。第 05–07 期共用一份水分子回放，解压后在「打开 → 识别计算目录」中选择 H2O 文件夹即可跟练。第 08 期可直接导入分步模型。第 09 期可用本地回放练习监控台，无需服务器。视频上线后会在下表补充链接。

| 期数 | 主题 | 主要内容 | 视频 | 跟练资料 |
| --- | --- | --- | --- | --- |
| 00 | 从建模到出图 · 功能总览 | 工作台核心流程与界面能力速览 | 即将发布 | — |
| 01 | 导入结构与新建工程 | 下载安装、首次启动、导入结构、检查晶胞、新建/保存工程与外观设置 | 即将发布 | [CP2K-Studio-01-Practice.zip](https://github.com/1111asas/cp2k-studio/releases/download/v2.2.2/CP2K-Studio-01-Practice.zip) |
| 02 | 鼠标建模与结构编辑 | 鼠标绘制甲醛、双键与补氢、RDKit 预优化、选区编辑、乙醇键长键角测量与草稿 | 即将发布 | [CP2K-Studio-02-Practice.zip](https://github.com/1111asas/cp2k-studio/releases/download/v2.2.2/CP2K-Studio-02-Practice.zip) |
| 03 | 晶体、超胞与表面建模 | 晶胞周期性、硅扩胞、Cu(111) 切面与真空层、CO 顶位/桥位吸附、检查与导出 | 即将发布 | [CP2K-Studio-03-Practice.zip](https://github.com/1111asas/cp2k-studio/releases/download/v2.2.2/CP2K-Studio-03-Practice.zip) |
| 04 | CP2K 计算参数设置 | 甲醛 `GEO_OPT` 参数详解：任务类型、周期边界、泛函/基组/赝势、截断能、SCF、优化与预检 | 即将发布 | [CP2K-Studio-04-Practice.zip](https://github.com/1111asas/cp2k-studio/releases/download/v2.2.2/CP2K-Studio-04-Practice.zip) |
| 05 | 计算运行、任务管理与工作流 | 甲醛启动前检查、水分子 MD 回放、日志与收敛判断、任务恢复、几何优化 → 单点能工作流 | 即将发布 | [CP2K-Studio-05-Practice.zip](https://github.com/1111asas/cp2k-studio/releases/download/v2.2.2/CP2K-Studio-05-Practice.zip) |
| 06 | 轨迹分析与科研绘图 | 曲线与结构联动、逐帧键长和键角、铜晶体 RDF 与配位数、温度图排版与 SVG 导出 | 即将发布 | [CP2K-Studio-06-Practice.zip](https://github.com/1111asas/cp2k-studio/releases/download/v2.2.2/CP2K-Studio-06-Practice.zip) |
| 07 | AI 接口配置与 Codex 接入 | 本地指令、Base URL 与模型 ID、JSON 导入、只读权限、Codex CLI 与 MCP 连接测试 | 即将发布 | [CP2K-Studio-07-Practice.zip](https://github.com/1111asas/cp2k-studio/releases/download/v2.2.2/CP2K-Studio-07-Practice.zip) |
| 08 | AI 自动搭建单原子催化体系 | 通过 Codex 与 MCP 搭建石墨烯 Pt–N₃ 位点，比较两种高度、复核三段 Pt–N 距离并导出模型 | 即将发布 | [CP2K-Studio-08-Practice.zip](https://github.com/1111asas/cp2k-studio/releases/download/v2.3.1/CP2K-Studio-08-Practice.zip) |
| 09 | SSH、集群计算与多机监控 | SSH 连接和结果识别、Slurm 资源与远程预检、多来源四格监控、玻璃配色与独立置顶 | 即将发布 | [CP2K-Studio-09-Practice.zip](https://github.com/1111asas/cp2k-studio/releases/download/v2.3.1/CP2K-Studio-09-Practice.zip) |

<p align="center">
  <img src="docs/divider.svg" width="100%" alt="">
</p>

## 文档索引

| 模块 | 说明 | 文档 |
| --- | --- | --- |
| 安装与使用 | 运行环境、工程文件、计算提交与结果查看 | [通用流程](docs/start.md) |
| 计算设置 | 结构导入、参数面板、关键词检索、轨迹输出 | [输入文件](docs/input.md) |
| 远程计算 | SSH 认证、Slurm 资源、作业检测、断线重连 | [服务器配置](docs/ssh.md) |
| 数据分析 | 轨迹、原子分组、RDF、绘图与数据导出 | [分析工具](docs/analysis.md) |
| MCP 与助手 | 客户端连接、模型接口、工作台指令与工作目录 | [接入说明](AGENT_GUIDE.md) |
| 故障排查 | 引擎、只读输入、远程任务与文件匹配 | [故障排查](docs/faq.md) |
| 构建与更新 | 依赖、测试、Windows 打包与版本记录 | [构建说明](packaging/README.md) · [更新日志](CHANGELOG.md) |

<p align="center">
  <img src="docs/divider.svg" width="100%" alt="">
</p>

<div align="center">

[版本下载](https://github.com/1111asas/cp2k-studio/releases/latest) · [更新日志](CHANGELOG.md) · [官方算例来源](examples/README.md) · [视频说明](https://github.com/1111asas/cp2k-studio/releases/download/v2.0.8/CP2K-Studio-SSH-GitHub-Credits.txt) · [贡献指南](CONTRIBUTING.md) · [问题反馈](https://github.com/1111asas/cp2k-studio/issues)

<sub>CP2K Studio 是独立维护的社区开源项目，采用 <a href="LICENSE">GPL-2.0-or-later</a> 许可。演示截图中的 <a href="https://github.com/cp2k/cp2k/blob/v2026.2/tests/QS/regtest-ot-1/H2O.inp">H₂O 输入</a> 与 <a href="https://github.com/cp2k/cp2k/blob/v2026.2/tests/QMMM/QS/sample_xyz/5H2O_adaptive.xyz">五水分子构型</a> 来自 CP2K 官方测试集，相关依赖许可详见 <a href="THIRD_PARTY.md">第三方声明</a>。</sub>

</div>
