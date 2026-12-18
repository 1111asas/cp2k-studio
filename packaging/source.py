"""Create a standalone source release and checksums next to the Windows builds."""
import hashlib
import json
from pathlib import Path
import shutil
import zipfile

root = Path(__file__).resolve().parents[1]
release = root / "release"
release.mkdir(exist_ok=True)
package = json.loads((root / "package.json").read_text())
stem = "CP2K-Studio-" + package["version"] + package["versionSuffix"]
name = stem + "-Source"
files = set(root.glob("*.cjs"))
files.update(root / file for file in [
    ".gitignore", "package.json", "open-vmd.tcl", "README.md", "LICENSE",
    "THIRD_PARTY.md", "CHANGELOG.md", "AGENT_GUIDE.md",
    "CONTRIBUTING.md", "docs/cover.png", "docs/carbon.png",
    "docs/engine.png", "docs/dynamics.png", "docs/structure.png",
    "docs/scf.png", "docs/keywords.png", "docs/jobs.png", "docs/imports.png",
    "docs/ssh.png", "docs/slurm.png", "docs/mcp.png", "docs/api.png",
    "docs/model-menu.png", "docs/groups.png", "docs/rdf.png", "docs/rdf-result.png",
    "docs/studio-cu111.png", "docs/studio-input.png", "docs/studio-trajectory.png",
    "docs/showcase-workflow-dark.png", "docs/showcase-workflow-light.png",
    "docs/showcase-modeling.png", "docs/showcase-analysis.png",
    "docs/showcase-themes.png", "docs/showcase-diy.png",
    "docs/arch-dark.svg", "docs/arch-light.svg",
    "docs/arch-en-dark.svg", "docs/arch-en-light.svg", "docs/divider.svg",
    "docs/start.md", "docs/input.md", "docs/analysis.md", "docs/ssh.md",
    "docs/en.md", "docs/faq.md",
])
allowed = {
    "app": {"js", "css", "ps1", "html"},
    "assets": {"js", "css", "txt", "svg", "woff2", "ico"},
    "viewer": {"cjs", "js", "xyz"},
    "domain": {"js", "cjs", "json", "gz", "py"},
    "packaging": {"py", "ps1", "cjs", "md", "txt", "nsi", "sh"},
    "tests": {"cjs"},
}
for folder, suffixes in allowed.items():
    for file in (root / folder).glob("*"):
        if file.is_file() and file.suffix[1:] in suffixes and file.name != "browser-data.js":
            files.add(file)
files.add(root / "assets/LUCIDE-LICENSE")
files.update(root / "assets/terminal" / f for f in [
    "xterm.css", "xterm.js", "addon-fit.js", "FIT-LICENSE.txt", "XTERM-LICENSE.txt",
])
files.update(root / "agent-sdk" / f for f in [
    "Apache-2.0.txt", "Pi-MIT.txt", "package.json", "package-lock.json",
    "bundle.cjs", "runtime.mjs", "live-agent.mjs", "coding-tools.mjs", "cli-stub.cjs",
])
files.add(root / "examples/README.md")
for example in ("H2O", "H2O-32"):
    for file in (root / "examples" / example).glob("*"):
        if file.name in {example + ".inp", "POTENTIAL", "BASIS_SET", "GTH_BASIS_SETS"}:
            files.add(file)
out = release / (name + ".zip")
with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED, compresslevel=6) as archive:
    for file in sorted(files):
        if not file.is_file() or file.is_symlink():
            raise ValueError("Expected a regular source file: " + str(file))
        archive.write(file, name + "/" + file.relative_to(root).as_posix())
with zipfile.ZipFile(out) as archive:
    if archive.testzip() is not None:
        raise ValueError("Source archive failed CRC check")
print(out.name, len(files), "source files")

def digest(file):
    sha = hashlib.sha256()
    with file.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            sha.update(chunk)
    return sha.hexdigest()

legacy_sums = release / "SHA256SUMS.txt"
if legacy_sums.is_file():
    legacy_text = legacy_sums.read_text(encoding="utf-8", errors="replace")
    if "2.0.8-ui-cp2k" in legacy_text and not (release / "SHA256SUMS-2.0.8.txt").exists():
        (release / "SHA256SUMS-2.0.8.txt").write_text(legacy_text, encoding="utf-8")

source = root / ".build/upstream/source.tar.bz2"
outputs = [out]
upstream_hash = "f9bd86f580f57a53a0768c0045d1417f9f9a1d66d851ed7f662f496200043373"
if source.is_file():
    if digest(source) != upstream_hash:
        raise ValueError("Upstream source archive differs from the official release")
    upstream_out = release / "cp2k-2026.2.tar.bz2"
    if not (upstream_out.is_file() and digest(upstream_out) == upstream_hash):
        shutil.copyfile(source, upstream_out)
    outputs.append(upstream_out)
for suffix in ["-Setup.exe", "-Portable.zip"]:
    artifact = release / (stem + suffix)
    if artifact.is_file():
        outputs.append(artifact)
sums_file = release / f"SHA256SUMS-{package['version']}.txt"
sums_file.write_text("".join(digest(p) + "  " + p.name + "\n" for p in outputs), encoding="utf-8")
print(sums_file.name, len(outputs), "checksum entries")
