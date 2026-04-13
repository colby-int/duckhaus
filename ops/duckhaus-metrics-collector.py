#!/usr/bin/env python3
import json
import os
import pathlib
import subprocess
import sys
import time

archive_root = pathlib.Path(os.environ.get("DUCKHAUS_ARCHIVE_ROOT", "/srv/duckhaus-data"))
catalog_path = archive_root / "catalog" / "catalog.json"
out_dir = pathlib.Path(os.environ.get("DUCKHAUS_TEXTFILE_DIR", "/var/lib/prometheus/node-exporter"))
out_file = out_dir / "duckhaus.prom"

entries = []
if catalog_path.exists():
    with catalog_path.open("r", encoding="utf-8") as handle:
        payload = json.load(handle)
        entries = payload.get("entries", [])

status_counts = {}
prepared_bytes = 0
raw_bytes = 0

for entry in entries:
    status = entry.get("status", "unknown")
    status_counts[status] = status_counts.get(status, 0) + 1
    prepared_bytes += int(entry.get("sizeBytes") or 0)

raw_dir = archive_root / "raw"
if raw_dir.exists():
    raw_bytes = sum(path.stat().st_size for path in raw_dir.glob("*") if path.is_file())

container_count = 0
try:
    output = subprocess.check_output(
        ["docker", "ps", "--filter", "name=duckhaus", "--format", "{{.Names}}"],
        text=True,
    ).strip()
    if output:
        container_count = len(output.splitlines())
except Exception:
    container_count = 0

lines = [
    "# HELP duckhaus_catalog_entries Total catalog entries tracked by duckhaus",
    "# TYPE duckhaus_catalog_entries gauge",
    f"duckhaus_catalog_entries {len(entries)}",
    "# HELP duckhaus_catalog_entries_by_status Catalog entries by status",
    "# TYPE duckhaus_catalog_entries_by_status gauge",
]

for status, count in sorted(status_counts.items()):
    lines.append(f'duckhaus_catalog_entries_by_status{{status="{status}"}} {count}')

lines.extend(
    [
        "# HELP duckhaus_prepared_bytes Total bytes of prepared audio",
        "# TYPE duckhaus_prepared_bytes gauge",
        f"duckhaus_prepared_bytes {prepared_bytes}",
        "# HELP duckhaus_raw_bytes Total bytes of raw downloaded audio",
        "# TYPE duckhaus_raw_bytes gauge",
        f"duckhaus_raw_bytes {raw_bytes}",
        "# HELP duckhaus_running_containers Number of running duckhaus containers",
        "# TYPE duckhaus_running_containers gauge",
        f"duckhaus_running_containers {container_count}",
        "# HELP duckhaus_metrics_generated_at_seconds Unix timestamp of metric generation",
        "# TYPE duckhaus_metrics_generated_at_seconds gauge",
        f"duckhaus_metrics_generated_at_seconds {int(time.time())}",
    ]
)

out_dir.mkdir(parents=True, exist_ok=True)
out_file.write_text("\n".join(lines) + "\n", encoding="utf-8")
sys.stdout.write(str(out_file) + "\n")
