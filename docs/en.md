<div align="center">

<a href="cover.png">
  <img src="cover.png" width="100%" alt="CP2K Studio · Graphical Interface for CP2K">
</a>

<br/>

<h3>Open-Source Windows GUI for CP2K</h3>
<p>3D Modeling · Live Input Diff · Local &amp; Slurm Hosting · Trajectory Analysis · Built-in AI &amp; MCP</p>

<p>
  <a href="https://github.com/1111asas/cp2k-studio/releases/latest">
    <img src="https://img.shields.io/github/v/release/1111asas/cp2k-studio?style=flat-square&label=Release&color=0EA5E9" alt="Release">
  </a>
  <img src="https://img.shields.io/badge/Platform-Windows%20x64-1D4ED8?style=flat-square" alt="Windows x64">
  <img src="https://img.shields.io/badge/CP2K-2026.2-6366F1?style=flat-square" alt="CP2K 2026.2">
  <img src="https://img.shields.io/badge/MCP-Ready-14B8A6?style=flat-square" alt="MCP Ready">
  <a href="../LICENSE">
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
    <img src="https://img.shields.io/badge/Windows_Installer-v2.3.1-0284C7?style=for-the-badge&logo=windows&logoColor=white" alt="Windows Installer">
  </a>
  <a href="https://github.com/1111asas/cp2k-studio/releases/download/v2.3.1/CP2K-Studio-2.3.1-ui-cp2k-Portable.zip">
    <img src="https://img.shields.io/badge/Portable-ZIP-1E293B?style=for-the-badge&logo=files&logoColor=white" alt="Portable ZIP">
  </a>
  <a href="https://github.com/1111asas/cp2k-studio/releases/download/v2.0.8/CP2K-Studio-SSH-GitHub-1080p.mp4">
    <img src="https://img.shields.io/badge/Demo_Video-1080p-6366F1?style=for-the-badge&logo=youtube&logoColor=white" alt="Demo Video">
  </a>
  <a href="start.md">
    <img src="https://img.shields.io/badge/Documentation-Guide-0D9488?style=for-the-badge&logo=bookstack&logoColor=white" alt="Documentation">
  </a>
  <a href="../README.md">
    <img src="https://img.shields.io/badge/%E4%B8%AD%E6%96%87%E9%A6%96%E9%A1%B5-README-334155?style=for-the-badge" alt="中文首页">
  </a>
</p>

</div>

**CP2K Studio brings 3D modeling, CP2K input authoring, local and SSH/Slurm job management, multi-step workflows, trajectory analysis, and AI assistance together in a unified glassmorphic desktop workspace.** Parameter panels stay synchronized with the `.inp` source file, while existing calculation directories and running cluster jobs open directly for real-time inspection and MCP control.

The desktop UI is in Chinese; menu labels in the documentation below mirror the Windows application.

<p align="center">
  <a href="studio-cu111.png">
    <img src="studio-cu111.png" width="100%" alt="CO₂ and water on Cu(111) with live temperature, potential energy and step time glass cards">
  </a>
  <sub>Cu(111) catalytic interface (demo data) — synchronized 3D canvas and real-time thermodynamic telemetry</sub>
</p>

<p align="center">
  <img src="divider.svg" width="100%" alt="">
</p>

## Architecture

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="arch-en-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="arch-en-light.svg">
    <img src="arch-en-dark.svg" width="100%" alt="CP2K Studio unified architecture across 3D Modeling, Inputs & Compute, Workflows, Analysis Hub, Built-in AI Assistant and External MCP Ecosystem">
  </picture>
</p>

<p align="center">
  <img src="divider.svg" width="100%" alt="">
</p>

## Core Capabilities

### Monitor local and remote jobs together

[Download v2.3.1](https://github.com/1111asas/cp2k-studio/releases/tag/v2.3.1) · [Changelog](../CHANGELOG.md)

1. Open **Monitor** (监控台) and choose **Add view** (添加视图). The first tab lists jobs already detected in this session, grouped by machine. Select several jobs to add them together.
2. Use **Detect calculations** (检测计算) to scan this computer or a saved SSH server without changing the main workspace’s active machine. You can also choose a saved job or open a file or directory.
3. Pick a log, metric, status, 3D structure or summary. Drag the title to reorder a card or its bottom-right corner to resize it. Pop a view out and pin it while you work on another page.

The layout is saved locally. After a restart, reconnect remote hosts and scan again to refresh the list of detected jobs. Closing a view leaves the calculation running.

<table width="100%">
  <tr>
    <td width="50%" valign="top">
      <h4>🧪 Interactive Modeling &amp; H-Completion</h4>
      <p>Place atoms directly on the 3D canvas, drag bonds, assign bond orders, move or rotate selections, and edit properties via context menu. Automatic hydrogen completion respects drawn valence and aromatic rings with preview and undo, alongside layer selection, mixture packing, defect/adsorption builders, cell conversions, and pre-optimization.</p>
    </td>
    <td width="50%" valign="top">
      <h4>⚙️ Keyword Tree &amp; Optimization</h4>
      <p>Configure cells, boundary conditions, functionals, basis sets, pseudopotentials, and SCF solvers with live <code>.inp</code> diff previews. Built-in <code>GEO_OPT</code> and <code>CELL_OPT</code> panels include preflight validation, custom CP2K XML input definitions, and single-frame draft reconstruction.</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h4>🔄 Workflows &amp; Hosted Slurm Jobs</h4>
      <p>Bidirectional flow graph and step list with parameter sweeps, concurrency budgets, and cross-step comparisons. Manage multiple SSH servers, launch hosted two-stage Slurm pipelines (e.g. <code>GEO_OPT</code> followed by single-point, forces, or MD), and resume tracked runs from the Recovery Center.</p>
    </td>
    <td width="50%" valign="top">
      <h4>📊 Trajectory &amp; Electronic Analysis</h4>
      <p>Frame-synced plots for distances, angles, coordination numbers, and 3D radial distribution functions (RDF) across elements or atom groups, with event filtering, full-run block statistics, variable-cell <code>.cell</code> matching, DOS/PDOS, charges, CUBE isosurfaces/diffs, NEB, and free energy profiles.</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h4>🤖 Built-in AI Assistant &amp; MCP</h4>
      <p>Powered by Pi Agent Core and Pi Coding Agent tools with selectable project folders, reasoning effort control, image vision, screenshot attachments, and local script integration. External Codex, Claude Code, and Antigravity clients connect via 30 core MCP tools plus dynamic API discovery under 3-tier permissions.</p>
    </td>
    <td width="50%" valign="top">
      <h4>🎨 Glassmorphic Themes &amp; Layout</h4>
      <p>Choose from 10 dark and 5 light presets in the theme gallery or tune colors, glass opacity, blur, and glow in the DIY customizer. Supports per-card color overrides, resizable splitters, collapsible panes, detachable windows, and full project relocation bundles.</p>
    </td>
  </tr>
</table>

<p align="center">
  <img src="divider.svg" width="100%" alt="">
</p>

## Interface Gallery

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="showcase-workflow-dark.png">
    <source media="(prefers-color-scheme: light)" srcset="showcase-workflow-light.png">
    <img src="showcase-workflow-dark.png" width="100%" alt="CP2K Studio v2.2.2 glassmorphic workflow workspace adapting to GitHub dark and light themes">
  </picture>
  <sub>Multi-step workflow orchestrator with frosted-glass telemetry cards (adapts automatically to GitHub dark/light theme)</sub>
</p>

<table width="100%">
  <tr>
    <td width="50%" align="center" valign="top">
      <a href="showcase-modeling.png">
        <img src="showcase-modeling.png" width="100%" alt="Interactive 3D molecular modeling canvas">
      </a>
      <br/>
      <sub><strong>3D Modeling</strong> · Atom placement, bond orders, H-completion &amp; slabs</sub>
    </td>
    <td width="50%" align="center" valign="top">
      <a href="studio-input.png">
        <img src="studio-input.png" width="100%" alt="Keyword tree search and live CP2K .inp preview">
      </a>
      <br/>
      <sub><strong>Live Input Diff</strong> · Search keywords and preview <code>.inp</code> changes</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center" valign="top">
      <a href="showcase-analysis.png">
        <img src="showcase-analysis.png" width="100%" alt="Unified trajectory analysis and RDF plot">
      </a>
      <br/>
      <sub><strong>Analysis Hub</strong> · RDF, coordination &amp; interactive statistics</sub>
    </td>
    <td width="50%" align="center" valign="top">
      <a href="studio-trajectory.png">
        <img src="studio-trajectory.png" width="100%" alt="Frame-synced O-O distance inspection in a five-water cluster">
      </a>
      <br/>
      <sub><strong>Frame Sync</strong> · Jump directly to key geometries along a trajectory</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center" valign="top">
      <a href="showcase-themes.png">
        <img src="showcase-themes.png" width="100%" alt="Theme gallery with 10 dark and 5 light presets">
      </a>
      <br/>
      <sub><strong>Theme Gallery</strong> · 15 dark/light presets &amp; per-card accents</sub>
    </td>
    <td width="50%" align="center" valign="top">
      <a href="showcase-diy.png">
        <img src="showcase-diy.png" width="100%" alt="Visual DIY customizer for colors and glassmorphism">
      </a>
      <br/>
      <sub><strong>DIY Customizer</strong> · Tune palette, glass opacity, blur &amp; glow</sub>
    </td>
  </tr>
</table>

<details>
  <summary>View more screenshots (Light glass workflow · MCP client setup)</summary>
  <br/>
  <table width="100%">
    <tr>
      <td width="50%" align="center" valign="top">
        <a href="showcase-workflow-light.png">
          <img src="showcase-workflow-light.png" width="100%" alt="CP2K Studio light glassmorphic workflow workspace">
        </a>
        <br/>
        <sub><strong>Light Glass Theme</strong> · Frosted surfaces &amp; step configuration</sub>
      </td>
      <td width="50%" align="center" valign="top">
        <a href="mcp.png">
          <img src="mcp.png" width="100%" alt="MCP configuration for Codex, Claude Code and Antigravity">
        </a>
        <br/>
        <sub><strong>MCP Bridge</strong> · One-click setup for Codex, Claude Code &amp; Antigravity</sub>
      </td>
    </tr>
  </table>
</details>

<p align="center">
  <img src="divider.svg" width="100%" alt="">
</p>

<a id="install"></a>

## Installation &amp; Environment Guide

### Quick Install

| Item | Requirement |
| --- | --- |
| **OS &amp; Architecture** | Windows 10 / 11 64-bit (x64 / x86-64) |
| **Disk Space** | ~1 GB for the app (~854 MB extracted); reserve 2–4 GB+ plus run directories if using WSL2 local compute |
| **Memory** | 4 GB is sufficient for editing inputs, modeling, and analysis; 8 GB+ recommended for local WSL2 calculations (16 GB+ for typical DFT/MD) |
| **Downloads** | [Latest Release](https://github.com/1111asas/cp2k-studio/releases/latest) (choose `Setup.exe` or `Portable.zip`, not `Source.zip` or GitHub's auto-generated Source code) |

| Package | Size | Install &amp; Launch |
| --- | --- | --- |
| **Installer (`Setup.exe`)** | ~333 MB | Installs to `%LOCALAPPDATA%\Programs\CP2K Studio` for the current user (no admin required), creates Start menu and desktop shortcuts, and preserves user projects and settings on uninstall. |
| **Portable (`Portable.zip`)** | ~361 MB (~854 MB extracted) | Extract the full archive to a writable folder and run `CP2K Studio.exe` while keeping the sibling `resources` folder intact. Re-click **连接** in **设置 → 智能体 · MCP** after moving the folder. |

> The Windows packages are unsigned. If Windows SmartScreen prompts, click **More info → Run anyway**. Verify checksums against `SHA256SUMS-2.3.1.txt` on the release page.

1. **Download &amp; launch**: Grab `Setup.exe` or `Portable.zip` from the [Latest Release](https://github.com/1111asas/cp2k-studio/releases/latest) and run `CP2K Studio.exe`.
2. **Open or create a project**: Use **打开 → 识别计算目录** to load existing runs, or **新建计算** from structures, inputs, or trajectory frames.
3. **Choose compute**: Modeling, input editing, and analysis work offline. Set up WSL2 only when running the bundled CP2K locally, or add an SSH/Slurm server under **本机 → 添加服务器**.

### Bundled Components vs Optional Dependencies

**Already bundled (no separate install needed):**

- **Electron 45.7.0 runtime** (Chromium + Node.js — regular users **do not** need to install Node.js).
- **Official CP2K 2026.2 Linux x86-64 SSMP binary**, basis/potential libraries (`BASIS_MOLOPT`, `GTH_POTENTIALS`, etc.), and matching XML input definitions.
- **Built-in SSH client (`ssh2`) and terminal** (`xterm.js` / `node-pty`).
- **Pi Agent Core runtime and local MCP stdio bridge**.

| Workflow | Extra Environment Needed | Notes |
| --- | --- | --- |
| **3D viewing, mouse modeling, H-fill, slab/adsorption builders, `.inp` editing &amp; analysis** | None | Runs fully offline on Windows x64 without WSL, Python, Node.js, or CP2K. |
| **Bundled local CP2K 2026.2 compute** | **WSL2 + x86-64 Linux** | Needs an initialized WSL2 distro (e.g. Ubuntu). No separate CP2K install inside Linux is required. |
| **Remote SSH / Slurm compute** | Server-side CP2K | Needs only SSH access and CP2K on the server. **No WSL2 or CP2K needed on Windows.** |
| **Modeling pre-optimization &amp; crystallography (optional)** | Python + packages | Uses Windows `python.exe` or WSL `python3`: `rdkit` for `MMFF94`/`UFF`; `ase` + `numpy` for `EMT` and ordered CIF expansion; `spglib` + `numpy` for space groups and cell conversion. |
| **Local MPI multi-process compute (optional)** | External MPI CP2K | Bundled SSMP is fixed to `MPI=1` (parallelized via OMP threads). Multi-process runs require an external MPI-enabled CP2K and launcher (`mpirun.openmpi` / `mpiexec.exe`). |
| **Built-in AI assistant / external MCP** | Per-mode config | Offline local summary needs nothing. Cloud APIs need endpoint + key. Ollama requires a local Ollama install. External MCP needs Codex / Claude Code / Antigravity (no extra Node.js). The legacy read-only Codex CLI profile requires Codex CLI with `codex login`. |

<details>
  <summary><strong>Expand: WSL2 Setup, Verification &amp; Optional Python Packages</strong></summary>
  <br/>

  **1. Install and initialize WSL2 Ubuntu (only for local bundled CP2K)**

  Run in an elevated PowerShell:

  ```powershell
  wsl.exe --install -d Ubuntu
  ```

  Restart if prompted, then launch `Ubuntu` once from the Start menu to create your Linux username and password.

  **2. Verify WSL2 version**

  ```powershell
  wsl.exe --list --verbose
  ```

  Confirm `VERSION` is `2`. If a distro is on version `1`, convert it with `wsl.exe --set-version Ubuntu 2`.

  **3. Optional Python packages for pre-optimization &amp; crystallography**

  ```bash
  # Molecular force-field pre-optimization (MMFF94 / UFF)
  pip install rdkit

  # Metal EMT pre-optimization, ordered CIF expansion & cell conversion
  pip install ase spglib numpy
  ```

  **4. Building from source (developers only)**

  Regular users do not need a development toolchain. Building installers or running tests requires WSL2 Ubuntu x86-64, Node.js ≥ 22.19.0, npm, Python 3, `curl`/`tar`/`bzip2`/`dpkg`, and PowerShell 7. See the [Build guide](../packaging/README.md).
</details>

<details>
  <summary><strong>Expand: First-Run Verification Steps</strong></summary>
  <br/>

  1. Launch `CP2K Studio.exe`; the workspace opens with the built-in five-water demo model.
  2. Open **设置 → 计算引擎** (gear icon) and confirm the bundled CP2K 2026.2 SSMP engine is selected. Leave **WSL 发行版** blank to use the default distro, or specify one such as `Ubuntu`.
  3. Click **检测运行环境**. Seeing `已找到内核 · x86_64 · N CPUs` confirms local compute is ready. Skip this step if you only edit inputs, model structures, or run remotely.
  4. For optional pre-optimization or space-group tools, open **建模 → 预优化** or **晶体学**, select local Python or WSL, and click **检测组件**.
  5. Switch themes or glassmorphism under **设置 → 外观 → 浏览主题** (10 dark and 5 light presets).
</details>

<details>
  <summary><strong>Expand: Common Installation &amp; Environment Issues</strong></summary>
  <br/>

  | Symptom | Cause &amp; Fix |
  | --- | --- |
  | No `CP2K Studio.exe` after extracting | You downloaded `Source.zip` or GitHub's auto-generated Source code. Download `Setup.exe` or `Portable.zip` from the [Latest Release](https://github.com/1111asas/cp2k-studio/releases/latest). |
  | SmartScreen warning | Packages are unsigned. Verify the file came from this repo and matches `SHA256SUMS-2.3.1.txt`, then select **More info → Run anyway**. |
  | Portable build fails to launch | Extract the entire ZIP to a writable folder and keep `resources` alongside `CP2K Studio.exe`. |
  | Bundled engine not detected | WSL2 is missing, on version 1, or Ubuntu has never been launched to finish initialization. Check with `wsl.exe --list --verbose` and re-run detection. |
  | Preflight fails when increasing MPI ranks | Bundled SSMP is fixed to `MPI=1`; scale **每进程 OMP 线程** instead. Use an external MPI CP2K build for multi-process runs. |
  | Pre-optimization reports missing `rdkit` / `ase` / `spglib` | Install the optional package in the selected Python/WSL environment, or inspect the pre-built reference structures in the tutorial practice pack. |
  | MCP tools disappear after moving portable folder | Re-click **连接** in **设置 → 智能体 · MCP** and reload your client. |

  See [FAQ](faq.md) for SSH, Slurm, and analysis troubleshooting.
</details>

<p align="center">
  <img src="divider.svg" width="100%" alt="">
</p>

<a id="tutorials"></a>

## Video Tutorials (Chinese)

A 10-episode hands-on series recorded on **CP2K Studio 2.2.2**. Episodes 01–04 and their practice archives are ready; unreleased episodes are marked as coming soon.

| Ep | Topic | Summary | Video | Practice Pack |
| --- | --- | --- | --- | --- |
| 00 | Overview: Modeling to Figures | End-to-end tour of the workspace | Coming soon | — |
| 01 | Importing Structures &amp; First Project | Install, first run, structure import, cell check, project save &amp; themes | Coming soon | [CP2K-Studio-01-Practice.zip](https://github.com/1111asas/cp2k-studio/releases/download/v2.2.2/CP2K-Studio-01-Practice.zip) |
| 02 | Mouse Modeling &amp; Structure Editing | Draw formaldehyde, double bond, H-fill, RDKit pre-opt, ethanol angle &amp; draft | Coming soon | [CP2K-Studio-02-Practice.zip](https://github.com/1111asas/cp2k-studio/releases/download/v2.2.2/CP2K-Studio-02-Practice.zip) |
| 03 | Crystals, Supercells &amp; Surfaces | Si supercell, Cu(111) slab &amp; vacuum, CO top/bridge adsorption &amp; export | Coming soon | [CP2K-Studio-03-Practice.zip](https://github.com/1111asas/cp2k-studio/releases/download/v2.2.2/CP2K-Studio-03-Practice.zip) |
| 04 | CP2K Calculation Parameters | Formaldehyde `GEO_OPT`: run type, periodicity, XC/basis/potential, cutoff, SCF, opt &amp; preflight | Coming soon | [CP2K-Studio-04-Practice.zip](https://github.com/1111asas/cp2k-studio/releases/download/v2.2.2/CP2K-Studio-04-Practice.zip) |
| 05 | Running Jobs &amp; Workflows | Launch, monitoring, convergence checks, recovery &amp; multi-step workflows | Coming soon | Coming soon |
| 06 | Trajectory Analysis &amp; Plotting | Frame-synced curves, groups, RDF &amp; coordination, plot styles &amp; exports | Coming soon | Coming soon |
| 07 | AI Providers &amp; Codex MCP Setup | Built-in assistant config, workspaces, permissions &amp; MCP clients | Coming soon | Coming soon |
| 08 | AI-Assisted Single-Atom Catalyst Build | Building and verifying a single-atom catalyst model with the assistant | Coming soon | Coming soon |
| 09 | SSH Servers &amp; Cluster Compute | Linux servers, Slurm hosting, job detection &amp; reconnection | Coming soon | Coming soon |

<p align="center">
  <img src="divider.svg" width="100%" alt="">
</p>

## Documentation

| Topic | Coverage | Link |
| --- | --- | --- |
| Getting Started | Environment, projects, job submission &amp; inspection | [Installation](start.md) |
| Input Editor | Structure import, parameter panels, keyword search &amp; trajectories | [Inputs](input.md) |
| Remote Compute | SSH auth, Slurm resources, job detection &amp; reconnection | [Remote jobs](ssh.md) |
| Data Analysis | Trajectories, atom groups, RDF, plotting &amp; exports | [Analysis](analysis.md) |
| MCP &amp; Assistant | Client integration, tool catalog, permissions &amp; workspaces | [AGENT_GUIDE](../AGENT_GUIDE.md) |
| Troubleshooting | Engine setup, read-only inputs, remote jobs &amp; file matching | [FAQ](faq.md) |
| Development | Dependencies, test suite, Windows packaging &amp; release notes | [Build guide](../packaging/README.md) · [Changelog](../CHANGELOG.md) |

<p align="center">
  <img src="divider.svg" width="100%" alt="">
</p>

<div align="center">

[Releases](https://github.com/1111asas/cp2k-studio/releases/latest) · [Changelog](../CHANGELOG.md) · [Example sources](../examples/README.md) · [Video credits](https://github.com/1111asas/cp2k-studio/releases/download/v2.0.8/CP2K-Studio-SSH-GitHub-Credits.txt) · [Contributing](../CONTRIBUTING.md) · [Issues](https://github.com/1111asas/cp2k-studio/issues)

<sub>CP2K Studio is an independent open-source project licensed under <a href="../LICENSE">GPL-2.0-or-later</a>. Demo screenshots use the <a href="https://github.com/cp2k/cp2k/blob/v2026.2/tests/QS/regtest-ot-1/H2O.inp">H₂O input</a> and <a href="https://github.com/cp2k/cp2k/blob/v2026.2/tests/QMMM/QS/sample_xyz/5H2O_adaptive.xyz">five-water structure</a> from the official CP2K test suite. See <a href="../THIRD_PARTY.md">third-party notices</a> for full attributions.</sub>

</div>
