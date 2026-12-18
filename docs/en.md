![CP2K Studio · Graphical Interface for CP2K](cover.png)

[中文首页](../README.md) · [Windows installer](https://github.com/1111asas/cp2k-studio/releases/download/v2.2.2/CP2K-Studio-2.2.2-ui-cp2k-Setup.exe) · [Portable ZIP](https://github.com/1111asas/cp2k-studio/releases/download/v2.2.2/CP2K-Studio-2.2.2-ui-cp2k-Portable.zip) · [Demo video](https://github.com/1111asas/cp2k-studio/releases/download/v2.0.8/CP2K-Studio-SSH-GitHub-1080p.mp4) · [Releases](https://github.com/1111asas/cp2k-studio/releases/latest)

**CP2K Studio is an open-source Windows GUI for CP2K with SSH, Slurm and MCP support.** The parameter editor shows how settings map to the original `.inp` file, so new users can learn CP2K syntax while working with their own structures. Existing inputs, result directories and running jobs open in the same workspace.

The desktop interface is in Chinese. The menu names below match the Windows application.

<p align="center">
  <a href="studio-cu111.png"><img src="studio-cu111.png" width="100%" alt="CO₂ and water on Cu(111) with temperature, potential energy and step time"></a>
  <a href="studio-input.png"><img src="studio-input.png" width="49%" alt="Previewing an NGRIDS change in the CP2K input editor"></a>
  <a href="studio-trajectory.png"><img src="studio-trajectory.png" width="49%" alt="Finding the shortest O7–O10 distance across 12 frames of a five-water example"></a>
</p>
<p align="center"><sub>Cu(111) workspace with demo data · Input changes · O–O distance over 12 frames</sub></p>

## Installation and compute environments

The installer creates a Start menu entry. The portable version runs from `CP2K Studio.exe` in the extracted directory. Both Windows x64 packages are unsigned. Input editing and result analysis work offline.

| Environment | Configuration |
| --- | --- |
| Bundled CPU engine | CP2K 2026.2 SSMP runs on an initialized x86-64 Linux distribution under WSL2. It uses one process and a configurable number of OpenMP threads. |
| External CP2K | 设置 → 计算引擎 (Settings → Engine) accepts a Windows or WSL executable, a data directory and a matching MPI launcher. |
| Remote Linux server | 本机 → 添加服务器 (Local → Add server) accepts a host, port, username and key or password, or an existing Windows OpenSSH alias. Only the server needs CP2K. |

## Input editor

新建计算 (New calculation) accepts structure files, existing inputs and individual trajectory frames. The editor covers cell geometry, boundary conditions, basis sets, pseudopotentials, SCF methods and molecular dynamics. 完整参数树 (Keyword tree) searches the CP2K input definition and previews changes before applying them to the draft.

![Keyword search and a proposed change to EPS_SCF](keywords.png)

## Job submission and monitoring

准备运行 (Prepare run) shows the working directory, parallel resources and file dependencies. 确认启动 (Confirm launch) starts the job. Remote jobs run under Slurm or nohup and continue after Studio disconnects.

任务 → 检测计算 (Jobs → Detect calculations) lists external processes or the current account’s Slurm jobs. A job with a custom name or no output yet remains visible. 关联目录 (Link directory) associates a job ID with the directory where CP2K writes its files. External jobs open in read-only mode.

打开 → 识别计算目录 (Open → Identify calculation directory) groups existing inputs, output logs, energy records and position trajectories. The analysis view links structures to recorded MD steps. It supports atom groups, distances, angles, coordination numbers, radial distribution functions and data export.

## MCP and the assistant

设置 → 智能体 · MCP (Settings → Agents · MCP) contains the local connection controls for Codex, Claude Code and Antigravity. 启用连接 enables the bridge, 测试连接 checks it, and 连接 adds Studio to the selected Windows client’s configuration. The client loads the entry on restart or configuration reload.

The built-in assistant uses Pi Agent Core. With a compatible model endpoint, it can inspect images, work on a structure and check the result in the same conversation. A local project or a folder chosen in the chat bar enables Pi Coding Agent file and shell tools. The legacy Codex CLI profile is for text-only analysis.

External MCP clients connect with 30 default tools and discover the rest via `studio_search_api`, `studio_describe`, and `studio_call`. Assistant and MCP permissions are independent and configurable between read-only, approval-based, and session-scoped full access.

## Modeling, workflows, analysis and themes

- **Interactive modeling**: Place atoms on the 3D canvas, drag new bonds, set bond orders, move or rotate selections, and complete hydrogens using drawn valence (including aromatic rings) with preview and undo. Additional builders cover layer/coordination selection, mixture packing, defect/adsorption candidates, crystallographic cell conversion, and optional pre-optimization.
- **Optimization & workflows**: Configure `GEO_OPT` / `CELL_OPT` with preflight checks, build multi-step batch workflows with result comparison, or submit two-stage Slurm jobs (geometry optimization followed by single-point, force, or MD).
- **Recovery & analysis**: Resume tracked runs from the Recovery Center, analyze full-length logs and `.cell`-matched trajectories, review structural events, and explore DOS/PDOS, charges, CUBE, NEB, and free energy profiles.
- **Themes & workspace layout**: Choose from 10 dark and 5 light presets in the theme gallery or create custom DIY themes with adjustable glass transparency, blur, and glow. Cards support per-card colors, resizable splitters, detachable windows, and smooth minimize/restore.

![Studio's client configuration for Codex, Claude Code and Antigravity](mcp.png)

## Documentation and license

[Installation](start.md) · [Inputs](input.md) · [Remote jobs](ssh.md) · [Analysis](analysis.md) · [MCP and model providers](../AGENT_GUIDE.md) · [Troubleshooting](faq.md)

Studio is an independent community project licensed under [GPL-2.0-or-later](../LICENSE). [Third-party notices](../THIRD_PARTY.md) cover CP2K, data files and other dependencies.

[Build instructions](../packaging/README.md) · [Contributing](../CONTRIBUTING.md) · [Issue tracker](https://github.com/1111asas/cp2k-studio/issues)
