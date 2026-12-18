# 组件与来源

CP2K Studio 工作台代码采用 GNU GPL 第 2 版或更高版本。源码根目录的 LICENSE 和 Windows 包中的 STUDIO-LICENSE.txt 提供许可全文。CP2K Studio 是独立图形前端，CP2K 开发者保留其软件的版权。

## CP2K

发行包包含 CP2K Developers Group 和贡献者发布的 [CP2K v2026.2](https://github.com/cp2k/cp2k/releases/tag/v2026.2)。运行时经命令行调用，程序未经修改。基组、赝势、其他 data 文件与[官方示例](examples/README.md)取自同版源码。程序的许可文本在 resources/engine/CP2K-LICENSE.txt，数据文件中的单独署名和使用说明予以保留。

| 官方文件 | SHA-256 |
| --- | --- |
| [Linux x86-64 SSMP](https://github.com/cp2k/cp2k/releases/download/v2026.2/cp2k-2026.2-Linux-gnu-x86_64.ssmp) | 1497870e84fc4092890d1345a7ea8f61922cc162ced32cab86e359a7b9142b6f |
| [对应的完整源码包](https://github.com/cp2k/cp2k/releases/download/v2026.2/cp2k-2026.2.tar.bz2) | f9bd86f580f57a53a0768c0045d1417f9f9a1d66d851ed7f662f496200043373 |

输入元数据由上述程序运行 `--xml` 生成，版本号 2026.2，修订号 67b5da876d。构建说明见[上游源码中的 INSTALL.md](https://github.com/cp2k/cp2k/blob/v2026.2/INSTALL.md)。本发行目录单独提供 cp2k-2026.2.tar.bz2。

## 桌面和前端组件

- [Electron 45.7.0](https://github.com/electron/electron/releases/tag/v45.7.0) 以及 Chromium、Node.js 等随附组件。Windows 包保留 LICENSE、LICENSES.chromium.html。
- [Lucide](https://lucide.dev/)、[Roboto](https://github.com/googlefonts/roboto)、[mp4-muxer](https://github.com/Vanilagy/mp4-muxer)。许可文本保存在源码 assets 和安装目录的对应文件中。
- [xterm.js](https://github.com/xtermjs/xterm.js) 与 Fit 插件。许可文本保存在 assets/terminal 和 Windows 包的 resources/terminal。[node-pty](https://github.com/microsoft/node-pty) 1.1.0 许可文本位于 resources/terminal/node-pty/LICENSE。
- [Pi Agent Core (@earendil-works/pi-agent-core) & Pi Coding Agent (@earendil-works/pi-coding-agent)](https://github.com/earendil-works/pi) 1.10.0 (MIT) 与 [Vercel AI SDK](https://github.com/vercel/ai) 与依赖。源码提供 agent-sdk/package-lock.json、Apache-2.0.txt、coding-tools.mjs 和构建脚本，Windows 包包含 AI-SDK-LICENSES.txt 与 PI-AGENT-LICENSE.txt（源码位于 agent-sdk/Pi-MIT.txt）。
- VMD、OVITO、外部模型服务和命令行工具由用户自行选择和配置，发行包未附带这些程序或任何账户凭据。

- [ssh2](https://github.com/mscdex/ssh2) 1.17.0 (MIT) provides SSH key and password sessions. Its bundled client and JS dependencies are recorded in AI-SDK-LICENSES.txt. System OpenSSH is used for configured aliases.
