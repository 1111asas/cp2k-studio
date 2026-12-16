[中文首页](../README.md)

# CP2K Studio

CP2K Studio is an independent Windows x64 desktop interface for [CP2K](https://github.com/cp2k/cp2k). Its current interface is in Chinese. Use it to prepare inputs, run calculations on a local machine or Linux cluster, monitor convergence, and inspect structures alongside their trajectories.

[Windows installer](https://github.com/1111asas/cp2k-studio/releases/download/v2.0.6/CP2K-Studio-2.0.6-ui-cp2k-Setup.exe) · [Portable ZIP](https://github.com/1111asas/cp2k-studio/releases/download/v2.0.6/CP2K-Studio-2.0.6-ui-cp2k-Portable.zip) · [Demo video](https://github.com/1111asas/cp2k-studio/releases/download/v2.0.6/CP2K-Studio-2.0.6-SSH-1080p.mp4) · [Checksums and source](https://github.com/1111asas/cp2k-studio/releases/latest)

![Five water molecules in the desktop workspace](workspace.png)

## Try the viewer without installing a solver

Run Setup or fully extract the portable ZIP and start `CP2K Studio.exe`. Both Windows packages are unsigned. Download and extract the [H₂O replay](https://github.com/1111asas/cp2k-studio/releases/download/v2.0.6/SSH-H2O-Replay.zip). Choose 打开 → 识别计算目录 (Open → Identify calculation directory) and select the H2O folder. In 分析 (Analysis), inspect six frames from a five-step NVE run. The temperature at the last step is about 263.20 K.

The startup scene is a separate set of 12 QM/MM reference geometries. Select atoms 7 and 10 to inspect the oxygen distance. Use a sufficiently sampled trajectory with a verified cell and periodicity for quantitative RDF analysis.

## Run locally

The bundled CP2K 2026.2 SSMP executable requires WSL2 and an initialized x86-64 Linux distribution. Choose 设置 → 计算引擎 (Settings → Engine) and click 检测运行环境 (Detect environment). Start with one MPI process and one OpenMP thread. Increase OpenMP threads for local parallelism or configure an external MPI build with a compatible launcher.

Choose 新建计算 → 官方示例 · H₂O (New calculation → H₂O). Inspect the five MD steps, 0.1 fs time step and basis files. Click 准备运行 (Prepare), review the working directory and preflight report, then 确认启动 (Start). Use 任务 (Jobs) to inspect the log. An attached job shows a read-only snapshot. 返回编辑草稿 restores the previous draft.

## Use SSH

Open 本机 → 添加服务器 (Local → Add server). Use a Windows OpenSSH alias with the port and username left blank, or enter the host, port, username and a key or password. Verify the host fingerprint on the first direct connection. In 计算与调度 (Compute and scheduler), choose Slurm or nohup, set the remote CP2K executable and data directory if needed, and enter the site's module commands. The Linux host needs Bash, GNU utilities and a working CP2K installation.

Use 浏览远程目录 (Browse remote directory) and 识别此目录 (Identify this directory) for existing results. For new jobs choose 准备远程运行 (Prepare remote run), review resources and a fresh directory, then confirm. Reconnect with the same profile to follow a submitted job. Studio can stop its own verified jobs. External processes are attached read-only.

## Connect Codex, Claude Code or Antigravity

Open 设置 → 智能体 · MCP, select 启用连接 (Enable) and 测试连接 (Test), then click 连接 (Connect) beside the desired Windows client. Reload its MCP configuration and keep Studio open. Send `@trajectory` and then `@frame 2` as separate messages. The most recently focused workspace should respond. `@status` reads the current summary and `@scan` looks for running calculations. Only complete explicit commands control the interface. Launch and stop jobs in Studio.

The film includes a conceptual Codex workflow and illustrative reaction data. It does not report an observed chemical reaction. See the [credits](https://github.com/1111asas/cp2k-studio/releases/download/v2.0.6/CP2K-Studio-2.0.6-Credits.txt).

## Development

The desktop code is licensed under [GPL-2.0-or-later](../LICENSE). See [third-party notices](../THIRD_PARTY.md) for CP2K, data and bundled dependencies. For a local unit test in WSL with Node.js 22, run the following from the source root.

```bash
npm ci --prefix agent-sdk
node agent-sdk/bundle.cjs
npm test
```

[Build instructions](../packaging/README.md) · [Contributing](../CONTRIBUTING.md) · [Report an issue](https://github.com/1111asas/cp2k-studio/issues)
