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
  <a href="https://github.com/1111asas/cp2k-studio/releases/download/v2.2.2/CP2K-Studio-2.2.2-ui-cp2k-Setup.exe">
    <img src="https://img.shields.io/badge/Windows_Installer-v2.2.2-0284C7?style=for-the-badge&logo=windows&logoColor=white" alt="Windows Installer">
  </a>
  <a href="https://github.com/1111asas/cp2k-studio/releases/download/v2.2.2/CP2K-Studio-2.2.2-ui-cp2k-Portable.zip">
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

## Quick Start &amp; Compute Environments

<table width="100%">
  <tr>
    <td width="33%" valign="top">
      <h4>1. Install</h4>
      <p>Run the Windows x64 installer for a Start menu shortcut, or extract the portable ZIP and launch <code>CP2K Studio.exe</code>.</p>
    </td>
    <td width="33%" valign="top">
      <h4>2. Open or Create</h4>
      <p>Use <strong>打开 → 识别计算目录</strong> to load existing runs, or <strong>新建计算</strong> from structure files, inputs, or trajectory frames.</p>
    </td>
    <td width="33%" valign="top">
      <h4>3. Compute</h4>
      <p>Run offline-ready edits, compute locally with WSL2 CP2K 2026.2, or add an SSH/Slurm server under <strong>本机 → 添加服务器</strong>.</p>
    </td>
  </tr>
</table>

| Environment | Configuration |
| --- | --- |
| **Bundled CPU engine** | CP2K 2026.2 SSMP runs under an x86-64 WSL2 distribution with configurable OpenMP threads. |
| **External local CP2K** | Configure a Windows or WSL executable, data directory, and MPI launcher in **设置 → 计算引擎**. |
| **Remote Linux / Slurm** | Add host, credentials, or OpenSSH aliases in **本机 → 添加服务器**; jobs persist independently on the cluster. |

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
