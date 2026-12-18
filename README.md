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
  <a href="https://github.com/1111asas/cp2k-studio/releases/download/v2.2.2/CP2K-Studio-2.2.2-ui-cp2k-Setup.exe">
    <img src="https://img.shields.io/badge/Windows_%E5%AE%89%E8%A3%85%E5%8C%85-v2.2.2-0284C7?style=for-the-badge&logo=windows&logoColor=white" alt="Windows 安装包">
  </a>
  <a href="https://github.com/1111asas/cp2k-studio/releases/download/v2.2.2/CP2K-Studio-2.2.2-ui-cp2k-Portable.zip">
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

## 快速开始与计算环境

<table width="100%">
  <tr>
    <td width="33%" valign="top">
      <h4>1. 安装启动</h4>
      <p>运行 Windows x64 安装包获取开始菜单入口，或解压便携版 ZIP 后直接启动 <code>CP2K Studio.exe</code>。</p>
    </td>
    <td width="33%" valign="top">
      <h4>2. 载入或新建</h4>
      <p>点击「打开 → 识别计算目录」接管已有算例，或通过「新建计算」从结构文件、已有输入或轨迹帧创建草稿。</p>
    </td>
    <td width="33%" valign="top">
      <h4>3. 选择算力运行</h4>
      <p>本机启用内置 WSL2 CP2K 2026.2，或在左上角「本机 → 添加服务器」接入集群后直接「准备运行」。</p>
    </td>
  </tr>
</table>

| 运行环境 | 配置说明 |
| --- | --- |
| **内置 CPU 引擎** | 内置 CP2K 2026.2 SSMP，通过 WSL2 运行，可自由调节 OpenMP 线程数，离线即可编辑输入与分析结果。 |
| **外部本机 CP2K** | 在「设置 → 计算引擎」指定本机 Windows 或 WSL 可执行文件、数据目录与 MPI 启动器。 |
| **远程 Linux / Slurm** | 在「本机 → 添加服务器」配置 SSH 主机、密钥/密码或 OpenSSH 别名；退出 Studio 后作业仍在后台运行。 |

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
