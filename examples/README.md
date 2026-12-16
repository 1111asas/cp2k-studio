# CP2K 官方示例

示例取自 [CP2K 2026.2 源码发行版](https://github.com/cp2k/cp2k/releases/tag/v2026.2)，由 CP2K 开发者和贡献者提供。原始输入、结构和数据文件按上游 [GNU GPL 第 2 版许可文本](https://github.com/cp2k/cp2k/blob/v2026.2/LICENSE) 随附。源码根目录的 `LICENSE` 和安装目录的 `STUDIO-LICENSE.txt` 保留该全文。所有原始文件均未改动。

## 查看五个水分子的参考构型

在工作台打开内置示例即可浏览 [5H2O_adaptive.xyz](https://github.com/cp2k/cp2k/blob/v2026.2/tests/QMMM/QS/sample_xyz/5H2O_adaptive.xyz) 的 12 个构型。源码中的文件名为 `viewer/sample.xyz`，安装后也可从 `resources/example/sample.xyz` 打开。每个构型含 15 个原子，采用[配套测试输入](https://github.com/cp2k/cp2k/blob/v2026.2/tests/QMMM/QS/regtest-1/H2O-qmmm-gauss-force-mixing-1.inp) 中 `SUBSYS/CELL` 的 20 Å 立方晶胞和三维周期边界。

这组构型用于测试自适应 QM/MM 区域的划分。曲线横轴按文件顺序编号 1 至 12，纵轴为第 7、10 号原子之间的最小镜像距离，单位为 Å。可在模型中选中这两个氧原子核对读数。原始 XYZ 未记录时间、能量和温度。各帧为特意构造的测试样本，不宜用来估计平衡液态水的统计性质。

从源码根目录执行 `node tests/sample-metadata.cjs` 可根据原始 XYZ 重新生成 `domain/sample.json` 中的坐标统计与距离表。

## 用两个独立的 Quickstep 算例试跑

选择下列一个目录，将整个目录复制到可写位置，在工作台中打开副本里的 `.inp`。配置好 CP2K 可执行文件后即可运行。每个目录均包含输入所引用的基组和赝势。

| 目录 | 官方输入 | 体系和设置 |
| --- | --- | --- |
| `H2O/` | [H2O.inp](https://github.com/cp2k/cp2k/blob/v2026.2/tests/QS/regtest-ot-1/H2O.inp) | 单个水分子，NVE，5 步，每步 0.1 fs。编辑器的新建模板也取自此例。 |
| `H2O-32/` | [H2O-32.inp](https://github.com/cp2k/cp2k/blob/v2026.2/benchmarks/QS/H2O-32.inp) | 32 个水分子，NVE，10 步，每步 0.5 fs。上游性能测试启用了 `IGNORE_CONVERGENCE_FAILURE`，用于科研前需检查 SCF 收敛设置。 |

数据文件均来自 CP2K 2026.2 的 [data 目录](https://github.com/cp2k/cp2k/tree/v2026.2/data)，包括 `BASIS_SET`、`GTH_BASIS_SETS` 和 `POTENTIAL`。上面两个算例均独立于工作台的五水分子预览。

若需更长的液态水轨迹，可另行访问 [CP2K 苏黎世大学教程](https://www.cp2k.org/exercises/2017_uzh_cp2k-tutorial/gapw/index.html)，下载页面中的 `tutorial_gapw.tar.gz` 并导入 `gapw_water_xas/WATER_AIMD-pos-1.xyz`。该外部附件未随程序分发，分析时请先检查开头的步号顺序。
