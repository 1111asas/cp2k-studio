# 在 Windows x64 上构建

在 WSL2 Ubuntu x86-64 中解压源码。准备 Node.js 22.19.0 或更高版本、npm、Python 3、curl、GNU tar、bzip2、dpkg 和可用的 Ubuntu 软件索引。Windows 侧使用 PowerShell 7。以下命令从源码根目录运行。

## 准备和测试

在 WSL 中执行下列命令。首次准备从官方发行页下载 Electron 和 CP2K，解压 NSIS，安装打包工具、终端和 AI SDK 依赖，校验 CP2K 程序和源码。中间文件位于 .build，构建不会启动模拟。

```bash
bash packaging/prepare.sh
node agent-sdk/bundle.cjs
npm test
python3 packaging/preview-data.py --output app/browser-data.js
```

最后一行只在准备离线网页预览时需要。运行后在浏览器中打开 app/index.html。网页预览不启动桌面任务、终端或模型服务。若只准备单元测试，执行 `npm ci --prefix agent-sdk` 后运行 `node agent-sdk/bundle.cjs` 和 `npm test` 即可。

如需核对参数定义，在 WSL 源码根目录执行下列命令。仅导出元数据，不读取计算输入。

```bash
mkdir -p .build/xml
(cd .build/xml && OMP_NUM_THREADS=1 ../win/resources/engine/bin/cp2k.ssmp --xml)
gzip -n -c .build/xml/cp2k_input.xml > domain/bundled.xml.gz
```

## 打包和验收

在 Windows PowerShell 中进入同一份源码的 WSL 共享目录，运行以下命令。发行版名称非 Ubuntu 时在第一行追加 `-Distro 实际发行版名`，第二行相应修改。

```powershell
pwsh.exe -NoProfile -ExecutionPolicy Bypass -File .\packaging\build.ps1 -Verify
wsl.exe -d Ubuntu --exec python3 packaging/source.py
```

`-Verify` 在随机生成的隔离目录里检查安装、版本、清单、文件大小、卸载和保留额外用户文件。测试模式不会创建快捷方式或写入正式卸载项。可追加 `-TestOnly` 只生成候选包。升级测试另用 `-BaselineVersion` 指定已有的本产品版本。

`release` 目录输出安装包、便携 ZIP、工作台源码 ZIP、原版 CP2K 源码和 SHA256SUMS-2.1.2.txt。发布二进制包时应将对应源码一并提供。源码包不含构建缓存、账户、用户目录或已安装依赖。安装程序未进行代码签名。

使用开发版执行界面测试时，先在 Windows PowerShell 中设置 `$env:CP2K_STUDIO_QA='local'`，然后运行 `& .\.build\win\electron.exe .`。测试在临时用户目录中启动，检测官方程序版本并预检输入，不启动科学计算。

生成候选版后，用同一开发环境执行 `& .\.build\win\electron.exe .\tests\packaged-ui.cjs` 可从打包后的 app.asar 复测界面、MCP、参数树与内置引擎预检。
