"""Regenerate offline resources. Default output stays in studio/.build for review."""
import argparse
import base64
import gzip
import json
from pathlib import Path

root = Path(__file__).resolve().parents[1]
cli = argparse.ArgumentParser(description=__doc__)
cli.add_argument("--output", type=Path, default=root / ".build/browser-data.js")
cli.add_argument("--data", type=Path, help="Directory containing CP2K basis and potential files")
args = cli.parse_args()
data = args.data or root / ".build/win/resources/engine/data"
sources = {"xyz": root / "viewer/sample.xyz", "sample": root / "domain/sample.json",
           "xml": root / "domain/bundled.xml.gz", "BASIS_MOLOPT": data / "BASIS_MOLOPT",
           "GTH_POTENTIALS": data / "GTH_POTENTIALS",
           "BASIS_SET": data / "BASIS_SET", "POTENTIAL": data / "POTENTIAL"}
payload = {}
for key, source in sources.items():
    raw = source.read_bytes()
    packed = raw if key == "xml" else gzip.compress(raw, compresslevel=9, mtime=0)
    payload[key] = base64.b64encode(packed).decode("ascii")

header = """// CP2K Studio offline resources for direct browser preview. gzip + base64.
// Payloads mirror domain/sample.json, viewer/sample.xyz, domain/bundled.xml.gz
// and the packaged official CP2K data files BASIS_MOLOPT and GTH_POTENTIALS.
if (!window.studio || window.studio.browserPreview) window.CPStudioLocalResources = """
args.output.parent.mkdir(parents=True, exist_ok=True)
args.output.write_text(header + json.dumps(payload, separators=(",", ":")) + ";\n",
                       encoding="utf-8", newline="\n")
print(args.output)

