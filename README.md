<div align="center">

# CP2K Studio

**在 Windows 上准备 CP2K 输入，提交计算，沿着曲线查看每一帧结构。**

[下载 Windows 安装包](https://github.com/1111asas/cp2k-studio/releases/download/v2.0.6/CP2K-Studio-2.0.6-ui-cp2k-Setup.exe) · [便携版](https://github.com/1111asas/cp2k-studio/releases/download/v2.0.6/CP2K-Studio-2.0.6-ui-cp2k-Portable.zip) · [100 秒演示视频](https://github.com/1111asas/cp2k-studio/releases/download/v2.0.6/CP2K-Studio-2.0.6-SSH-1080p.mp4) · [English](docs/en.md)

Windows x64　·　CP2K 2026.2　·　WSL2 / SSH / Slurm　·　GPL-2.0-or-later

</div>

![工程页中的五水分子、时间轴、氧原子距离与右侧助手](docs/workspace.png)

CP2K Studio 是独立开发的中文桌面工作台。可以从一个结构建立计算，也可以打开已有的 CP2K 目录，把输入、日志、能量和轨迹放在一起看。计算既能在本机运行，也能提交到 Linux 服务器。项目与 [CP2K 上游](https://github.com/cp2k/cp2k) 独立维护。

## 第一次使用

**先看一份真实结果。** 下载 [水分子结果包](https://github.com/1111asas/cp2k-studio/releases/download/v2.0.6/SSH-H2O-Replay.zip)，解压后在「打开 → 识别计算目录」选择 `H2O`。打开「分析」，把时间轴拖到第 6 帧，应看到 3 个原子，最后一步温度约 263.20 K。这个练习可离线完成，无需 WSL 或 API Key。

**再自己算一次。** 在「设置 → 计算引擎」检测环境，选择「新建计算 → 官方示例 · H₂O」。内置程序用 1 个 MPI 进程，调整 OMP 线程数即可使用多核。点击「准备运行」，核对新目录和预检结果后确认。这个算例运行 5 步 NVE 动力学。[跟着教程完成第一次计算 →](docs/start.md)

| 你打算做什么 | 需要准备什么 | 入口 |
| --- | --- | --- |
| 编辑输入、打开结构、分析旧结果 | Windows x64 安装版或解压完整的便携版 | [工程与计算设置](docs/input.md) |
| 本机跑 CP2K | 内置 SSMP 需要 WSL2 和 x86-64 Linux 发行版。多进程可指定外部 MPI 版 | [安装与本机并行](docs/start.md) |
| 接入已运行的计算 | 对应位置的进程、日志和输出文件 | [任务监控与轨迹](docs/analysis.md) |
| 把计算交给服务器 | SSH 登录方式、远程 CP2K，Slurm 或普通后台环境 | [连接、提交、重连](docs/ssh.md) |
| 选原子、画 RDF、输出论文图 | 轨迹、真实晶胞和周期信息 | [分组、分析与导出](docs/analysis.md) |
| 在外部客户端操作工作台 | 正在运行的桌面版和支持本机 MCP 的客户端 | [Codex、Claude Code、Antigravity](AGENT_GUIDE.md) |

## 从曲线回到结构

![分析页中的模型、轨迹帧、距离曲线和数据摘要](docs/analysis.png)

在「分析」里选择温度、能量或 SCF 残差。对有步号对应关系的轨迹，发送 `@最高 温度` 可定位到对应构型。选中两个原子后可跟踪距离，选中两组原子后可比较不同时间段的 RDF。曲线可导出为 Excel，结构可以单独渲染成图片。

截图显示内置的 12 个 QM/MM 参考构型，曲线是两个氧原子的距离。温度练习请用上面的水分子结果包。[三个示例的数据来源与区别](examples/README.md)

## 在服务器上继续

左上角「本机 → 添加服务器」支持 OpenSSH 别名、私钥和密码。选中远程目录后，输入编辑、曲线和结构查看沿用同一套界面。通过 Studio 提交的 Slurm 作业或独立后台任务可在关窗后继续，重连原配置即可查看。已有外部计算按只读方式接入。

右侧助手支持本地摘要和可选模型服务。外部 MCP 在同一台 Windows 电脑上连接 Studio。操作需要单独发送完整的 `@` 指令，计算的提交与停止在工作台里确认。视频中的 Codex 自动建模与反应计算是概念演示，[视频说明](https://github.com/1111asas/cp2k-studio/releases/download/v2.0.6/CP2K-Studio-2.0.6-Credits.txt)列出了实机和演示片段。

## 下载、构建与反馈

- [全部发行文件与校验值](https://github.com/1111asas/cp2k-studio/releases/latest) · [更新日志](CHANGELOG.md) · [常见问题](docs/faq.md)
- [开发、测试与打包](packaging/README.md) · [贡献指南](CONTRIBUTING.md) · [报告问题](https://github.com/1111asas/cp2k-studio/issues)
- [工作台许可证](LICENSE) · [第三方许可及来源](THIRD_PARTY.md) · [CP2K 对应上游源码](https://github.com/1111asas/cp2k-studio/releases/download/v2.0.6/cp2k-2026.2.tar.bz2)

Windows 安装包和便携版均未签名。工作台代码按 GPL-2.0-or-later 发布，随附程序、数据和第三方组件各自保留原许可。
